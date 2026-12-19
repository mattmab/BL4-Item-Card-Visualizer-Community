const { effectValue, evaluateScaleProduct, evaluateScaledDeltas } = require('./modifier-evaluator.cjs');
const { evaluateExpression } = require('./attribute-expression.cjs');
const { selectFiringBehaviors, compareBehaviorInputs } = require('./firing-behavior.cjs');
const { records: schemaDefaults } = require('./installed-evidence/fmodel-gear-struct-defaults.json');
const accuracySchema = schemaDefaults.find(record => record.struct === 'Struct_WeaponAcc');
const barrelSchema = schemaDefaults.find(record => record.struct === 'Struct_Weapon_Barrel_Init');
const weaponStatsSchema = schemaDefaults.find(record => record.struct === 'Struct_WeaponStats');
const switcherSchema = schemaDefaults.find(record => record.struct === 'Struct_Weapon_Dad_UB_AmmoSwitcher_Init');
const heavyBarrelSchema = schemaDefaults.find(record => record.struct === 'Struct_Gadget_HW_Barrel_Init');
const heavyRaritySchema = schemaDefaults.find(record => record.struct === 'Struct_Gadget_HW_Rarity');
const heavyWeaponStatsSchema = schemaDefaults.find(record => record.struct === 'Struct_HeavyWeaponStats');
const chargeSchema = schemaDefaults.find(record => record.struct === 'Struct_Weapon_Charge');
const magazineSchema = schemaDefaults.find(record => record.struct === 'Struct_Weapon_Magazine_Init');
const manufacturerDefaults = new Map(weaponStatsSchema?.fields.map(field => [
  field.name.replace(/_\d+_[a-f0-9]{32}$/i, '').toLowerCase(), field.default,
]));

// Omitted weapon scale cells are treated as identity only on the validated paths.
function resolvePrimaryCandidate({ shortProbe, splitProbe, inventory, aspects, modifierInputs, statScale, rarity, manufacturer, level, parts, identity, inventoryStats },
  readFormula, { traceTiming = false, traceDamageVariants = false, selectedMode = null, displayTie = false } = {}) {
  const { tableValue } = readFormula;
  const primary = mask => mask === undefined || (Number(mask) & 1) !== 0;
  let effects = modifierInputs.filter(effect => primary(effect.useModeMask));
  // Competing Maliwan SR magazine barrel templates select the first family.
  // Keep every repeat of that family. A shared underbarrel template
  // displaces one binding for the hit and cadence scales only.
  const magFamily = e => e.operation==='ScaleMultiply' && e.part?.startsWith('part_mag_05_borg_barrel_') &&
    /^MAL_Mag_05_B0[12]$/.test(e.proposed?.rowname) ? e.proposed.rowname : null;
  const lead = effects.find(e=>e.attribute==="attribute'weapon_fire_rate'" && magFamily(e));
  if (lead) {
    const sharedMag = effects.some(e=>['part_underbarrel_03_rocketpod','part_underbarrel_01_singularity'].includes(e.part) &&
      e.attribute==="attribute'weapon_fire_rate'" && e.proposed?.rowname==='DAD_Mag_01');
    const seen = new Set();
    effects = effects.filter(e=>{
      if (!["attribute'weapon_damage'","attribute'weapon_fire_rate'"].includes(e.attribute) || !magFamily(e)) return true;
      if (magFamily(e)!==magFamily(lead)) return false;
      if (!sharedMag || seen.has(e.attribute)) return true;
      seen.add(e.attribute);
      return false;
    });
  }
  // Imported class-mod passives describe equipped bonuses. Keep their
  // provenance and text, but exclude them from the weapon's own comparison.
  effects=effects.filter(e=>!/^attribute'classmod_stat_(?:fire_rate|reload_speed|crit_damage)'$/i.test(e.sourceAttribute));
  const byAttr = name => effects.filter(effect => effect.attribute?.toLowerCase() === `attribute'${name}'`);
  const selection = selectFiringBehaviors(aspects, 1, value =>
    /^barrel(?:_\d+)?$/i.test(value.usemodetag) && value.behavior?.firerate);
  // Detached mixed-barrel captures support serial order among tied primary
  // projectile sources. Keep every part in the shared modifier context.
  const tied = selection.winners;
  const first = selection.candidates[0];
  const ordered = tied.length > 1 && first?.value.usemodetag === 'barrel' &&
    new Set(tied.map(m => m.part?.toLowerCase())).size === tied.length &&
    selection.candidates.every(({part,value}) => /^part_barrel_/i.test(part) &&
      (value.selectionpriority ?? 'Default') === 'Default' &&
      value.behavior.structtype === "Asset'/Script/OakGame.WeaponBehaviorDef_FireProjectile'");
  // A repeated mode retains its first insertion position in the winner map.
  // Project only within the highest priority group and keep the full stack.
  const mixedLead = !selectedMode && tied.length>1 && (() => {
    const leader=tied[0], kind=m=>m.value.behavior.structtype;
    if(!tied.every(m=>/_(?:FireBeam|(?:Order)?FireProjectile)'$/.test(kind(m)))) return false;
    const body=/^part_body(?:_DigiShotgun)?$/i.test(leader.part);
    if(!body && !/^part_(?:unique_)?barrel_/i.test(leader.part)) return false;
    const counts=new Map();
    for(const m of selection.candidates){
      if((m.value.selectionpriority??'Default')!==(leader.value.selectionpriority??'Default')) continue;
      counts.set(m.part,(counts.get(m.part)??0)+1);
    }
    const balanced=counts.size===2 && new Set(counts.values()).size===1;
    return body || balanced || kind(leader).endsWith("_OrderFireProjectile'") ||
      tied.some(m=>kind(m).endsWith("_FireBeam'"));
  })();
  // Only project a tied winner. Same-source low-priority modes share a damage
  // definition, while imported body modes precede their barrel followers.
  const tiedHead=tied[0];
  const scopedLead=!selectedMode && tied.length>1 && tiedHead.value.usemodetag==='barrel' && (
    (tiedHead.value.behavior.damage?.attribute && tied.every(m=>m.value.selectionpriority==='Low' &&
       m.value.behavior.damage?.attribute===tiedHead.value.behavior.damage.attribute)) ||
    (JSON.stringify(tiedHead.value.behavior)===JSON.stringify(first.value.behavior) && /^part_body_/i.test(tiedHead.part) &&
       /^(?:attribute')?(?:turret|orderdrone)_/i.test(tiedHead.value.behavior.damage?.attribute)) ||
    (tied.length===2 && JSON.stringify(tiedHead.value.behavior)===JSON.stringify(first.value.behavior) &&
       selection.candidates.filter(m=>m.part===tiedHead.part).length>1 &&
       selection.candidates.every(m=>m.part===tiedHead.part || /^part_barrel_02_rowan$/i.test(m.part))));
  const modes = selectedMode ? [selectedMode] : tied;
  // Repeated leading behaviors have native counterexamples. This evidence
  // supports cadence alone, not damage, accuracy or downstream DPS.
  const cadenceSource = !selectedMode && ordered &&
    selection.candidates.filter(m => m.part.toLowerCase() === first.part.toLowerCase()).length === 1 ? first : null;
  const homogeneous = !selectedMode && tied.length > 1 &&
    selection.candidates.every(({part,value}) => /^part_(?:unique_)?barrel_/i.test(part) &&
      (value.selectionpriority ?? 'Default') === 'Default' &&
      value.behavior.structtype.endsWith(".WeaponBehaviorDef_FireProjectile'"));
  // Apply the leading Order tap only to the estimated fields. Preserve
  // all repeated ordinary sources for the existing operation evaluator.
  const orderLead = !selectedMode && tied.length>1 && first?.value.usemodetag==='barrel' &&
    selection.candidates.every(({part,value},i)=>/^part_(?:unique_)?barrel_/i.test(part) &&
      (value.selectionpriority??'Default')==='Default' &&
      value.behavior.structtype.endsWith(i===0?".WeaponBehaviorDef_OrderFireProjectile'":".WeaponBehaviorDef_FireProjectile'"));
  // Repetitions retain their modifiers but do not vote on source order.
  // Only project defaults. A repeated leader needs plurality support.
  const trialLeader = !selectedMode && tied.length>1 && /^barrel(?:_\d+)?$/.test(first?.value.usemodetag) &&
    selection.candidates.every(({part,value})=>/^part_(?:unique_)?barrel_/i.test(part) &&
      (value.selectionpriority??'Default')==='Default' &&
      /\.WeaponBehaviorDef_(?:Order)?FireProjectile'$/.test(value.behavior.structtype)) &&
    (first.part===selection.candidates.at(-1).part || (() => {
      const counts=new Map();
      for(const {part} of selection.candidates) counts.set(part,(counts.get(part)??0)+1);
      // The repeated Rowan family supports a distinct leading source.
      // Other competing majorities have counterexamples in native captures.
      return (counts.get(first.part)===1 && [...counts].every(([key,n])=>
        2*n<=selection.candidates.length || key.toLowerCase()==='part_barrel_02_rowan')) ||
        (counts.size>2 && counts.get(first.part)===Math.max(...counts.values()));
    })());
  const spreadSource = homogeneous && identity?.type !== 'heavy_weapon_gadget' && selection.candidates.filter(m =>
    m.part.toLowerCase() === first.part.toLowerCase()).length === 1 ? first : null;
  // A repeated leader from another family cannot reliably select the displayed rate.
  const rateFamily = first?.value.behavior.damage?.attribute?.match(/^attribute'[a-z0-9]+_(ar|ps|sg|sm|sr|hw)_/i)?.[1]?.toLowerCase();
  const localRate = rateFamily && identity?.type === (rateFamily === 'hw' ? 'heavy_weapon_gadget' : 'weapon_' + rateFamily);
  const singleLeader = homogeneous && selection.candidates.filter(m => m.part.toLowerCase() === first.part.toLowerCase()).length === 1;
  const numberedLeader = homogeneous && localRate && /^barrel_[0-9]+$/i.test(first.value.usemodetag);
  const rateSource = cadenceSource ?? (homogeneous && (first.value.usemodetag === 'barrel' || (numberedLeader && !(rateFamily === 'sr' && first.value.usemodetag === 'barrel_02'))) && (singleLeader || localRate) ? first : null);
  let orderedDisplayRate=null;
  const damageVariants = (traceDamageVariants || rateSource) && !selectedMode && tied.length > 1 ? tied.map(mode => {
    const projected = resolvePrimaryCandidate({
      aspects, modifierInputs, statScale, rarity, manufacturer, level, parts, identity,
    }, readFormula, { selectedMode: mode });
    if(mode===tied[0]) orderedDisplayRate=projected.inputs.displayBaseRate;
    return { part: mode.part, tag: mode.value.usemodetag, damage: projected.damage,
      projectiles: projected.projectiles, fireRate: projected.fireRatePerSecond };
  }) : null;
  const behavior = modes.length === 1 ? modes[0].value.behavior : null;
  // Mixed items can have competing barrels despite a single winning mode.
  const beam = selection.candidates.length === 1 && behavior?.structtype?.endsWith(".WeaponBehaviorDef_FireBeam'") && behavior.lightbeam;
  // Detached native controls support this multiplier for numbered Maliwan
  // sniper projectile modes across multiple rarities. The data source is unknown.
  const numberedSniper = mode => /^barrel_\d+$/i.test(mode?.usemodetag) &&
    mode?.behavior?.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'") &&
    manufacturer?.toLowerCase() === 'maliwan' && identity?.type === 'weapon_sr';
  const sniperPointScale = modes.length === 1 && numberedSniper(modes[0].value) ? 1.2 : 1;
  const accuracyScale = spreadSource && numberedSniper(spreadSource.value) ? 1.2 : sniperPointScale;
  const supportedDamageMode = modes.length === 1 &&
    (modes[0].value.usemodetag === 'barrel' ||
      (/^barrel_\d+$/i.test(modes[0].value.usemodetag) &&
        behavior?.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'")));
  function readBehaviorScalar({ attribute, constant, datatablevalue }) {
    if (attribute && attribute.toLowerCase() !== "attribute'none'") return null;
    if (datatablevalue?.datatable && datatablevalue.datatable.toLowerCase() !== "gbx_ue_data_table'none'" &&
        datatablevalue.rowname) {
      return tableValue(datatablevalue);
    }
    return typeof constant === 'string' && constant.trim() && Number.isFinite(Number(constant)) ?
      Number(constant) : null;
  }
  const rateCandidates = modes.map(({ part, value }) => ({
    part,
    useModeTag: value.usemodetag,
    priority: value.selectionpriority ?? 'Default',
    input: value.behavior.firerate,
    tableRate: tableValue(value.behavior.firerate.datatablevalue || {}),
    resolvedRate: readBehaviorScalar(value.behavior.firerate),
    burstCount: Number(value.behavior.automaticburstcount ?? 1),
    burstDelay: Number(value.behavior.burstfiredelay ?? 0),
  }));
  const firstRate = rateCandidates[0];
  // A tie on behavior identity need not be a tie on the inputs used by Fire rate.
  const rateInput = firstRate && rateCandidates.every(candidate =>
    candidate.resolvedRate === firstRate.resolvedRate && candidate.burstCount === firstRate.burstCount &&
    candidate.burstDelay === firstRate.burstDelay) ? firstRate : null;
  const baseRate = rateInput?.resolvedRate ?? null;
  const damageAttribute = behavior?.damage?.attribute;
  const damageFormula = damageAttribute ? readFormula(damageAttribute, level) : null;
  const rateEffects = byAttr('weapon_fire_rate');
  const weaponScales = { absentScale: 1 };
  const rateScales = { ...weaponScales, float32: true };
  const cooldownEffects = identity?.type === 'heavy_weapon_gadget' ? byAttr('gadget_cooldown') : [];
  function withStructDefault(effect, schema) {
    if (effect.tableCell !== 'absent' || !effect.proposed || !schema) return effect;
    const lookup = readFormula.lookupTable(effect.proposed);
    const rowStruct = `Asset'${schema.package}.${schema.struct}'`;
    if (lookup.status !== 'absent' || lookup.rowStruct?.toLowerCase() !== rowStruct.toLowerCase()) return effect;
    const member = schema.fields.find(field =>
      field.name.toLowerCase() === effect.proposed.columnname?.toLowerCase());
    return Number.isFinite(member?.default) ? { ...effect, cookedValue: member.default } : effect;
  }
  const cooldownBases = new Set(cooldownEffects.filter(effect => effect.operation === 'OverrideBaseValue')
    .map(effect => withStructDefault(effect, heavyBarrelSchema).cookedValue));
  const cooldownScales = cooldownEffects.filter(effect => effect.operation !== 'OverrideBaseValue')
    .map(effect => withStructDefault(effect, heavyRaritySchema));
  const baseCooldown = cooldownBases.size === 1 ?
    evaluateScaleProduct(cooldownBases.values().next().value, cooldownScales) : null;
  const directRate = evaluateScaledDeltas(baseRate, rateEffects, rateScales);
  const burstCount = rateInput?.burstCount ?? 1;
  const burstDelay = rateInput?.burstDelay ?? 0;

  // With competing magazine bases, exclude alternate-use accessory overrides.
  // Preserve the paired thrown heat-cycle tail and conflicting scale operations.
  const allReload = byAttr('weapon_reload_time');
  const primaryBases = allReload.filter(e=>e.operation==='OverrideBaseValue' &&
    /^part_mag_/i.test(e.part) && !/_(barrel|acc)_/i.test(e.part));
  const pairedThrow = primaryBases.slice(-2).every(e=>/^part_mag_ted_thrown_/i.test(e.part)) &&
    primaryBases.at(-1)?.cookedValue===primaryBases.at(-2)?.cookedValue;
  const reloadEffects = primaryBases.length>=2 && !pairedThrow &&
    allReload.filter(e=>e.operation!=='OverrideBaseValue').length<=1 ?
    allReload.filter(e=>e.operation!=='OverrideBaseValue'||!/^part_(underbarrel_|mag_.*_(barrel|acc)_)/i.test(e.part)) : allReload;
  const reloadOverrides = reloadEffects.filter(effect => effect.operation === 'OverrideBaseValue');
  // weapon_reload_time is a PropertyValueResolver on the active Reload
  // behavior. Explicit primary overrides still take precedence.
  const reloadBehaviors = aspects.filter(({value}) => primary(value.usemodebitmask) &&
    (value.inv_aspect?.toLowerCase() === 'reload' ||
     value.behavior?.structtype?.endsWith("Reload'")));
  const stock = reloadBehaviors.length === 1 ? reloadBehaviors[0] : null;
  const stockTime = stock?.value.behavior?.reloadtime;
  const stockReload = !reloadOverrides.length && stock && !stock.unresolved?.length &&
    ![true,'true'].includes(stock.value.bremovefromusemodes) &&
    stock.value.behavior?.structtype === "Asset'/Script/OakGame.WeaponBehaviorDef_StockReload'" &&
    typeof stockTime === 'string' && stockTime.trim() && Number.isFinite(Number(stockTime)) &&
    Number(stockTime) > 0 ? { part: stock.part, property: 'ReloadTime', value: Number(stockTime) } : null;
  const reloadOperands = reloadOverrides.map(effect => {
    if (effect.tableCell !== 'absent' || !effect.proposed || !magazineSchema) return effect.cookedValue;
    const cell = readFormula.lookupTable(effect.proposed);
    const schemaRef = `asset'${magazineSchema.package}.${magazineSchema.struct}'`;
    if (cell.status !== 'absent' || cell.rowStruct?.toLowerCase() !== schemaRef.toLowerCase()) return effect.cookedValue;
    const field = magazineSchema.fields.find(field =>
      field.name.toLowerCase() === effect.proposed.columnname?.toLowerCase());
    return Number.isFinite(field?.default) ? field.default : effect.cookedValue;
  });
  const reloadBases = new Set(reloadOperands);
  const [reloadBase] = reloadBases;
  const reloadDeltas = reloadEffects.filter(effect => effect.operation === null);
  const reloadScales = reloadEffects.filter(effect => effect.operation === 'ScaleMultiply');
  // A single additive scale operates on the base before reload-speed points.
  const reloadAdds = reloadEffects.filter(e=>e.operation==='ScaleAdd');
  if (reloadAdds.length===1 && !reloadScales.length && !reloadDeltas.length &&
      reloadAdds[0].cookedValue>0 && !reloadAdds[0].reasons?.length &&
      (!reloadAdds[0].sourceAttribute || reloadAdds[0].sourceAttribute.toLowerCase()==="attribute'none'"))
    reloadDeltas.push(reloadAdds[0]);
  const reloadValues = reloadDeltas.map(effect => effectValue(effect, 0));
  const adjustReload = base => reloadValues.every(Number.isFinite) &&
    reloadEffects.length === reloadOverrides.length + reloadDeltas.length + reloadScales.length &&
    reloadScales.every(effect => Number.isFinite(effect.cookedValue)) &&
    Number.isFinite(base) ?
    evaluateScaledDeltas(base, [...reloadScales, ...reloadDeltas], { absentDelta: 0 }) : null;
  const modifiersForMode = includes => aspects.filter(({ value }) => includes(value.usemodebitmask))
    .flatMap(({ value }) => value.statmodifiers || []);
  const mods = modifiersForMode(primary);
  const pointsFor = (tag, modifiers = mods) => modifiers.filter(mod => mod.stattagname?.toLowerCase() === tag)
    .map(({ modifiervalue }) => {
      const { constant, attribute, datatablevalue } = modifiervalue || {};
      if (attribute) return NaN;
      if (datatablevalue?.datatable && datatablevalue.datatable.toLowerCase() !== "gbx_ue_data_table'none'") {
        if (constant !== undefined || !datatablevalue.rowname || !datatablevalue.columnname) return NaN;
        const points = tableValue(datatablevalue);
        return Number.isFinite(points) ? points : NaN;
      }
      return typeof constant === 'string' && constant.trim() ? Number(constant) : NaN;
    });
  // Distinguish the selected magazine's row from the underbarrel's
  // generic magazine initialization. Don't break ties between magazines.
  const primaryCapacity = byAttr('weapon_max_loaded_ammo').filter(e=>e.operation==='OverrideBaseValue');
  const matchingReload = reloadOverrides.filter(e=>primaryCapacity.length===1 &&
    e.part===primaryCapacity[0].part && e.proposed?.datatable===primaryCapacity[0].proposed?.datatable &&
    e.proposed?.rowname?.toLowerCase()===primaryCapacity[0].proposed?.rowname?.toLowerCase());
  const scopedMagazineReload = reloadOverrides.length===2 && matchingReload.length===1 &&
    matchingReload[0].proposed?.rowname && reloadOverrides.some(e=>e!==matchingReload[0] &&
      /^part_underbarrel_/i.test(e.part) && aspects.some(a=>a.part===e.part &&
        a.value.inv_aspect==='magazine_attr_base_values' && a.value.selectionpriority==='Medium'));
  const baseReload = stockReload ? adjustReload(stockReload.value) :
    reloadBases.size === 1 ? adjustReload(reloadBase) :
    scopedMagazineReload ? adjustReload(matchingReload[0].cookedValue) : null;
  const reloadPoints = pointsFor('reload_speed');
  const damagePoints = pointsFor('damage');
  const elementalPoints = pointsFor('elemental_power');
  const statStepDefaults = [];
  const readStep = (rowname, columnname, allowManufacturerDefault = false, heavyStat =
    identity?.type === 'heavy_weapon_gadget' &&
    ['Damage', 'Damage_Radius', 'Fire_Rate', 'Max_Loaded_Ammo', 'Cooldown_Reduction', 'Critical_Damage'].includes(rowname)) => {
    const datatable = heavyStat ? "gbx_ue_data_table'Heavy_Weapon_Stats'" : "gbx_ue_data_table'Weapon_Stats'";
    const address = { datatable, rowname, columnname };
    const result = readFormula.lookupTable(address);
    if (!allowManufacturerDefault || result.status !== 'absent') return tableValue(address);
    const schema = heavyStat ? heavyWeaponStatsSchema : weaponStatsSchema;
    const value = heavyStat ? schema?.fields.find(field =>
      field.name.replace(/_\d+_[a-f0-9]{32}$/i, '').toLowerCase() === columnname.toLowerCase())?.default :
      manufacturerDefaults.get(columnname.toLowerCase());
    if (!Number.isFinite(value)) return null;
    statStepDefaults.push({ ...address, value, schema: schema.package });
    return value;
  };
  const step = readStep('Reload_Time', 'default');
  const manufacturerScale = manufacturer ? readStep('Reload_Time', manufacturer, true) : null;
  const rarityScale = statScale ?? (rarity?.toLowerCase() === 'common' ? 1 : null);
  function applyPoints(base, tag, row, direction = 1, modifiers = mods, pointScale = 1, defaultStepOnly = false) {
    if (!Number.isFinite(base)) return null;
    const points = pointsFor(tag, modifiers);
    if (!points.length) return base;
    const step = readStep(row, 'default');
    const scale = defaultStepOnly ? 1 : manufacturer ? readStep(row, manufacturer, true) : null;
    if (![step, scale, rarityScale, ...points].every(Number.isFinite)) return null;
    return base * Math.max(0, 1 + direction * points.reduce((sum, value) => sum + value, 0) *
      step * scale * rarityScale * pointScale);
  }
  // A saturated reduction maps every finite, scaled base to zero.
  const saturatedCooldown = cooldownBases.size>1 && [...cooldownBases].every(n=>Number.isFinite(n) &&
    cooldownScales.every(e=>e.operation==='ScaleMultiply') &&
    applyPoints(evaluateScaleProduct(n,cooldownScales),'cooldown_reduction','Cooldown_Reduction',-1)===0);
  const cooldown = saturatedCooldown ? 0 : applyPoints(baseCooldown, 'cooldown_reduction', 'Cooldown_Reduction', -1);
  const cyclicRate = applyPoints(directRate, 'fire_rate', 'Fire_Rate');
  const effectiveBurstDelay = burstDelay === 0 ? 0 : applyPoints(burstDelay, 'fire_rate', 'Burst_Fire_Delay', -1);
  const burstOverrides = byAttr('weapon_auto_burst_count');
  // An active Ripper charge magazine with omitted burst override operands
  // displayed the cyclic rate on both captured burst weapons.
  const showsCyclicRate = burstCount > 1 && burstOverrides.length > 0 &&
    burstOverrides.every(effect => effect.part === 'part_mag_05_borg' &&
      effect.operation === 'OverrideBaseValue' && effect.cookedValue === null &&
      !effect.explicit && !effect.sourceAttribute && !effect.reasons.length) &&
    aspects.some(({ part, value, unresolved }) => part === 'part_mag_05_borg' &&
      !unresolved.length && primary(value.usemodebitmask) &&
      value.behavior?.structtype?.endsWith(".WeaponBehaviorDef_Charge'"));
  const burstAdjustedRate = cyclicRate > 0 && Number.isInteger(burstCount) && burstCount >= 1 &&
    Number.isFinite(effectiveBurstDelay) && effectiveBurstDelay >= 0 ?
    burstCount / (burstCount / cyclicRate + (burstCount > 1 ? effectiveBurstDelay : 0)) : null;
  const rate = showsCyclicRate ? cyclicRate : burstAdjustedRate;
  // Preserve the source decimal for UI rounding when only neutral scales
  // intervene. Keep the float operand for cycle evaluation.
  let displayBaseRate = (burstCount === 1 || effectiveBurstDelay === 0) && Number.isFinite(baseRate) &&
    rate === Math.fround(baseRate) && !pointsFor('fire_rate').length &&
    rateEffects.every(e => e.operation === 'ScaleMultiply' &&
      (e.tableCell === 'absent' || e.cookedValue === 1)) ? baseRate : null;
  // Project the combined unit bonus at Float32 precision for decimal display ties.
  // Preserve full precision in the cycle calculation.
  if (selectedMode && rate>0 && directRate>0 && rate===cyclicRate && rate*10%1===0.5) {
    const units=pointsFor('fire_rate');
    if (units.length>1 && units.every(x=>x===1))
      displayBaseRate=directRate*(1+Math.fround(rate/directRate-1));
  }
  const rateGap = rate !== null ? null :
    !firstRate ? 'No supported primary firing behavior' :
    rateCandidates.some(candidate => candidate.resolvedRate == null && candidate.input.attribute &&
      candidate.input.attribute.toLowerCase() !== "attribute'none'") ?
      'Primary fire-rate operand requires an attribute evaluation context' :
    rateCandidates.some(candidate => candidate.resolvedRate == null) ? 'Primary fire-rate operand is unresolved' :
    !rateInput ? 'Highest-priority firing behaviors disagree on rate or burst timing' :
    directRate === null ? 'Fire-rate modifier operation or value is unresolved' :
    cyclicRate === null || effectiveBurstDelay === null ? 'Fire-rate stat-point scaling is unresolved' :
    'Effective burst timing does not yield a supported fire rate';
  const highStockRemoval = reloadBehaviors.some(({value}) =>
    value.selectionpriority === 'High' && [true,'true'].includes(value.bremovefromusemodes)) &&
    reloadBehaviors.every(({value,unresolved}) => !unresolved?.length &&
      value.behavior?.structtype === "Asset'/Script/OakGame.WeaponBehaviorDef_StockReload'" &&
      (!value.selectionpriority || (value.selectionpriority === 'High' &&
        [true,'true'].includes(value.bremovefromusemodes))));
  const reloadRemoved = highStockRemoval || aspects.some(({ value }) =>
    value.structtype?.endsWith(".WeaponUseModeBehaviorAspect'") &&
    value.inv_aspect?.toLowerCase() === 'reload' && primary(value.usemodebitmask) &&
    value.selectionpriority === 'Legendary' && [true, 'true'].includes(value.bremovefromusemodes));
  const jakobsShotgun = /^attribute'jak_sg_barrel_/i.test(damageAttribute || '');
  const usesScopedReloadPoints = jakobsShotgun ||
    (identity?.type==='weapon_sg' && /^attribute'ted_sg_barrel_/i.test(damageAttribute || '') &&
      aspects.some(({value})=>value.usemodebitmask==null && value.statmodifiers?.some(m=>m.stattagname?.toLowerCase()==='reload_speed')));
  const maskedReloadPoints = aspects.filter(({ value }) =>
    value.usemodebitmask != null && primary(value.usemodebitmask))
    .flatMap(({ value }) => (value.statmodifiers || []).filter(mod =>
      mod.stattagname?.toLowerCase() === 'reload_speed').map(mod => Number(mod.modifiervalue?.constant)))
    .reduce((sum, points) => sum + points, 0);
  const scopedReloadPoints = usesScopedReloadPoints ? maskedReloadPoints : 0;
  // Mixed primary overrides with no reload points use the last explicit
  // base for the displayed time. Downstream timing remains unverified.
  const displayOverride = !reloadRemoved && !reloadPoints.length && reloadBases.size > 1 &&
    reloadOperands.every(Number.isFinite) ? {...reloadOverrides.at(-1),cookedValue:reloadOperands.at(-1)} : null;
  const reloadStep = step * manufacturerScale * rarityScale;
  const common = 1-(reloadPoints.reduce((a,b)=>a+b,0)-maskedReloadPoints)*reloadStep;
  const local = 1-maskedReloadPoints*reloadStep;
  const rawSplit=common>0 && common<1 && local>0 && !usesScopedReloadPoints &&
    reloadEffects.length===reloadOverrides.length && reloadBases.size>1 &&
    /^part_mag_/i.test(reloadOverrides.at(-1)?.part) ? reloadOperands.at(-1)*common*local : null;
  const reload = reloadRemoved ? null : !reloadPoints.length ? baseReload :
    [baseReload, step, manufacturerScale, rarityScale, scopedReloadPoints, ...reloadPoints].every(Number.isFinite) ?
      baseReload * (1 - (reloadPoints.reduce((sum, points) => sum + points, 0) - scopedReloadPoints) * reloadStep) *
      (1 - scopedReloadPoints * reloadStep) : null;
  const orderedReload = adjustReload(displayOverride?.cookedValue);
  // Decimal formatting and binary rounding disagree at some midpoints.
  // Keep those cases unresolved until the native precision path is known.
  const reloadDisplayFactor = reloadPoints.length && [step, manufacturerScale, rarityScale, scopedReloadPoints, ...reloadPoints]
    .every(Number.isFinite) ?
    Math.max(0, 1 - (reloadPoints.reduce((sum, points) => sum + points, 0) - scopedReloadPoints) * reloadStep) *
    Math.max(0, 1 - scopedReloadPoints * reloadStep) : null;
  // Display consensus is weaker than knowing the selected base. Never pass a
  // rounded tile value into the cycle calculation.
  function roundedReload(base) {
    const adjusted = adjustReload(base);
    if (!Number.isFinite(adjusted) || adjusted < 0) return null;
    // A reduced magazine time crosses decimal midpoints at Float32 precision.
    const seconds = reloadValues.some(v=>v<0) && reloadBases.size>1 ?
      Math.fround(adjusted * reloadDisplayFactor) : adjusted * reloadDisplayFactor;
    const rounded = Number(seconds.toFixed(1));
    return rounded === Math.round(seconds * 10) / 10 ? rounded : null;
  }
  const reloadDisplays = !reloadRemoved && reloadDisplayFactor !== null && reloadBases.size > 1 ?
    [...reloadBases].map(roundedReload) : [];
  const reloadConsensus = reloadDisplays.length && reloadDisplays.every(v => v === reloadDisplays[0]) ?
    reloadDisplays[0] : null;
  // Ordered magazine groups can precede a generic underbarrel initializer.
  // Interleaved copies of a source have no validated precedence.
  const reloadGroups = reloadOverrides.filter((e,i) => !i || e.part !== reloadOverrides[i-1].part);
  // Scoped Jakobs shotgun pair. Repeated sources have distinct semantics.
  function pairedIndex(rows) {
    const keys = parts.filter(p => p.candidates.length === 1).map(p => p.candidates[0].key.toLowerCase());
    if (!keys.includes('part_underbarrel_05_ammoswitcher') || !keys.includes('part_secondary_ammo_sr')) return undefined;
    if (rows.length !== 2 || !rows.every(e => Number.isFinite(e.cookedValue) &&
        e.proposed?.datatable?.toLowerCase() === "gbx_ue_data_table'weapon_sg_magazine_init'")) return undefined;
    const names = rows.map(e => e.proposed?.rowname?.toLowerCase());
    const i = names.indexOf('jak_mag_01_b02');
    return i >= 0 && ['jak_mag_01_b01','jak_mag_02'].includes(names[1-i]) ? i : undefined;
  }
  const lastMagazine = pairedIndex(reloadOverrides) ?? reloadOverrides.findLastIndex(e => /^part_mag_/i.test(e.part));
  const magazineDisplay = reloadDisplays.length && lastMagazine >= 0 &&
    new Set(reloadGroups.map(e => e.part)).size === reloadGroups.length &&
    reloadOverrides.every(e => /^part_mag_/i.test(e.part) || /^part_underbarrel_/i.test(e.part) &&
      aspects.some(a => a.part === e.part && a.value.inv_aspect === 'magazine_attr_base_values' &&
        a.value.selectionpriority === 'Medium')) &&
    reloadDisplays.every(Number.isFinite) ? roundedReload(reloadOperands[lastMagazine]) : null;
  // Terminal Ripper magazine supersedes earlier reload bases, including
  // unbound thrown-magazine rows. Never discard direct reload modifiers.
  const terminalRipper = !reloadRemoved && reloadDisplayFactor > 0 && reloadBases.size > 1 &&
    reloadEffects.length === reloadOverrides.length && reloadOverrides.every(e=>/^part_mag_/i.test(e.part)) &&
    /^part_mag_05_borg$/i.test(reloadOverrides.at(-1)?.part) && reloadOperands.at(-1)>0 ?
    roundedReload(reloadOperands.at(-1)) : null;
  let displayReloadSeconds = highStockRemoval ? 0 : (Number.isFinite(reload) && reload < 0 && reloadDisplayFactor === 0 &&
    baseReload >= 0 ? 0 : reload) ?? reloadConsensus ?? magazineDisplay ?? terminalRipper ?? (Number.isFinite(orderedReload) &&
    Number(orderedReload.toFixed(1)) === Math.round(orderedReload * 10) / 10 ? orderedReload : null);
  // Scoped speed can disagree with an apparent zero across all bases.
  // Project the tile alone. Keep this out of the DPS calculation.
  let splitPreview = null;
  if (!reloadRemoved && !usesScopedReloadPoints && maskedReloadPoints > 0 &&
      reloadBases.size > 1 && reloadEffects.length === reloadOverrides.length &&
      reloadOverrides.length >= 2 && reloadOverrides.slice(-2).every(e=>/^part_mag_/i.test(e.part)) &&
      reloadOperands.at(-1)>0 && reloadOperands.at(-1)===reloadOperands.at(-2) &&
      (displayReloadSeconds == null || displayReloadSeconds === 0 && reloadDisplayFactor > 0)) {
    const shared = reloadPoints.reduce((s,x)=>s+x,0)-maskedReloadPoints;
    const seconds = reloadOperands.at(-1)*(1-shared*reloadStep)*(1-maskedReloadPoints*reloadStep);
    if (shared > 0 && shared*reloadStep < 1 && seconds >= 0.05 && Number.isFinite(seconds)) splitPreview=seconds;
  }
  const thrownModifier=reloadEffects.filter(e=>e.operation!=='OverrideBaseValue');
  const sharedSpeed=reloadPoints.reduce((s,v)=>s+v,0)-maskedReloadPoints;
  const thrownPreview=displayReloadSeconds==null && !reloadRemoved && !usesScopedReloadPoints &&
    maskedReloadPoints>0 && sharedSpeed>0 && reloadDisplayFactor>0 && behavior?.lightbeam &&
    reloadBases.size>1 && /^part_mag_ted_thrown_/i.test(reloadOverrides.at(-1)?.part) &&
    reloadOperands.at(-1)>0 && thrownModifier.length===1 && thrownModifier[0].operation==null &&
    thrownModifier[0].cookedValue>0 && thrownModifier[0].cookedValue<=1 ?
    adjustReload(reloadOperands.at(-1))*(1-sharedSpeed*reloadStep)*(1-maskedReloadPoints*reloadStep) : null;
  const magazineSeconds = displayReloadSeconds==null && !reloadRemoved && maskedReloadPoints>0 && sharedSpeed===0 &&
    reloadDisplayFactor>0 && reloadBases.size>1 && !thrownModifier.length && reloadOperands[lastMagazine]>0 &&
    reloadOverrides.slice(lastMagazine+1).every(e=>/^part_underbarrel_/i.test(e.part)) ?
    reloadOperands[lastMagazine]*reloadDisplayFactor : null;
  const damageEffects = byAttr('weapon_damage');
  const damageStep = readStep('Damage', 'default');
  const damageManuScale = manufacturer ? readStep('Damage', manufacturer, true) : null;
  const primaryDamagePointScale = Number.isFinite(damageManuScale) ?
    damageManuScale * ((displayTie || /^attribute'vla_hw_barrel_/i.test(damageAttribute || '')) && aspects.some(a=>numberedSniper(a.value)) ? 1.2 : sniperPointScale) : null;
  // Projection only. Missing AI row members are not established defaults.
  let baseDamage = damageFormula?.candidate;
  let neutralAiScale=false;
  if (baseDamage==null && displayTie && (identity?.type==='heavy_weapon_gadget' || selectedMode?.aiProjection) && damageAttribute) {
    const r=readFormula.resolverFor(damageAttribute), a=r?.level?.datatablevalue;
    const cell=a?.columnname==='Damage_Scale' && readFormula.lookupTable(a);
    if(cell?.status==='absent' && cell.rowStruct?.endsWith("/Struct_AI_WeaponInit.Struct_AI_WeaponInit'") &&
       r.multiplier?.attribute==="attribute'weapon_damage_formula'" && Number(r.power?.constant)===1 && r.scalar===undefined && r.offset===undefined && damageFormula?.inputs?.power===1 &&
       damageFormula.inputs.scalar===1 && damageFormula.inputs.offset===0 && damageFormula.inputs.multiplier>0) {
      baseDamage=damageFormula.inputs.multiplier;
      neutralAiScale=true;
    }
  }
  const directDamage = evaluateScaledDeltas(baseDamage, damageEffects, weaponScales);
  // Jakobs shotgun damage and reload points split by shared versus mode-specific scope.
  const orderHeavy = identity?.type==='heavy_weapon_gadget' &&
    behavior?.structtype?.endsWith(".WeaponBehaviorDef_OrderFireProjectile'") &&
    /^attribute'tor_hw_barrel_/i.test(damageAttribute||'');
  const splitDamageContexts = (orderHeavy &&
    aspects.some(({value})=>value.usemodebitmask==null && value.statmodifiers?.some(m=>m.stattagname?.toLowerCase()==='damage'))) || jakobsShotgun || displayTie ||
    ((behavior?.lightbeam || !/^attribute'bor_hw_/i.test(damageAttribute||'')) && /^attribute'(?:vla_(?:hw|sm)|bor_hw)_barrel_\d+_/i.test(damageAttribute || '') &&
     aspects.some(({value})=>value.usemodebitmask==null && value.statmodifiers?.some(m=>m.stattagname?.toLowerCase()==='damage'))) ||
    (identity?.type==='weapon_sr' && /^attribute'vla_sr_barrel_/i.test(damageAttribute || '') && aspects.some(({value}) => value.usemodebitmask == null && value.statmodifiers?.some(m => m.stattagname?.toLowerCase()==='damage')));
  const scopedDamagePoints = splitDamageContexts ? aspects.filter(({ value }) =>
    value.usemodebitmask != null && primary(value.usemodebitmask))
    .flatMap(({ value }) => (value.statmodifiers || []).filter(mod =>
      mod.stattagname?.toLowerCase() === 'damage').map(mod => Number(mod.modifiervalue?.constant))) : [];
  const sumPoints = points => points.reduce((sum, points) => sum + points, 0);
  const scopedPoints = sumPoints(scopedDamagePoints);
  const pointStep = damageStep * primaryDamagePointScale * rarityScale;
  function applyDamagePoints(base) {
    const shared = 1 + (sumPoints(damagePoints) - scopedPoints) * pointStep;
    const scoped = 1 + scopedPoints * pointStep;
    if (!splitDamageContexts || !scopedPoints) return base * shared * scoped;
    // Each scope writes a float attribute before the next multiplier applies.
    const f = Math.fround;
    return f(f(f(base) * f(shared)) * f(scoped));
  }
  const damageCandidate = !damagePoints.length ? directDamage :
    [directDamage, damageStep, primaryDamagePointScale, rarityScale, ...damagePoints, scopedPoints].every(Number.isFinite) ?
      applyDamagePoints(directDamage) : null;
  const damage = supportedDamageMode ? damageCandidate : null;
  // Restrict ordered ties to the root weapon family. Keep all modifiers.
  const accuracyFamily = cadenceSource?.value.behavior.damage?.attribute?.match(/^attribute'[a-z0-9]+_(ar|ps|sg|sm|sr)_/i)?.[1]?.toLowerCase();
  const accuracyBehavior = behavior ?? (accuracyFamily && identity?.type === 'weapon_' + accuracyFamily
    ? cadenceSource.value.behavior : null);
  const sourceForAccuracy = accuracyBehavior ?? cadenceSource?.value.behavior ?? spreadSource?.value.behavior;
  const accuracyInputs = {};
  for (const [key, attribute, behaviorKey] of [
    ['spread', 'weapon_spread', 'spread'],
    ['impulse', 'weapon_accuracy_impulse', 'accuracyimpulse'],
  ]) {
    const operand = sourceForAccuracy?.[behaviorKey];
    const lookup = operand?.datatablevalue;
    const cookedBase = operand ? readBehaviorScalar(operand) : null;
    const cell = key === 'impulse' && lookup && !operand.attribute ? readFormula.lookupTable(lookup) : null;
    const schema = cell?.status === 'absent' && [barrelSchema, heavyBarrelSchema].find(s =>
      s && cell.rowStruct?.toLowerCase() === ("asset'" + s.package + "." + s.struct + "'").toLowerCase());
    const column = lookup?.columnname?.toLowerCase();
    const matches = schema && column ? schema.fields.filter(f =>
      f.name.toLowerCase() === column ||
      (column === 'accimpulse_value' && f.name.toLowerCase().replace(/_\d+_[0-9a-f]{32}$/, '') === column)) : [];
    const schemaDefault = matches.length === 1 && matches[0].type === 'DoubleProperty' &&
      Number.isFinite(matches[0].default) ? matches[0].default : null;
    // Levels 17/39/58/60 support zero effective spread and impulse only
    // for paired rowless inputs on the selected light beam.
    const pairedBeamInputs = !!beam && ['spread','accuracyimpulse'].every(k => {
      const op = behavior[k], cell = op?.datatablevalue;
      return cell?.datatable && cell.datatable === behavior.spread.datatablevalue.datatable &&
        cell.columnname && !cell.rowname && !op.attribute && op.constant == null;
    });
    const beamDefault = pairedBeamInputs && cookedBase == null && schemaDefault == null;
    const base = cookedBase ?? schemaDefault ?? (beamDefault ? 0 : null);
    const effectInputs = byAttr(attribute);
    const value = evaluateScaleProduct(base, effectInputs, weaponScales);
    const singleOverride = suffix => {
      const inputs = byAttr((key === 'spread' ? 'weapon_spread' : 'weapon_accuracy_impulse') + suffix);
      return inputs.length === 1 && inputs[0].operation === 'OverrideBaseValue' ? inputs[0].cookedValue : null;
    };
    accuracyInputs[key] = { base, value, operand, beamDefault, defaultStruct: schemaDefault != null ? schema.struct : null,
      maxToNormalize: singleOverride('_max_to_normalize'),
      weight: singleOverride('_ui_weight'), schemaDefault: schemaDefault ?? null, effects: effectInputs };
  }
  const accuracyTerms = Object.values(accuracyInputs);
  const swayInputs = byAttr('weapon_sway_ui_weight');
  const swayWeight = swayInputs.length === 1 && swayInputs[0].operation === 'OverrideBaseValue' ?
    swayInputs[0].cookedValue : null;
  const swayBehaviors = aspects.filter(({ value }) => primary(value.usemodebitmask) &&
    value.behavior?.structtype === "Asset'/Script/GbxWeapon.WeaponBehaviorDef_Sway'");
  const sway = swayBehaviors.length === 1 ? swayBehaviors[0].value.behavior : null;
  const swayDimensions = new Map([
    ["attribute'weapon_sway_x_scale'", sway?.widthscale],
    ["attribute'weapon_sway_y_scale'", sway?.heightscale],
  ]);
  const swayExpression = readFormula.expressionFor("attribute'weapon_sway_ui_value'");
  const swayValue = evaluateExpression(swayExpression, attribute => {
    const raw = swayDimensions.get(attribute.toLowerCase());
    return typeof raw === 'string' && raw.trim() ? Number(raw) : null;
  }, tableValue);
  const accuracyExpression = readFormula.expressionFor("attribute'weapon_accuracy_ui_compare'");
  const swayNormalization = byAttr('weapon_sway_max_to_normalize');
  const swayOverride = swayNormalization.length === 1 && swayNormalization[0].operation === 'OverrideBaseValue'
    ? swayNormalization[0] : null;
  const swayDefault = swayOverride?.tableCell === 'absent' &&
    swayOverride.proposed?.datatable?.toLowerCase() === "gbx_ue_data_table'weapon_acc_uistat_init'" ?
    accuracySchema?.fields.find(field => field.name === swayOverride.proposed.columnname)?.default : null;
  const swayMax = swayOverride?.cookedValue ?? swayDefault;
  const normalize = (value, max) => Number.isFinite(value) && max > 0 ? Math.max(value, max) : null;
  const { spread, impulse } = accuracyInputs;
  const absoluteImpulse = Number.isFinite(impulse.value) ? Math.abs(impulse.value) : null;
  const accuracyAttributes = {
    weapon_spread: spread.value,
    weapon_spread_ui_weight: spread.weight,
    weapon_spread_normalized: normalize(spread.value, spread.maxToNormalize),
    weapon_accuracy_impulse_abs: absoluteImpulse,
    weapon_accuracy_impulse_ui_weight: impulse.weight,
    weapon_accuracy_impulse_normalized: normalize(absoluteImpulse, impulse.maxToNormalize),
    weapon_sway_ui_value: swayValue,
    weapon_sway_ui_weight: swayWeight,
    weapon_sway_normalized: normalize(swayValue, swayMax),
  };
  const accuracyBeforeStatPoints = evaluateExpression(accuracyExpression, reference =>
    accuracyAttributes[reference.toLowerCase().match(/^attribute'(\w+)'$/)?.[1]], tableValue);
  const adjustedSpread = applyPoints(spread.value, 'accuracy', 'Spread', -1, mods, accuracyScale);
  const adjustedImpulse = applyPoints(absoluteImpulse, 'accuracy', 'Accuracy_Impulse', -1, mods, accuracyScale);
  const adjustedAccuracyAttributes = {
    ...accuracyAttributes,
    weapon_spread: adjustedSpread,
    weapon_spread_normalized: normalize(adjustedSpread, spread.maxToNormalize),
    weapon_accuracy_impulse_abs: adjustedImpulse,
    weapon_accuracy_impulse_normalized: normalize(adjustedImpulse, impulse.maxToNormalize),
  };
  const accuracyWithPoints = (includeSway, attributes=adjustedAccuracyAttributes, single = false) => evaluateExpression(accuracyExpression, reference => {
    const key = reference.toLowerCase().match(/^attribute'(\w+)'$/)?.[1];
    if (!includeSway && key === 'weapon_sway_ui_value') return 0;
    return attributes[key];
  }, tableValue, single);
  const accuracyRatio = accuracyWithPoints(false);
  let heavyAccuracy = null;
  // The heavy inventory stat definitions select these manufacturer columns for both accuracy terms.
  const heavyAccuracyColumn = /^inv_stat'(borg|maliwan|torgue|vladof)_heavy_weapon'$/i.exec(inventoryStats)?.[1];
  if (identity?.type === 'heavy_weapon_gadget' && heavyAccuracyColumn &&
      sourceForAccuracy?.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'")) {
    const points = pointsFor('accuracy').reduce((sum, point) => sum + point, 0);
    const omittedImpulse = impulse.operand == null && impulse.effects.length === 0;
    if ((points !== 0 || omittedImpulse) && Number.isFinite(points) && Number.isFinite(rarityScale)) {
      const f = Math.fround;
      const adjust = (term, base, row) => {
        const step = readStep(row, 'default', false, true);
        const column = readStep(row, heavyAccuracyColumn, true, true);
        const product = evaluateScaleProduct(1, term.effects, { absentScale: 1, float32: true });
        if (![base, step, column, product].every(Number.isFinite)) return null;
        const reduction = f(f(f(f(column) * f(rarityScale)) * f(step)) * f(points));
        return Math.abs(f(f(product * f(1 + Math.max(-1, -reduction))) * f(base)));
      };
      const s = adjust(spread, spread.base, 'Spread');
      const i = adjust(impulse, omittedImpulse ? 0 : impulse.base, 'Accuracy_Impulse');
      const ratio = Number.isFinite(s) && Number.isFinite(i) && accuracyWithPoints(false, { ...adjustedAccuracyAttributes,
        weapon_spread: s, weapon_spread_normalized: normalize(s, spread.maxToNormalize),
        weapon_accuracy_impulse_abs: i, weapon_accuracy_impulse_normalized: normalize(i, impulse.maxToNormalize),
      }, true);
      if (Number.isFinite(ratio) && ratio >= 0 && ratio <= 1) heavyAccuracy = ratio * 100;
    }
  } else if(identity?.type==='heavy_weapon_gadget' && pointsFor('accuracy').reduce((a,b)=>a+b,0)!==0) {
    const s=applyPoints(spread.value,'accuracy','Spread',-1,mods,2.6);
    const i=applyPoints(absoluteImpulse,'accuracy','Accuracy_Impulse',-1,mods,2.6);
    const ratio=accuracyWithPoints(false,{...adjustedAccuracyAttributes,weapon_spread:s,weapon_spread_normalized:normalize(s,spread.maxToNormalize),weapon_accuracy_impulse_abs:i,weapon_accuracy_impulse_normalized:normalize(i,impulse.maxToNormalize)});
    if(Number.isFinite(ratio)&&ratio>=0&&ratio<=1)heavyAccuracy=ratio*100;
  }
  // A positive spread driven to zero by stacked points crosses the clamp.
  // Keep the diagnostic ratio, but native accuracy at this boundary is unresolved.
  const accuracyGap = impulse.defaultStruct === 'Struct_Gadget_HW_Barrel_Init' &&
    spread.value > 0 && adjustedSpread === 0
    ? 'Accuracy stat points exhausted positive spread. Native clamp behavior is unresolved.'
    : null;
  // Preserve proven selections. Mixed cross-family and numbered sniper contexts disagree.
  const ambiguousSpread = !accuracyBehavior && cadenceSource && tied.some(m => numberedSniper(m.value));
  const mixedBeam=sourceForAccuracy?.structtype?.endsWith(".WeaponBehaviorDef_FireBeam'") && sourceForAccuracy.lightbeam &&
    [spread,impulse].every(({operand:o,base,effects})=>base==null && o?.datatablevalue?.datatable &&
      o.datatablevalue.datatable===spread.operand?.datatablevalue?.datatable && o.datatablevalue.columnname &&
      !o.datatablevalue.rowname && !o.attribute && o.constant==null && effects.every(e=>e.operation==='ScaleMultiply'));
  const projectedRatio=mixedBeam ? accuracyWithPoints(false,{...adjustedAccuracyAttributes,
    weapon_spread:0,weapon_spread_normalized:normalize(0,spread.maxToNormalize),
    weapon_accuracy_impulse_abs:0,weapon_accuracy_impulse_normalized:normalize(0,impulse.maxToNormalize)}) :
    accuracyGap && identity?.type!=='heavy_weapon_gadget' ? accuracyRatio : null;
  const accuracy = !ambiguousSpread && !accuracyGap && Number.isFinite(accuracyRatio) ? accuracyRatio * 100 : null;
  const weightSum = accuracyTerms.reduce((sum, term) => sum + term.weight, swayWeight);
  // This is a diagnostic bound, with zero sway loss and before accuracy stat points.
  const accuracyPercentCandidate = accuracyExpression && Number.isFinite(swayWeight) &&
    weightSum > 0 && accuracyTerms.every(({ value, maxToNormalize, weight }) =>
      Number.isFinite(value) && maxToNormalize > 0 && Number.isFinite(weight)) ?
    100 * (1 - accuracyTerms.reduce((sum, { value, maxToNormalize, weight }) =>
      sum + weight * Math.abs(value) / Math.max(Math.abs(value), maxToNormalize), 0) / weightSum) : null;
  const magazineEffects = byAttr('weapon_max_loaded_ammo');
  const magazineBases = magazineEffects.filter(effect => effect.operation === 'OverrideBaseValue');
  const primaryMagazineBases = magazineBases.filter(effect => Number(effect.useModeMask) === 1);
  const pairedMagazine = primaryMagazineBases.length === 2 ? pairedIndex(magazineBases) : undefined;
  const selectedMagazine = magazineBases[pairedMagazine] ?? (primaryMagazineBases.length ? primaryMagazineBases : magazineBases).at(-1);
  // Detached controls 20261213T014849712380Z and 015021277360Z. Never fill an unreadable override.
  const implicitMagazine = !selectedMagazine && identity?.type !== 'heavy_weapon_gadget' && byAttr('weapon_heat_impulse').every(e=>e.operation==='ScaleMultiply' && e.cookedValue>0) &&
    inventory?.chain?.some(entry => ['dad_ps', 'jak_ps', 'ord_ps', 'ted_ps', 'tor_ps', 'bor_sg', 'dad_sg', 'jak_sg', 'mal_sg', 'ted_sg', 'tor_sg', 'dad_ar', 'ted_ar', 'ord_ar', 'vla_sr', 'tor_ar', 'vla_ar', 'bor_sm', 'dad_sm', 'mal_sm', 'vla_sm', 'bor_sr', 'jak_sr', 'mal_sr', 'ord_sr', 'jak_ar'].includes(entry.key?.toLowerCase())) &&
    !aspects.some(a => a.value?.inv_aspect?.toLowerCase() === 'cov_weapon_heat');
  const magazineBase = implicitMagazine ? { cookedValue: 30, source: 'Implicit weapon capacity before stat points',
    excludeFromNaming: !!magazineEffects.length || !inventory.chain.some(entry => entry.key?.toLowerCase() === 'dad_ps') } : identity?.type === 'heavy_weapon_gadget' &&
    /^MagazineSize_Value_/i.test(selectedMagazine?.proposed?.columnname || '') ?
    withStructDefault(selectedMagazine, heavyBarrelSchema) : selectedMagazine;
  const magazineOps = { PreAdd: 0, PostAdd: 0, increase: 0, reduction: 0 };
  let knownMagazine = Number.isFinite(magazineBase?.cookedValue) &&
    !mods.some(mod => /^(mag_?size|max_loaded_ammo)$/i.test(mod.stattagname || ''));
  for (const effect of magazineEffects) {
    const operation = effect.operation;
    if (operation === 'OverrideBaseValue' || operation === 'ScaleMultiply') continue;
    const value = effectValue(effect);
    if (!Number.isFinite(value)) knownMagazine = false;
    else if (operation === null) magazineOps[value < 0 ? 'reduction' : 'increase'] += value;
    else if (operation === 'PreAdd' || operation === 'PostAdd') magazineOps[operation] += value;
    else knownMagazine = false;
  }
  const scaledBase = knownMagazine ? evaluateScaleProduct(magazineBase.cookedValue + magazineOps.PreAdd,
    magazineEffects.filter(effect => effect.operation === 'ScaleMultiply'), weaponScales) : null;
  const adjustedMagazine = Number.isFinite(scaledBase) ?
    scaledBase * (1 + magazineOps.increase) / (1 - magazineOps.reduction) : null;
  const pointedMagazine = applyPoints(adjustedMagazine, 'magazine_size', 'Max_Loaded_Ammo');
  const scaledMagazine = Number.isFinite(pointedMagazine) ? pointedMagazine + magazineOps.PostAdd : null;
  const magazine = Number.isFinite(scaledMagazine) ? Math.ceil(scaledMagazine) : null;
  let heavyCapacity=null;
  if(identity?.type==='heavy_weapon_gadget' && !magazineBases.length && !byAttr('weapon_heat_impulse').length &&
     magazineOps.PostAdd>0 && magazineEffects.some(e=>e.operation==='ScaleMultiply') &&
     magazineEffects.every(e=>['ScaleMultiply','PostAdd'].includes(e.operation)&&Number.isFinite(e.cookedValue)) &&
     !mods.some(m=>/^(mag_?size|max_loaded_ammo|magazine_size)$/i.test(m.stattagname||''))){
    const scaled=evaluateScaleProduct(30,magazineEffects.filter(e=>e.operation==='ScaleMultiply'),weaponScales);
    if(Number.isFinite(scaled)&&scaled>0)heavyCapacity=Math.ceil(scaled+magazineOps.PostAdd);
  }
  let sharedCapacity=null;
  if (magazine>0 && magazineBases.length>1 && new Set(magazineBases.map(e=>e.cookedValue).filter(Number.isFinite)).size>1) {
    const secondary=aspects.filter(a=>Number(a.value.usemodebitmask)===2);
    const sources=new Set(secondary.filter(a=>a.value.usemodetag).map(a=>a.part?.toLowerCase()));
    const extra=secondary.filter(a=>a.part?.toLowerCase()==='part_underbarrel_secondbarrel_acc_b')
      .flatMap(a=>a.value.statmodifiers||[]).filter(m=>m.stattagname?.toLowerCase()==='magazine_size');
    if (sources.size===1 && sources.has('part_underbarrel_07_dualdamage') && extra.length){
      const projected=applyPoints(adjustedMagazine,'magazine_size','Max_Loaded_Ammo',1,[...mods,...extra]);
      if (Number.isFinite(projected) && Math.ceil(projected+magazineOps.PostAdd)>magazine)
        sharedCapacity=Math.ceil(projected+magazineOps.PostAdd);
    }
  }
  const heatEffects = byAttr('weapon_heat_impulse');
  const activeAspect = name => aspects.some(({ value }) =>
    value.inv_aspect?.toLowerCase() === name &&
    primary(value.usemodebitmask) && ![true, 'true'].includes(value.bremovefromusemodes));
  const usesHeatMagazine = activeAspect('cov_weapon_heat') ||
    (activeAspect('weapon_heat') && activeAspect('cov_repair') &&
      magazineBase?.tableCell === 'absent' && heatEffects.some(e => e.operation === 'OverrideBaseValue'));
  const heatBases = [...new Set(heatEffects.filter(effect => effect.operation === 'OverrideBaseValue')
    .map(effect => effectValue(effect)))];
  const heatScales = heatEffects.filter(effect => effect.operation === 'ScaleMultiply');
  const heatModifiers = heatEffects.filter(e => e.operation === null).map(e => effectValue(e));
  const heatBase = heatBases.length === 1 && heatEffects.every(effect =>
    ['OverrideBaseValue', 'ScaleMultiply', null].includes(effect.operation)) ?
    evaluateScaleProduct(heatBases[0], heatScales, weaponScales) : null;
  const heatPointFactor = applyPoints(1, 'magazine_size', 'Heat_Per_Shot');
  const heatImpulse = heatBase > 0 && heatPointFactor > 0 && heatModifiers.every(Number.isFinite) ?
    heatBase * (1 + heatModifiers.reduce((s,v) => s + Math.max(v,0),0)) /
      (1 - heatModifiers.reduce((s,v) => s + Math.min(v,0),0)) / Math.min(2,heatPointFactor) : null;
  // Cancel the shared unknown base only for purely proportional magazine operations.
  const magFactor = usesHeatMagazine && magazineBases.length === 1 && magazineBase.tableCell === 'absent' &&
    magazineEffects.every(e => e.operation === 'OverrideBaseValue' || e.operation === 'ScaleMultiply' ||
      (e.operation === null && Number.isFinite(effectValue(e)))) ?
    evaluateScaleProduct(1, magazineEffects.filter(e => e.operation === 'ScaleMultiply'), weaponScales) : null;
  const heatMagRatio = magFactor > 0 ? applyPoints(magFactor * (1 + magazineOps.increase) /
    (1 - magazineOps.reduction), 'magazine_size', 'Max_Loaded_Ammo') : null;
  const shotsToOverheat = heatImpulse > 0 && magazine === null && usesHeatMagazine ?
    evaluateExpression(readFormula.expressionFor("attribute'weapon_shots_to_overheat'"),
      ref => ref.toLowerCase() === "attribute'weapon_heat_impulse'" ? heatImpulse : null, tableValue) : null;
  // The card rounds a Float32 reciprocal up. Keep the fractional cycle operand separate.
  const heatTile = shotsToOverheat>0 && heatPointFactor>0 && heatModifiers.length===0 ?
    Math.fround(1 / Math.fround(Math.fround(heatBase) / Math.fround(Math.min(2,heatPointFactor)))) : null;
  // Estimate only the visible capacity. Repair timing is independent.
  const heatTail = heatEffects.at(-1);
  const heatPreview = usesHeatMagazine && magazine==null && heatBases.length>1 && heatPointFactor>0 &&
    heatEffects.every(e=>e.operation==='OverrideBaseValue' && effectValue(e)>0 && /^part_mag_/i.test(e.part)) ?
    evaluateExpression(readFormula.expressionFor("attribute'weapon_shots_to_overheat'"),
      ref=>ref.toLowerCase()==="attribute'weapon_heat_impulse'" ? effectValue(heatTail)/Math.min(2,heatPointFactor) : null,tableValue) : null;
  const radiusEffects = byAttr('weapon_damage_radius');
  const radiusOverrides = radiusEffects.filter(effect =>
    effect.operation === 'OverrideBaseValue' && effect.tableCell !== 'absent');
  const radiusScales = radiusEffects.filter(effect => effect.operation === 'ScaleMultiply');
  const radiusAdditions = radiusEffects.filter(effect => effect.operation === 'PreAdd')
    .map(effect => effectValue(effect));
  const unknownRadiusEffects = radiusEffects.some(effect =>
    !['OverrideBaseValue', 'ScaleMultiply', 'PreAdd'].includes(effect.operation));
  const radiusBases = new Set(radiusOverrides.map(effect => effectValue(effect)));
  // A terminal magazine radius binding replaces earlier barrel table values.
  // Do not extend this to competing barrel overrides or interleaved sources.
  const magazineBinding = effect => /^attribute'weapon_mag_tor_radius_/i.test(effect.sourceAttribute || '');
  const firstBinding = radiusOverrides.findIndex(magazineBinding);
  const terminalBindings = radiusOverrides.slice(firstBinding);
  const magazineWins = firstBinding > 0 &&
    radiusOverrides.slice(0, firstBinding).every(e => !e.sourceAttribute && Number.isFinite(e.cookedValue)) &&
    terminalBindings.every(e => magazineBinding(e) && Number.isFinite(effectValue(e)) &&
      effectValue(e) === effectValue(terminalBindings[0]));
  // The Torgue barrel's radius survives a terminal magazine binding.
  const torgueRadii = new Set(radiusOverrides.filter(e=>/(?:weapon|unique)_.*barrel_init/i.test(e.proposed?.datatable||'') && /^tor_/i.test(e.proposed?.rowname||'') &&
    /^part_(unique_)?barrel_/i.test(e.part||'') && Number.isFinite(e.cookedValue)).map(e=>e.cookedValue));
  // A unique Torgue barrel immediately before a magazine binding survives later standard barrel overrides.
  const beforeMag = radiusOverrides[firstBinding - 1];
  const boundRadius = firstBinding > 0 && /^tor_/i.test(beforeMag.proposed?.rowname || '') &&
    torgueRadii.has(beforeMag.cookedValue) && terminalBindings.every(e => magazineBinding(e) ||
      (/weapon_.*barrel_init/i.test(e.proposed?.datatable || '') && Number.isFinite(e.cookedValue)));
  const radiusBase = (magazineWins || boundRadius) && torgueRadii.size===1 ? [...torgueRadii][0] : radiusBases.size === 1 ? radiusBases.values().next().value :
    magazineWins ? effectValue(terminalBindings[0]) : null;
  const directRadius = Number.isFinite(radiusBase) && !unknownRadiusEffects &&
    radiusAdditions.every(Number.isFinite) ?
    evaluateScaleProduct(radiusBase + radiusAdditions.reduce((sum, value) => sum + value, 0),
      radiusScales, weaponScales) : null;
  const radiusDefault = manufacturer?.toLowerCase() === 'maliwan' && identity?.type === 'weapon_sr';
  const localRadiusPoints = aspects.filter(a=>a.value.usemodebitmask!=null && primary(a.value.usemodebitmask))
    .flatMap(a=>a.value.statmodifiers??[]);
  const sharedRadiusPoints = aspects.filter(a=>a.value.usemodebitmask==null).flatMap(a=>a.value.statmodifiers??[]);
  const radiusStep = (base,rows)=>applyPoints(base,'splash_radius','Damage_Radius',1,rows,1,radiusDefault);
  const damageRadius = radiusStep(radiusStep(directRadius,sharedRadiusPoints),localRadiusPoints);
  // Keep mixed radius predictions separate from resolved tertiary stats.
  // Prefer conventional Torgue then Maliwan splash sources over incidental
  // radius rows. Heavy ordnance tables do not share that preference.
  const radiusRank = e=>magazineBinding(e) ? 0.5 : /_hw_/i.test(e.proposed?.datatable||'') ? 0 :
    /^tor_/i.test(e.proposed?.rowname||'') ? 2 : /^mal_/i.test(e.proposed?.rowname||'') ? 1 : 0;
  const preferredRadius = radiusAdditions.length && !radiusOverrides.some(magazineBinding) && radiusOverrides.every((e,i)=>e.part===radiusOverrides.at(-1).part || radiusOverrides.findIndex(v=>v.part===e.part)===i) ? radiusOverrides.at(-1) :
    radiusOverrides.reduce((best,e)=>!best || radiusRank(e)>=radiusRank(best) ? e : best,null);
  const bindingValues = new Set(radiusOverrides.filter(magazineBinding).map(e=>effectValue(e)));
  const tailRadius = damageRadius==null && radiusBases.size>1 && bindingValues.size<=1 &&
    // Repeated earlier overrides make terminal precedence ambiguous.
    (radiusOverrides.some(e=>radiusRank(e)>0) || !radiusAdditions.length || radiusOverrides.every((e,i)=>e.part===radiusOverrides.at(-1).part || radiusOverrides.findIndex(v=>v.part===e.part)===i)) &&
    radiusAdditions.every(Number.isFinite) && !unknownRadiusEffects &&
    radiusOverrides.every(e=>magazineBinding(e) ? Number.isFinite(effectValue(e)) : /^part_(unique_)?barrel_/i.test(e.part) && Number.isFinite(e.cookedValue)) ?
    evaluateScaleProduct(effectValue(preferredRadius)+radiusAdditions.reduce((a,b)=>a+b,0),radiusScales,weaponScales) : null;
  const overrides = radiusEffects.filter(e=>e.operation==='OverrideBaseValue');
  const resetRadius = directRadius>0 && radiusAdditions.length===1 && radiusAdditions[0]>0 &&
    overrides.length>=3 && overrides[0].cookedValue>0 && overrides.slice(1).every(e=>
      e.tableCell==='absent' && e.part===overrides[1].part && /^part_barrel_/i.test(e.part)) ?
    radiusStep(radiusStep(evaluateScaleProduct(radiusAdditions[0],radiusScales,weaponScales),sharedRadiusPoints),localRadiusPoints) : null;
  const radiusPreview = radiusStep(radiusStep(tailRadius,sharedRadiusPoints),localRadiusPoints);
  const critEffects = byAttr('weapon_damage_modifier_add_critical_hit');
  // Only additive operations are supported here. A scale or override still blocks resolution.
  const critDeltas = critEffects.map(effect => effect.operation === 'PreAdd' ? effectValue(effect, 0) :
    effect.operation === 'PostAdd' ? effectValue(effect) : null);
  const critPoints = pointsFor('critical_damage');
  const critStep = critPoints.length ? readStep('Critical_Damage', 'default') : 0;
  const critManufacturer = critPoints.length && manufacturer ? readStep('Critical_Damage', manufacturer, true) : 1;
  const criticalDamage = [...critDeltas, ...critPoints, critStep, critManufacturer].every(Number.isFinite) &&
    (!critPoints.length || Number.isFinite(rarityScale)) ?
    critDeltas.reduce((sum, value) => sum + value, 0) +
      critPoints.reduce((sum, value) => sum + value, 0) * critStep * critManufacturer * (rarityScale ?? 1) : null;
  const shotEffects = byAttr('weapon_shot_cost');
  const shotOverrides = [...new Set(shotEffects.filter(effect =>
    effect.operation === 'OverrideBaseValue' && effect.tableCell !== 'absent').map(effect => effectValue(effect)))];
  const shotAdditions = shotEffects.filter(effect => effect.operation === 'PreAdd').map(effect => effectValue(effect, 0));
  const behaviorCosts = new Set(modes.map(({ value }) => value.behavior.shotammocost)
    .filter(value => value !== undefined).map(value =>
      typeof value === 'string' && value.trim() ? Number(value) :
        value?.datatablevalue ? tableValue(value.datatablevalue) : null));
  const shotBase = shotOverrides.length === 1 ? shotOverrides[0] :
    shotOverrides.length === 0 && behaviorCosts.size <= 1 ?
      behaviorCosts.size ? behaviorCosts.values().next().value : 1 : null;
  const shotCost = Number.isFinite(shotBase) && shotAdditions.every(Number.isFinite) &&
    shotEffects.every(effect => ['PreAdd', 'OverrideBaseValue', 'ScaleMultiply'].includes(effect.operation)) ?
    evaluateScaleProduct(shotBase + shotAdditions.reduce((sum, value) => sum + value, 0),
      shotEffects.filter(effect => effect.operation === 'ScaleMultiply'), weaponScales) : null;
  // The first winner controls the counter independently of cycle selection.
  const shown = tied.length>1 && identity?.type!=='heavy_weapon_gadget' &&
    tied.every(m=>m.value.behavior.shotammocost===undefined || /^\d+$/.test(m.value.behavior.shotammocost)) &&
    shotEffects.every(e=>e.operation==='ScaleMultiply' && Number.isFinite(e.cookedValue)) ?
    evaluateScaleProduct(Number(tied[0].value.behavior.shotammocost??1),shotEffects,weaponScales) : null;
  const displayShotCost=Number.isInteger(shown)&&shown>=1&&shown<=2147483647?shown:null;
  const projectileOperand = behavior?.projectilespershot;
  const projectileEffects = byAttr('weapon_projectile_per_shot').filter(e =>
    identity?.type === 'heavy_weapon_gadget' || !e.turretProjectile);
  // Detached heavy ordnance cards compare the uncharged projectile.
  const unchargedOrderProjectile = identity?.type === 'heavy_weapon_gadget' &&
    behavior?.structtype?.endsWith(".WeaponBehaviorDef_OrderFireProjectile'") &&
    behavior.lightprojectile && Number(behavior.automaticburstcount) === 1 &&
    (Number(behavior.loadedshotsadditionalprojectiles?.constant) === 0 ||
      (behavior.loadedshotsadditionalprojectiles === undefined && !projectileOperand &&
       [false, 'false'].includes(behavior.bburstcountoverridesadditionalprojectiles))) &&
    (!projectileEffects.length || (orderHeavy &&
      projectileEffects.every(e=>e.operation==='PreAdd' && e.cookedValue===1)));
  // A table asset alone addresses no cell. Preserve the serialized
  // constant only when both selectors are absent.
  const projectileRef = projectileOperand?.datatablevalue;
  const projectileCell = projectileRef && (projectileRef.rowname || projectileRef.columnname ||
    !projectileOperand.constant) ?
    readFormula.lookupTable(projectileOperand.datatablevalue) : null;
  const projectileDefault = projectileCell?.status === 'absent' && barrelSchema &&
    projectileCell.rowStruct?.toLowerCase() === `asset'${barrelSchema.package}.${barrelSchema.struct}'`.toLowerCase() ?
    barrelSchema.fields.find(field => /^projectilespershot_value_/i.test(field.name))?.default : null;
  const baseProjectiles = projectileCell ?
    tableValue(projectileOperand.datatablevalue) ?? projectileDefault :
    typeof projectileOperand?.constant === 'string' && projectileOperand.constant.trim() ?
      Number(projectileOperand.constant) :
      !projectileOperand && beam && !projectileEffects.length ? 1 :
      !projectileOperand && behavior?.lightprojectile &&
      (behavior.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'") || unchargedOrderProjectile ||
        (displayTie && behavior.structtype?.endsWith(".WeaponBehaviorDef_OrderFireProjectile'"))) ? 1 : null;
  const projectileAdds = projectileEffects.filter(effect => effect.operation === 'PreAdd').map(effect => effectValue(effect));
  // In a heavy display projection identical unit overrides agree with the implicit single projectile.
  const unitOverride = displayTie && identity?.type==='heavy_weapon_gadget' && !projectileOperand &&
    baseProjectiles===1 && projectileEffects.length>0 && projectileEffects.every(e=>
      e.operation==='OverrideBaseValue' && Number(e.cookedValue)===1);
  const projectiles = unitOverride ? 1 : Number.isFinite(baseProjectiles) && projectileAdds.every(Number.isFinite) &&
    projectileEffects.every(effect => ['PreAdd', 'ScaleMultiply'].includes(effect.operation)) ?
    evaluateScaleProduct(baseProjectiles + projectileAdds.reduce((sum, value) => sum + value, 0),
      projectileEffects.filter(effect => effect.operation === 'ScaleMultiply'), weaponScales) : null;
  const shotsPerMagazine = [magazine, shotCost].every(Number.isFinite) && shotCost > 0 ?
    evaluateExpression(readFormula.expressionFor("attribute'weapon_shots_per_mag'"), ref =>
      ({ "attribute'weapon_max_loaded_ammo'": magazine, "attribute'weapon_shot_cost'": shotCost })[ref.toLowerCase()],
    tableValue) : shotsToOverheat;
  const chargeSources = aspects.filter(({ value }) => primary(value.usemodebitmask) &&
    value.behavior?.structtype?.endsWith(".WeaponBehaviorDef_Charge'"));
  const chargeSelection = selectFiringBehaviors(chargeSources, 1, () => true);
  const activeCharges = chargeSelection.candidates;
  const replacement = chargeSelection.status === 'selected' && chargeSelection.winners[0];
  const replacesOrder = activeCharges.length === 2 && replacement &&
    replacement.value.inv_aspect?.toLowerCase() === 'borg_charge' &&
    replacement.value.selectionpriority === 'Medium' &&
    activeCharges.some(a => a.value.inv_aspect?.toLowerCase() === 'order_charge' &&
      a.value.selectionpriority == null) &&
    chargeSources.every(a => !a.unresolved?.length) &&
    chargeSources.some(a => a.part === replacement.part && a.value.selectionpriority === 'Low' &&
      a.value.inv_aspect?.toLowerCase() === 'order_charge' &&
      [true, 'true'].includes(a.value.bremovefromusemodes));
  const chargeBehaviors = replacesOrder ? chargeSelection.winners : activeCharges;
  const [chargeAspect] = chargeBehaviors;
  // Repeated copies of the same Ripper magazine supply one timing operand.
  // Keep all part occurrences and modifier contributions intact.
  const repeatedCharge = chargeBehaviors.length > 1 && !!chargeAspect.part &&
    chargeAspect.value.inv_aspect?.toLowerCase() === 'borg_charge' &&
    chargeBehaviors.every(entry => entry.part === chargeAspect.part && !entry.unresolved?.length &&
      JSON.stringify(entry.value) === JSON.stringify(chargeAspect.value));
  const chargeAddress = chargeAspect?.value.behavior.chargetime?.datatablevalue;
  const chargeCell = chargeAddress ? readFormula.lookupTable(chargeAddress) : null;
  const chargeDefault = chargeCell?.status === 'absent' && chargeSchema &&
    chargeCell.rowStruct?.toLowerCase() === `asset'${chargeSchema.package}.${chargeSchema.struct}'`.toLowerCase() ?
    chargeSchema.fields.find(field => field.name.toLowerCase() === chargeAddress.columnname?.toLowerCase())?.default : null;
  const chargeOperand = chargeAspect?.value.behavior.chargetime;
  const constantCharge = !chargeOperand?.attribute && !chargeAddress &&
    typeof chargeOperand?.constant === 'string' && chargeOperand.constant.trim() ?
    Number(chargeOperand.constant) : null;
  // Native comparison uses the uncharged shot for a single ordinary
  // Order charge behavior. Loaded projectile counts remain independent.
  const orderPrimary = supportedDamageMode && identity?.type?.startsWith('weapon_') &&
    behavior?.structtype?.endsWith(".WeaponBehaviorDef_OrderFireProjectile'") &&
    !!behavior.lightprojectile;
  const orderSingleDisplay = orderPrimary && !projectileOperand && !projectileEffects.length;
  const orderTap = orderPrimary && (orderSingleDisplay || projectiles === 1) &&
    chargeBehaviors.length === 1 && chargeAspect.value.selectionpriority == null &&
    chargeAspect.value.inv_aspect?.toLowerCase() === 'order_charge' &&
    chargeAddress?.datatable?.toLowerCase() === "gbx_ue_data_table'weapon_orderfiring'" &&
    !byAttr('weapon_charge_time').length && !byAttr('weapon_max_charge_stack').length &&
    !pointsFor('charge_time').length && !showsCyclicRate;
  // One effective second per comparison cycle in the frozen operand trials.
  // No inference about general charge defaults or actual trigger duration.
  const implicitOrderCycle = supportedDamageMode && chargeBehaviors.length === 1 &&
    chargeAspect.value.selectionpriority === 'Legendary' && chargeOperand == null &&
    chargeAspect.value.inv_aspect === 'order_charge' &&
    chargeAspect.value.behavior.behaviorclass?.endsWith(".WeaponBehavior_OrderCharge'") &&
    chargeAspect.value.behavior.bchargebeforeeachuse === 'true' &&
    behavior?.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'") &&
    burstCount > 1 && burstCount === shotsPerMagazine && !showsCyclicRate &&
    !byAttr('weapon_charge_time').length && !byAttr('weapon_max_charge_stack').length &&
    !pointsFor('charge_time').length && !pointsFor('fire_rate').length;
  // Detached charge-branch controls separate a one-second comparison
  // base from the unrelated table row with the same name. Only use this
  // fallback for a single selected barrel's incomplete burst-charge binding.
  const missingChargeTable = chargeBehaviors.length === 1 && modes.length === 1 &&
    chargeAspect.part === modes[0].part && chargeAspect.value.inv_aspect === 'Charge' &&
    chargeAspect.value.behavior.behaviorclass?.endsWith(".WeaponBehavior_Charge'") &&
    chargeAspect.value.behavior.bchargebeforeeachuse === 'true' &&
    !chargeAddress?.datatable && !!chargeAddress?.rowname && !!chargeAddress?.columnname &&
    chargeOperand.constant == null && !chargeOperand.attribute &&
    chargeAspect.value.behavior.maxchargestack == null &&
    burstCount > 1 && shotsPerMagazine > 0 && shotsPerMagazine % burstCount === 0 &&
    !showsCyclicRate && supportedDamageMode;
  const chargeOverhead = implicitOrderCycle ? 1 : orderTap || chargeBehaviors.length === 0 ? 0 :
    (chargeBehaviors.length === 1 || repeatedCharge) &&
    (chargeAspect.value.selectionpriority == null || replacesOrder) &&
    !byAttr('weapon_charge_time').length && !byAttr('weapon_max_charge_stack').length &&
    !pointsFor('charge_time').length ?
      chargeAspect.value.inv_aspect?.toLowerCase() === 'borg_charge' ?
        tableValue(chargeAddress || {}) ?? chargeDefault :
        missingChargeTable ? 1 :
        chargeAspect.value.inv_aspect?.toLowerCase() === 'charge' &&
          chargeAspect.value.behavior.maxchargestack == null && Number.isFinite(constantCharge) ?
          constantCharge : null : null;
  // The single-charge Ripper comparison uses fire-rate points with the
  // Charge_Time row, whose manufacturer scales differ from Fire_Rate.
  const usesRipperCharge = chargeAspect?.value.inv_aspect?.toLowerCase() === 'borg_charge';
  const scaledCharge = chargeOverhead > 0 ?
    applyPoints(chargeOverhead, 'fire_rate', 'Charge_Time', -1) : chargeOverhead;
  // Two independent rolls across levels support the default step in this scope.
  const stockDefaultStep = Boolean(usesRipperCharge && chargeCell?.status === "absent" && chargeAddress?.rowname?.toLowerCase() === "mal_sr" && chargeOverhead > 0);
  const chargeScaleUnverified = Boolean(!stockDefaultStep && stockReload && usesRipperCharge &&
    Number.isFinite(scaledCharge) && scaledCharge !== chargeOverhead);
  const compareCharge = chargeScaleUnverified ? null : stockDefaultStep ?
    applyPoints(chargeOverhead, "fire_rate", "Charge_Time", -1, mods, 1, true) : scaledCharge;
  const ripperDpsCharge = usesRipperCharge ? compareCharge : null;
  // Preserve the unrounded selected operand. Agreement after display rounding
  // alone cannot establish a cycle time.
  const selectedReload = reload == null && !reloadRemoved && Number.isFinite(magazineDisplay) &&
    reloadDisplayFactor > 0 && (selection.status === 'selected' || (displayTie && selectedMode)) &&
    (!chargeSources.length || replacesOrder) ?
    adjustReload(reloadOperands[lastMagazine]) * reloadDisplayFactor : null;
  const invariantZero = !selectedMode && !chargeSources.length && identity?.type !== 'heavy_weapon_gadget' &&
    reloadDisplayFactor === 0 && reloadConsensus === 0 && reloadEffects.length === reloadOverrides.length &&
    [...reloadBases].every(value => Number.isFinite(value) && value > 0);
  let cycleReload = reload ?? selectedReload ?? (invariantZero ? 0 : null);
  const operands = key => byAttr('weapon_' + key).map(e => e.cookedValue);
  const loads = operands('is_single_load'), barrels = new Set(operands('part_barrel_value'));
  const loops = new Set(operands('single_load_reload_loop_percent'));
  if (behavior && !reloadRemoved && reloadBases.size > 1 && reloadOverrides.length > 2 && new Set(reloadOperands).size < reloadOverrides.length && reloadDisplayFactor > 0 &&
      lastMagazine === reloadOverrides.length - 1 && lastMagazine >= 0 && reloadOperands[lastMagazine] > 0 &&
      operands('part_reload_value').at(-1) === 2 && loads.length && loads.every(x => x === 1) &&
      barrels.size === 1 && loops.size === 1 && [...loops][0] > 0 && magazine > 0) {
    const params = {
      "attribute'weapon_reload_time'": adjustReload(reloadOperands[lastMagazine]) * reloadDisplayFactor,
      "attribute'weapon_single_load_reload_loop_percent'": [...loops][0],
      "attribute'weapon_max_loaded_ammo'": magazine,
      "attribute'weapon_compare_feed_increment'": barrels.has(2) ? 2 : 1
    };
    const loop = evaluateExpression(readFormula.expressionFor("attribute'weapon_reload_time_single_load'"),
      ref => params[ref.toLowerCase()], tableValue);
    if (Number.isFinite(loop) && loop > 0) cycleReload = displayReloadSeconds = loop;
  }
  // A mixed single-load feed can retain a positive loop after combined point scaling saturates.
  let loopPreview=null;
  if(identity.type==='weapon_sg' && !reloadRemoved && !usesScopedReloadPoints && reloadDisplayFactor===0 &&
     maskedReloadPoints>0 && reloadBases.size>1 && reloadEffects.length===reloadOverrides.length &&
     reloadOperands.at(-1)>0 && /^part_mag_/i.test(reloadOverrides.at(-1).part) &&
     loads.length && loads.every(x=>x===1) && barrels.has(1) && barrels.has(2) && barrels.size===2 &&
     loops.size===1 && [...loops][0]>0 && magazine>0) {
    const shared=1-(reloadPoints.reduce((a,b)=>a+b,0)-maskedReloadPoints)*reloadStep;
    const local=1-maskedReloadPoints*reloadStep;
    if(shared>0 && shared<1 && local>0){
      const args={"attribute'weapon_reload_time'":adjustReload(reloadOperands.at(-1))*shared*local,
        "attribute'weapon_single_load_reload_loop_percent'":[...loops][0],
        "attribute'weapon_max_loaded_ammo'":magazine,"attribute'weapon_compare_feed_increment'":1};
      loopPreview=evaluateExpression(readFormula.expressionFor("attribute'weapon_reload_time_single_load'"),
        ref=>args[ref.toLowerCase()],tableValue);
    }
  }
  const singleOrderReplacement = orderSingleDisplay && replacesOrder && ripperDpsCharge > 0;
  const dpsInputs = {
    "attribute'weapon_damage_per_shot'": orderTap || singleOrderReplacement ? damage : Number.isFinite(damage) && Number.isFinite(projectiles) ?
      damage * projectiles : null,
    "attribute'weapon_compare_shots_per_mag'": shotsPerMagazine,
    "attribute'weapon_compare_burst_fire_rate'": rate,
    "attribute'weapon_compare_reload_time'": reloadRemoved ? 0 : cycleReload,
    "attribute'weapon_compare_charge_time'": compareCharge,
  };
  const evaluateCycle = (inputs, single = false) => evaluateExpression(readFormula.expressionFor("attribute'weapon_dps_estimate'"),
    ref => inputs[ref.toLowerCase()], tableValue, single);
  const neutralReload=statScale===1 && !rarity && behavior && !reloadRemoved &&
    reloadOverrides.length>2 && new Set(reloadOperands).size<reloadOverrides.length &&
    lastMagazine===reloadOverrides.length-1 && reloadDisplayFactor>0 && reloadOperands[lastMagazine]>0 ?
    adjustReload(reloadOperands[lastMagazine])*reloadDisplayFactor : null;
  const neutralCycle=neutralReload>0 && !showsCyclicRate && burstCount===1 && Number.isFinite(compareCharge) && compareCharge>=0 &&
    shotsPerMagazine>0 && rate>0 && dpsInputs["attribute'weapon_damage_per_shot'"]>0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_compare_reload_time'":neutralReload}) : null;
  const trialZero = (cycleReload == null && !chargeSources.length && reloadDisplayFactor === 0 &&
    reloadBases.size > 1 && reloadEffects.length === reloadOverrides.length &&
    [...reloadBases].every(v => Number.isFinite(v) && v > 0)) || (cycleReload < 0 && displayReloadSeconds === 0);
  // Explicit reload overrides without stat points already drive the displayed time.
  // Do not extend this projection to ambiguous repeated projectile transformations.
  const splitTiming = cycleReload==null && orderedReload==null && splitPreview>0 && shotsPerMagazine>=100*rate;
  const orderedTiming = splitTiming || !reloadRemoved && cycleReload == null && orderedReload > 0 &&
    !(selection.candidates.length > 1 && tied.length === 1 && projectileEffects.length);
  const projectedReload = splitTiming ? splitPreview : orderedTiming ? orderedReload : reloadRemoved ? 0 : cycleReload ?? (reloadDisplayFactor === 0 && reloadConsensus === 0 ? 0 :
    Number.isFinite(magazineDisplay ?? terminalRipper) && reloadDisplayFactor > 0 ? adjustReload(reloadOperands[lastMagazine])*reloadDisplayFactor : null);
  const kinds = chargeBehaviors.map(a=>a.value.inv_aspect?.toLowerCase());
  // Burst overrides already select cyclic cadence. Project the same rate through
  // the installed cycle only with a full burst and Ripper-compatible charge sources.
  const cyclicTrial = showsCyclicRate && kinds.includes('borg_charge') &&
    kinds.every(k => ['borg_charge','charge'].includes(k)) && shotsPerMagazine >= rate;
  // Compare effective operands, never choose between conflicting charge times.
  const constantTimes = compareCharge == null && !showsCyclicRate && chargeBehaviors.length > 1 &&
    !byAttr('weapon_charge_time').length && !byAttr('weapon_max_charge_stack').length && !pointsFor('charge_time').length ?
    chargeBehaviors.map(({value:v}) => {
      const op = v.behavior?.chargetime;
      if (v.inv_aspect?.toLowerCase() !== 'charge' || v.selectionpriority != null || v.behavior?.maxchargestack != null ||
          op?.attribute || op?.datatablevalue || !String(op?.constant ?? '').trim()) return null;
      return applyPoints(Number(op.constant),'fire_rate','Charge_Time',-1,mods,1,
        !inventory?.chain?.some(e=>/^bor_sg$/i.test(e.key)));
    }) : [];
  const commonTime = constantTimes.length && constantTimes.every(n => Number.isFinite(n) && n === constantTimes[0]) ? constantTimes[0] : null;
  // Project a complete short burst when the ordered reload is known
  // or zero. Keep uncertain charge out of verified cycle values.
  const shortTrial = !showsCyclicRate && (orderedTiming || (projectedReload===0 && kinds.every(k=>k==="borg_charge"))) &&
    shotsPerMagazine>=rate && kinds.includes('borg_charge') &&
    kinds.every(k=>['borg_charge','charge'].includes(k));
  // Short Ripper cycles with ordinary ammo costs can use scaled charge as an estimate.
  const shortRipper = !showsCyclicRate && burstCount === 1 && [1,2].includes(shotCost) &&
    kinds.includes('borg_charge') && kinds.every(k=>['borg_charge','charge'].includes(k));
  // Single primary charge with omitted time. Only use the unit default for a cycle estimate.
  const implicitPrimaryCharge = !showsCyclicRate && burstCount===1 && shotCost===1 && kinds.length===1 &&
    kinds[0]==='charge' && !chargeOperand && modes.length===1 && chargeAspect.part===modes[0].part &&
    !chargeAspect.value.behavior.maxchargestack && !byAttr('weapon_charge_time').length &&
    !pointsFor('charge_time').length && inventory?.chain?.some(e=>/^bor_sr$/i.test(e.key));
  const timingWindow = implicitPrimaryCharge || shortTrial || shortRipper || commonTime != null || (showsCyclicRate ? cyclicTrial : shotsPerMagazine >= 4*rate);
  // A long magazine bounds uncertainty from a competing initial charge.
  // Evaluate the uncharged Order shot through the installed expression.
  const projectedTap = displayTie && !showsCyclicRate && shotsPerMagazine>=100*rate &&
    behavior?.structtype?.endsWith(".WeaponBehaviorDef_OrderFireProjectile'") && behavior.lightprojectile &&
    kinds[0]==='order_charge' && kinds.includes('borg_charge') &&
    kinds.every(k=>['order_charge','charge','borg_charge'].includes(k)) &&
    chargeAddress?.datatable?.toLowerCase()==="gbx_ue_data_table'weapon_orderfiring'" &&
    !chargeAspect.value.selectionpriority && !byAttr('weapon_charge_time').length &&
    !byAttr('weapon_max_charge_stack').length && !pointsFor('charge_time').length;
  const seconds = compareCharge ?? (implicitPrimaryCharge ? applyPoints(1,"fire_rate","Charge_Time",-1) : null) ?? commonTime ?? (projectedTap ? 0 : null) ?? (timingWindow && kinds.includes('borg_charge') &&
    kinds.every(k=>['borg_charge','charge'].includes(k)) ? applyPoints(1,'fire_rate','Charge_Time',-1,mods,1,
      !inventory?.chain?.some(e=>/^bor_(sr|sm)$/i.test(e.key))) : null);
  let timingEstimate = behavior && timingWindow && rate>0 && shotsPerMagazine>=burstCount && burstCount>=1 &&
    (kinds.length || orderedTiming) && (orderedTiming || cyclicTrial || cycleReload==null || compareCharge==null) && Number.isFinite(projectedReload) && projectedReload>=0 &&
    Number.isFinite(seconds) && seconds>=0 && seconds<=1 && dpsInputs["attribute'weapon_damage_per_shot'"]>0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_compare_reload_time'":projectedReload,"attribute'weapon_compare_charge_time'":seconds}) : null;
  // Preserve the original estimate if the single-precision cycle overflows.
  if (timingEstimate >= 1e7) {
    const rounded = evaluateCycle({...dpsInputs,"attribute'weapon_compare_reload_time'":projectedReload,
      "attribute'weapon_compare_charge_time'":seconds}, true);
    if (rounded > 0) timingEstimate = rounded;
  }
  // In long cycles compare the final reload source without feeding it into verified timing.
  const longReload = projectedReload ?? (reloadDisplayFactor > 0 &&
    reloadEffects.length === reloadOverrides.length && reloadOperands.at(-1)>0 &&
    /^part_mag_/i.test(reloadOverrides.at(-1)?.part) ? reloadOperands.at(-1)*reloadDisplayFactor : null);
  const longCharge = seconds ?? (kinds.length && kinds.every(k=>['order_charge','charge','borg_charge'].includes(k)) &&
    Number.isFinite(rate) ? applyPoints(1,'fire_rate','Charge_Time',-1,mods,1,true) : null);
  const negligibleReload = longReload == null && reloadConsensus===0 && displayReloadSeconds===0 &&
    shotsPerMagazine>=100*rate && longCharge===0 && !showsCyclicRate;
  // A scaled Ripper charge is a bounded estimate when its contribution
  // is small relative to the firing and reload window. Exclude high shot costs.
  const boundedCharge = burstCount===1 && [1,2].includes(shotCost) && kinds.includes('borg_charge') &&
    shotsPerMagazine>=rate && Number.isFinite(longReload) && Number.isFinite(longCharge) &&
    (longReload>0 || shotsPerMagazine>=10*rate) && longCharge*20 <= shotsPerMagazine/rate+longReload;
  const orderSource = kinds.includes('order_charge'), ripperSource = kinds.includes('borg_charge');
  const mixedBurst = showsCyclicRate && burstCount>1 && orderSource && ripperSource &&
    shotsPerMagazine>=30*rate && longCharge!=null && longCharge*100*rate<=shotsPerMagazine;
  const single = !showsCyclicRate && burstCount===1;
  const estimatedOrderTap = single && orderSource && !ripperSource && seconds==null && shotCost===1 &&
    shotsPerMagazine>=4*rate && kinds.every(k=>['order_charge','charge'].includes(k));
  const scaledZero = single && orderSource && ripperSource && longCharge===0 &&
    behavior?.structtype?.endsWith(".WeaponBehaviorDef_OrderFireProjectile'");
  const knownCharge = single && shotCost>2 && compareCharge>0 && ripperSource && kinds.every(k=>k==='borg_charge');
  const sharedRipper=single && shotCost===2 && chargeBehaviors.length>1 && longCharge===1 &&
    !byAttr('weapon_charge_time').length && !byAttr('weapon_max_charge_stack').length && !pointsFor('charge_time').length &&
    chargeBehaviors.every(({value:v})=>{
      const op=v.behavior.chargetime, addr=op?.datatablevalue;
      if(v.inv_aspect?.toLowerCase()!=='borg_charge'||v.selectionpriority!=null||op?.attribute||op?.constant!=null||
         addr?.datatable!=="gbx_ue_data_table'Table_WeaponBorgCharge_Init'")return false;
      const cell=readFormula.lookupTable(addr);
      return cell?.status==='absent' && chargeSchema &&
        cell.rowStruct?.toLowerCase()===`asset'${chargeSchema.package}.${chargeSchema.struct}'`.toLowerCase() &&
        chargeSchema.fields.find(f=>f.name.toLowerCase()===addr.columnname?.toLowerCase())?.default===1;
    });
  const finalRipper = single && (shotCost===1 || sharedRipper) && ripperSource && shotsPerMagazine>=rate &&
    reloadEffects.length===reloadOverrides.length && reloadOperands.length>=2 && longCharge>0 &&
    (longReload!=null && projectedReload==null && reloadOperands.at(-1)===reloadOperands.at(-2) ||
     longReload==null && displayReloadSeconds>0 && displayReloadSeconds===reloadOperands.at(-1) &&
     reloadOverrides.at(-1)?.part?.toLowerCase()==='part_mag_05_borg');
  const estimatedReload = longReload ?? (finalRipper ? displayReloadSeconds : null);
  // Only adjust the estimated one-second fallback after cycle eligibility is established.
  const chargePenalties = byAttr('weapon_charge_time');
  const cycleCharge = seconds == null && longCharge > 0 && orderSource && chargePenalties.length &&
    chargePenalties.every(e => e.operation === null && Number.isFinite(e.cookedValue) && e.cookedValue < 0)
    ? longCharge / chargePenalties.reduce((factor, e) => factor - e.cookedValue, 1) : longCharge;
  const longCycle = timingEstimate==null && (!showsCyclicRate || mixedBurst) && behavior && rate>0 &&
    (shotsPerMagazine>=100*rate || boundedCharge || mixedBurst || estimatedOrderTap || scaledZero || knownCharge || finalRipper) &&
    shotsPerMagazine>=burstCount && burstCount>=1 && (negligibleReload || Number.isFinite(estimatedReload) && estimatedReload>=0) &&
    longCharge!=null && longCharge>=0 && (longCharge<=1 || (knownCharge && longCharge*100*rate<=shotsPerMagazine)) && dpsInputs["attribute'weapon_damage_per_shot'"]>0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_compare_reload_time'":estimatedReload??0,"attribute'weapon_compare_charge_time'":estimatedOrderTap?0:cycleCharge}) : null;
  // A trailing underbarrel can override the time outside the heat cycle.
  const tail = reloadOverrides.filter(e=>!/^part_mag_.*_barrel_/i.test(e.part)).slice(-3);
  const thrownTime = projectedReload==null && !reloadRemoved && reloadDisplayFactor>0 &&
    tail.length===3 && /^part_underbarrel_/i.test(tail[2].part) &&
    tail.slice(0,2).every(e=>/^part_mag_ted_thrown_/i.test(e.part) && e.cookedValue>0 && e.cookedValue===tail[0].cookedValue)
    ? tail[0].cookedValue*reloadDisplayFactor : null;
  const heatReload=projectedReload??thrownTime;
  // Last-resort display estimate. Only one preferred charge may bind.
  const preferredCharge=chargeBehaviors.filter(a=>a.value.selectionpriority==='Legendary');
  const directCharges=preferredCharge.length ? preferredCharge :
    chargeBehaviors.filter(a=>a.value.selectionpriority==null);
  const srcCharge=directCharges.length===1 ? directCharges[0].value : null;
  const fixedCharge=srcCharge?.behavior.chargetime;
  const uniqueCharge=preferredCharge.length===1 || chargeBehaviors.every(a=>[undefined,null,'Low'].includes(a.value.selectionpriority));
  const chargeProjection=uniqueCharge && ['charge','borg_charge'].includes(srcCharge?.inv_aspect?.toLowerCase()) &&
    !fixedCharge?.attribute && (!fixedCharge?.datatablevalue || fixedCharge.datatablevalue.datatable?.toLowerCase()==="gbx_ue_data_table'none'") &&
    Number(fixedCharge?.constant)>0 && !srcCharge.behavior.maxchargestack &&
    !byAttr('weapon_charge_time').length && !byAttr('weapon_max_charge_stack').length && !pointsFor('charge_time').length ?
    applyPoints(Number(fixedCharge.constant),'fire_rate','Charge_Time',-1,mods,1,
      !(fixedCharge.datatablevalue?.rowname?.toLowerCase()==='bor_sm' && inventory?.chain?.some(e=>/^bor_sm$/i.test(e.key)))) : null;
  const chargeOps=byAttr('weapon_charge_time');
  const implicitBase=fixedCharge==null && !chargeOps.length;
  const adjustment=chargeOps[0];
  const relativeBase=chargeOps.length===1 && adjustment.part===chargeBehaviors[0]?.part &&
    adjustment.operation==null && adjustment.cookedValue<0 && adjustment.cookedValue>-1 &&
    Number(fixedCharge?.constant)>0 && !fixedCharge.attribute && !fixedCharge.datatablevalue;
  const inferredTime=single && behavior && chargeBehaviors.length===1 && srcCharge?.inv_aspect?.toLowerCase()==='charge' &&
    srcCharge.behavior.bchargebeforeeachuse!=='true' && !srcCharge.behavior.maxchargestack &&
    !byAttr('weapon_max_charge_stack').length && !pointsFor('charge_time').length &&
    (implicitBase || relativeBase) && rate>0 && shotsPerMagazine>=rate && shotCost===1 &&
    projectedReload>0 && dpsInputs["attribute'weapon_damage_per_shot'"]>0 ?
    applyPoints(implicitBase?1:Number(fixedCharge.constant)*(1+adjustment.cookedValue),'fire_rate','Charge_Time',-1,mods,1,true):null;
  const inferredCycle=inferredTime>0 && inferredTime<=(implicitBase ? .02 : .05)*(shotsPerMagazine/rate+projectedReload)?
    evaluateCycle({...dpsInputs,"attribute'weapon_compare_reload_time'":projectedReload,"attribute'weapon_compare_charge_time'":inferredTime}):null;
  const explicitCycle=single && behavior && rate>0 && shotsPerMagazine>=1 && shotCost>0 &&
    Number.isFinite(projectedReload) && projectedReload>=0 && chargeProjection>0 &&
    chargeProjection<=0.1*(shotsPerMagazine/rate+projectedReload) && dpsInputs["attribute'weapon_damage_per_shot'"]>0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_compare_reload_time'":projectedReload,"attribute'weapon_compare_charge_time'":chargeProjection}) : null;
  const heatCycle = shotsPerMagazine==null && heatPreview>0 && burstCount===1 && !showsCyclicRate &&
    rate>0 && (longCharge===0 || (thrownTime>0 && longCharge>0 && longCharge<=0.01000001)) && Number.isFinite(heatReload) && heatReload>0 &&
    dpsInputs["attribute'weapon_damage_per_shot'"]>0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_compare_shots_per_mag'":heatPreview,
      "attribute'weapon_compare_reload_time'":heatReload,"attribute'weapon_compare_charge_time'":longCharge}) : null;
  const clampedTiming = trialZero && compareCharge == null && longCharge === 0 && cycleReload < 0;
  // Display projection only. Foreign pellet additions may not apply to a continuous beam.
  const beamEstimate = !projectileOperand && behavior?.lightbeam &&
    behavior.structtype?.endsWith(".WeaponBehaviorDef_FireBeam'") && selection.candidates.length > 1 &&
    projectiles == null && damage > 0 && projectileEffects.every(e => e.operation === 'PreAdd' && Number.isFinite(effectValue(e)));
  const beamReload=longReload??thrownPreview;
  const heatChargeBase=chargeBehaviors[0]?.value.behavior.chargetime?.constant;
  const beamDelay=beamEstimate && single && shotsPerMagazine==null && heatPreview>0 && rate>0 &&
    /^attribute'bor_hw_barrel_/i.test(damageAttribute||'') && beamReload===0 && displayReloadSeconds===0 &&
    Number(heatChargeBase)>0 && !byAttr('weapon_charge_time').length &&
    chargeBehaviors[0].value.selectionpriority==null && chargeBehaviors.every(a=>a.value.selectionpriority==null) ?
    applyPoints(Number(heatChargeBase),'fire_rate','Charge_Time',-1,mods,1,true):null;
  const heatBeam=beamDelay>0 && beamDelay*100*rate<=heatPreview ?
    evaluateCycle({...dpsInputs,"attribute'weapon_damage_per_shot'":damage,"attribute'weapon_compare_shots_per_mag'":heatPreview,
      "attribute'weapon_compare_reload_time'":0,"attribute'weapon_compare_charge_time'":beamDelay}):null;
  const beamCycle = beamEstimate && !showsCyclicRate && rate > 0 && shotsPerMagazine >= 1 && burstCount === 1 &&
    Number.isFinite(beamReload) && beamReload >= 0 && Number.isFinite(longCharge) && longCharge >= 0 && longCharge <= 1 &&
    (compareCharge != null || shotsPerMagazine >= 4*rate) ?
    evaluateCycle({...dpsInputs,"attribute'weapon_damage_per_shot'":damage,
      "attribute'weapon_compare_reload_time'":beamReload,"attribute'weapon_compare_charge_time'":longCharge}) : null;
  const trialCycle = behavior && trialZero && (!showsCyclicRate || (clampedTiming && cyclicTrial && shotsPerMagazine>=burstCount && burstCount>=1)) && rate > 0 && shotsPerMagazine > 0 &&
    (Number.isFinite(compareCharge) || clampedTiming) && dpsInputs["attribute'weapon_damage_per_shot'"] > 0 ?
    evaluateCycle({...dpsInputs, "attribute'weapon_compare_reload_time'":0,"attribute'weapon_compare_charge_time'":compareCharge ?? 0}) : null;
  const dps = (!showsCyclicRate || Number.isFinite(ripperDpsCharge)) && rate > 0 && shotsPerMagazine > 0 &&
    (reloadRemoved || Number.isFinite(cycleReload) && cycleReload >= 0) ? evaluateCycle(dpsInputs) : null;
  // Diagnostic only. A stock reload might use the default step without the
  // manufacturer factor. Keep this separate from the supported DPS value.
  const stockChargeTrial = (() => {
    if (!chargeScaleUnverified && !stockDefaultStep) return null;
    const points = pointsFor('fire_rate', mods);
    const step = readStep('Charge_Time', 'default');
    if (![step, rarityScale, ...points, ...Object.values(dpsInputs).slice(0,4)].every(Number.isFinite)) return null;
    const defaultCharge = chargeOverhead * Math.max(0, 1 - points.reduce((a,b)=>a+b,0) * step * rarityScale);
    const trial = charge => evaluateCycle({...dpsInputs, "attribute'weapon_compare_charge_time'":charge});
    return {step, points, rarityScale, defaultCharge, defaultDps:trial(defaultCharge),
      manufacturerDps:trial(scaledCharge), unmodifiedDps:trial(chargeOverhead)};
  })();
  const chargeTrace = chargeAspect && {
    stockChargeTrial,
    count: activeCharges.length, repeatedCharge, replacesOrder: Boolean(replacesOrder),
    operand: chargeOperand, status: chargeCell?.status, missingChargeTable,
    showsCyclicRate, dpsInputs, scaledCharge, stockDefaultStep, chargeScaleUnverified,
    withoutCharge: compareCharge == null ? evaluateCycle({ ...dpsInputs,
      "attribute'weapon_compare_charge_time'": 0 }) : null,
  };
  const shotGaps = [];
  if (!Number.isFinite(damage)) {
    if (!supportedDamageMode) shotGaps.push(modes.length === 1 ? 'unsupported mode' : 'nonunique mode');
    else if (!damageAttribute) shotGaps.push('missing damage attribute');
    else if (!Number.isFinite(baseDamage)) shotGaps.push('base formula');
    else if (!Number.isFinite(directDamage)) shotGaps.push('damage modifiers');
    else shotGaps.push('damage points or scaling');
  }
  if (!orderTap && !singleOrderReplacement && !Number.isFinite(projectiles)) {
    shotGaps.push(!Number.isFinite(baseProjectiles) ? 'projectile base' :
      !projectileAdds.every(Number.isFinite) ? 'projectile addition' : 'projectile operation or scale');
  }
  const dpsMissingOperands = Object.entries(dpsInputs)
    .filter(([, value]) => !Number.isFinite(value)).map(([reference]) => reference);
  const zeroRate=selectedMode!=null && directRate>0 && cyclicRate===0 && single && !effectiveBurstDelay &&
    pointsFor('fire_rate').some(x=>x<0);
  const floorCycle=zeroRate && identity?.type!=='heavy_weapon_gadget' && compareCharge===0 &&
    shotsPerMagazine>=1 && Number.isFinite(cycleReload) && cycleReload>=0 && dpsInputs["attribute'weapon_damage_per_shot'"]>0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_compare_burst_fire_rate'":1}):null;
  const heavyDpsInputs = identity?.type === 'heavy_weapon_gadget' ? {
    // This candidate assumes the ordnance comparator chooses weapon damage.
    "attribute'ordnance_damage_compare'": dpsInputs["attribute'weapon_damage_per_shot'"],
    "attribute'weapon_max_loaded_ammo'": magazine,
    "attribute'weapon_compare_burst_fire_rate'": rate,
  } : null;
  const projectedCapacityCycle = displayTie && heavyDpsInputs && magazine==null && heavyCapacity>0 && rate>0 && !showsCyclicRate ?
    evaluateExpression(readFormula.expressionFor("attribute'weapon_dps_estimate_heavy'"),
      ref=>ref.toLowerCase()==="attribute'weapon_max_loaded_ammo'"?heavyCapacity:heavyDpsInputs[ref.toLowerCase()],tableValue):null;
  const heavyWeaponDamageDpsCandidate = heavyDpsInputs ? evaluateExpression(
    readFormula.expressionFor("attribute'weapon_dps_estimate_heavy'"),
    ref => heavyDpsInputs[ref.toLowerCase()], tableValue) : null;
  const floorHeavy=zeroRate && heavyDpsInputs && magazine>0 && dpsInputs["attribute'weapon_damage_per_shot'"]>0 ?
    evaluateExpression(readFormula.expressionFor("attribute'weapon_dps_estimate_heavy'"),
      ref=>ref.toLowerCase()==="attribute'weapon_compare_burst_fire_rate'"?1:heavyDpsInputs[ref.toLowerCase()],tableValue):null;
  const heavyDps = heavyDpsInputs && supportedDamageMode &&
    (behavior?.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'") || unchargedOrderProjectile) &&
    !byAttr('grenade_gadget_damage').length && !showsCyclicRate &&
    damage > 0 && projectiles > 0 && magazine > 0 && rate > 0 ? heavyWeaponDamageDpsCandidate : null;
  const elements = parts.flatMap(part => part.candidates.length === 1 ?
    [part.candidates[0].key.match(/^part_(corrosive|fire|radiation|shock|cryo)$/i)?.[1]].filter(Boolean) : []);
  function statusBase(field, activeEffects) {
    const inputs = activeEffects.filter(input => input.attribute?.toLowerCase() ===
      `attribute'weapon_damage_modifier_base_status_effect_${field}'`);
    const bases = inputs.filter(input => input.operation === 'OverrideBaseValue');
    const scales = inputs.filter(input => input.operation === 'ScaleMultiply');
    return bases.length === 1 && Number.isFinite(bases[0].cookedValue) &&
      bases.length + scales.length === inputs.length ?
      evaluateScaleProduct(effectValue(bases[0]), scales, field === 'chance' &&
        scales.some(input => input.tableCell === 'absent' && !input.explicit?.columnname) ?
        undefined : weaponScales) : null;
  }
  function statusPointFactor(row, points) {
    if (!points.length) return 1;
    const step = readStep(row, 'default');
    // Native comparisons support the manufacturer column on Maliwan shotguns and SMGs.
    const scale = (['weapon_sg', 'weapon_sm'].includes(identity?.type) && manufacturer?.toLowerCase() === 'maliwan') ||
      (row === 'Status_Chance' && identity?.type === 'weapon_sm' && manufacturer?.toLowerCase() === 'borg') ?
      readStep(row, manufacturer) : 1;
    return [step, scale, rarityScale, ...points].every(Number.isFinite) ?
      1 + sumPoints(points) * step * scale * rarityScale : null;
  }
  const primaryDamageTypes = new Set(aspects.filter(({ value }) =>
    value.structtype?.endsWith(".WeaponDamageTypeAspect'") && primary(value.usemodebitmask) &&
    value.damagetype).map(({ value }) => value.damagetype.toLowerCase()));
  // A composition can bind the primary element directly on its barrel.
  // Periodic ShotModifier augments do not define a primary damage type.
  if (!elements.length && primaryDamageTypes.size === 1) {
    const binding = aspects.find(({value}) => value.structtype?.endsWith(".WeaponDamageTypeAspect'") &&
      primary(value.usemodebitmask) && value.damagetype);
    const element = binding.value.damagetype.match(/^damagetype'(Shock|Fire|Radiation|Corrosive)'$/i)?.[1];
    if (element && modes.length === 1 && binding.part === modes[0].part) elements.push(element);
  }
  const beamElement = beam && behavior.damagetype?.match(/^damagetype'(Shock|Fire|Radiation|Corrosive)'$/i)?.[1];
  if (beamElement && !elements.length && !aspects.some(({value}) =>
      value.structtype?.endsWith(".WeaponDamageTypeAspect'") && primary(value.usemodebitmask))) {
    elements.push(beamElement);
  }
  let elemental = null;
  // Naming reads the status attribute even when Cryo replaces the DoT banner.
  const statusDamageScale = statusBase('damage', effects);
  const zoomEffects = byAttr('weapon_zoom_duration');
  const zoomScales = zoomEffects.map(effect => {
    if (!switcherSchema || effect.tableCell !== 'absent' ||
        effect.proposed?.columnname?.toLowerCase() !== 'zoomduration_scale') return effect;
    const cell = readFormula.lookupTable(effect.proposed);
    const schema = switcherSchema;
    if (cell.status !== 'absent' || cell.rowStruct?.toLowerCase() !==
        `asset'${schema.package}.${schema.struct}'`.toLowerCase()) return effect;
    const field = schema.fields.find(f => /^zoomduration_scale(?:_\d+_[a-f0-9]{32})?$/i.test(f.name));
    return Number.isFinite(field?.default) ? {...effect, cookedValue:field.default} : effect;
  });
  const zoomBase = zoomScales.length && zoomScales.every(e =>
    e.operation === 'ScaleMultiply' && Number.isFinite(e.cookedValue)) &&
    !mods.some(m => /ads|zoom/i.test(m.stattagname || '') && m.stattagname.toLowerCase() !== 'ads_proficiency') ?
    evaluateScaleProduct(1, zoomScales) : null;
  const zoomRatio = applyPoints(zoomBase, 'ads_proficiency', 'Zoom_Speed', -1);
  if (elements.length === 1 && elements[0].toLowerCase() !== 'cryo') {
    const element = elements[0];
    const interval = readFormula("attribute'Att_PlayerShared_DoTInterval'", level).candidate;
    const dpsCell = readFormula.tableCell({ datatable: "gbx_ue_data_table'Status_Application_Defaults'",
      rowname: element, columnname: 'dps' });
    const scalar = typeof dpsCell?.value === 'string' && dpsCell.value.trim() ? Number(dpsCell.value) : null;
    const damageScale = statusDamageScale;
    const chance = statusBase('chance', effects);
    const unknownStatusPoints = mods.some(mod => /elemental|status/i.test(mod.stattagname || '') &&
      mod.stattagname.toLowerCase() !== 'elemental_power');
    const damageFactor = unknownStatusPoints ? null : statusPointFactor('Status_Damage', elementalPoints);
    const chanceFactor = unknownStatusPoints ? null : statusPointFactor('Status_Chance', elementalPoints);
    const damagePerSecond = [damageFactor, damageScale, damage, scalar, interval].every(Number.isFinite) && interval > 0 ?
      damageScale * damage * scalar / interval * damageFactor : null;
    elemental = { element, damagePerSecond, chancePercent: Number.isFinite(chanceFactor) && Number.isFinite(chance) ?
      chance * chanceFactor * 100 : null,
      inputs: { damageScale, scalar, interval, chance, damageFactor } };
  }
  const cryoScales = byAttr('impact_contribution_scalar');
  const primaryCryo = primaryDamageTypes.size === 1 && primaryDamageTypes.has("damagetype'cryo'");
  const cryoBase = primaryCryo ? evaluateScaleProduct(1, cryoScales, weaponScales) : null;
  const cryoEfficiency = applyPoints(cryoBase, 'elemental_power', 'CryoImpact');
  // Round each contribution before multiplying, then round the percent in Float32.
  const cryoTileBase = primaryCryo && cryoEfficiency===cryoBase ?
    evaluateScaleProduct(1,cryoScales,{...weaponScales,float32:true}) : null;
  const cryoPercent = cryoTileBase>0 ? Math.fround(cryoTileBase*100) : null;
  const secondaryDamageTypes = new Set(aspects.filter(({ value }) =>
    value.structtype?.endsWith(".WeaponDamageTypeAspect'") &&
    value.selectionpriority === 'High' && Number(value.usemodebitmask) === 2 &&
    value.damagetype).map(({ value }) => value.damagetype.toLowerCase()));
  if (!secondaryDamageTypes.size) {
    const medium = aspects.filter(({value}) =>
      value.structtype?.endsWith(".WeaponDamageTypeAspect'") && value.damagetype &&
      value.selectionpriority === 'Medium' && Number(value.usemodebitmask) === 2);
    if (medium.length === 1 && aspects.some(({part,value}) =>
      part === medium[0].part && Number(value.usemodebitmask) === 2 &&
      value.usemodetag?.toLowerCase() === 'underbarrel_taser' && value.behavior?.damage)) {
      secondaryDamageTypes.add(medium[0].value.damagetype.toLowerCase());
    }
  }
  // A single high-priority alternate projectile can carry its own
  // damage type without a separate WeaponDamageTypeAspect.
  const alternateProjectiles = aspects.filter(({value}) =>
    Number(value.usemodebitmask) === 2 && value.selectionpriority === 'High' &&
    value.behavior?.damage && value.behavior.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'"));
  const alternateBinding = alternateProjectiles.length === 1 ? alternateProjectiles[0].value : null;
  if (!secondaryDamageTypes.size && /^underbarrel_railgun$/i.test(alternateBinding?.usemodetag) &&
      /^damagetype'(Shock|Fire|Radiation|Corrosive)'$/i.test(alternateBinding.behavior.damagetype)) {
    secondaryDamageTypes.add(alternateBinding.behavior.damagetype.toLowerCase());
  }
  const competingSecondaryType = aspects.some(({ value }) =>
    value.structtype?.endsWith(".WeaponDamageTypeAspect'") && value.damagetype &&
    (value.usemodebitmask === undefined || (Number(value.usemodebitmask) & 2)) &&
    !['Default', 'Low', 'Medium', 'High'].includes(value.selectionpriority ?? 'Default'));
  const secondaryCryo = !competingSecondaryType && secondaryDamageTypes.size === 1 &&
    secondaryDamageTypes.has("damagetype'cryo'");
  const secondaryDamageType = !competingSecondaryType && secondaryDamageTypes.size === 1 ?
    secondaryDamageTypes.values().next().value : null;
  const secondary = mask => mask === undefined || (Number(mask) & 2) !== 0;
  const secondaryEffects = modifierInputs.filter(effect => secondary(effect.useModeMask));
  const secondaryHasStatusPoints = aspects.some(({ value }) => secondary(value.usemodebitmask) &&
    value.statmodifiers?.some(mod => /elemental|status/i.test(mod.stattagname || '')));
  const secondaryChance = secondaryDamageType && !secondaryCryo ?
    statusBase('chance', secondaryEffects) : null;
  // Separate elemental fire modes can bind the same damage attribute. Compare
  // only that operand here. Cadence, element and modifiers remain mode-specific.
  const damageModes = aspects.filter(({ value }) => value.behavior?.damage);
  const sharedDamageBinding = !!behavior?.damage?.attribute && damageModes.length === 2 &&
    damageModes.every(({ part, value }) => part === modes[0].part &&
      value.usemodetag && value.usemodetag === modes[0].value.usemodetag &&
      value.behavior.structtype === behavior.structtype &&
      Object.keys(value.behavior.damage).length === 1 &&
      value.behavior.damage.attribute === behavior.damage.attribute) &&
    damageModes.some(({value}) => secondary(value.usemodebitmask) && !primary(value.usemodebitmask));
  const sharedDamageBehavior = !!behavior?.damage && (sharedDamageBinding || damageModes.every(({ value }) =>
    primary(value.usemodebitmask) === secondary(value.usemodebitmask)));
  const sharedDamagePoints = aspects.every(({ value }) =>
    primary(value.usemodebitmask) === secondary(value.usemodebitmask) ||
    !value.statmodifiers?.some(mod => mod.stattagname?.toLowerCase() === 'damage'));
  const secondaryShotEffects = secondaryEffects.filter(effect => effect.attribute?.toLowerCase() === "attribute'weapon_damage'");
  const sharesBarrelDamage = sharedDamageBehavior && sharedDamagePoints &&
    damageEffects.every(effect => secondary(effect.useModeMask)) &&
    secondaryShotEffects.length === damageEffects.length;
  const sharedStatusModifiers = aspects.every(({ value }) =>
    primary(value.usemodebitmask) === secondary(value.usemodebitmask) ||
    !value.statmodifiers?.some(mod => /elemental|status/i.test(mod.stattagname || ''))) &&
    mods.every(mod => !/elemental|status/i.test(mod.stattagname || '') || mod.stattagname.toLowerCase() === 'elemental_power');
  const sharedStatusPoints = sharedDamageBehavior && sharedStatusModifiers;
  const secondaryChanceEstimate = !sharedDamageBehavior && sharedStatusModifiers && secondaryHasStatusPoints &&
    Number.isFinite(secondaryChance) ? statusPointFactor('Status_Chance',elementalPoints) : null;
  const secondaryChanceFactor = !secondaryHasStatusPoints ? 1 : sharedStatusPoints ?
    statusPointFactor('Status_Chance', elementalPoints) : null;
  const secondaryChancePercent = secondaryChance === 0 ? 0 :
    [secondaryChance, secondaryChanceFactor].every(Number.isFinite) ? secondaryChance * secondaryChanceFactor * 100 : null;
  const secondaryElement = secondaryDamageType?.match(/^damagetype'(fire|shock|corrosive|radiation)'$/)?.[1];
  const secondaryScalar = secondaryElement ? Number(readFormula.tableCell({
    datatable: "gbx_ue_data_table'Status_Application_Defaults'", rowname: secondaryElement, columnname: 'dps',
  })?.value) : NaN;
  const secondaryInterval = secondaryElement ? readFormula("attribute'Att_PlayerShared_DoTInterval'", level).candidate : null;
  const secondaryDamageScale = secondaryElement ? statusBase('damage', secondaryEffects) : null;
  const secondaryDamageFactor = sharedStatusPoints ? statusPointFactor('Status_Damage', elementalPoints) : null;
  const secondaryBaseDamage = sharedDamageBehavior && sharedDamagePoints && secondaryElement ?
    evaluateScaleProduct(baseDamage, secondaryShotEffects, weaponScales) : null;
  const secondaryShotDamage = sharesBarrelDamage ? damage :
    Number.isFinite(secondaryBaseDamage) && (!damagePoints.length ||
      [pointStep, ...damagePoints, scopedPoints].every(Number.isFinite)) ?
      damagePoints.length ? applyDamagePoints(secondaryBaseDamage) : secondaryBaseDamage : null;
  const secondaryDamagePerSecond = secondaryScalar > 0 && secondaryInterval > 0 &&
    [secondaryShotDamage, secondaryDamageScale, secondaryDamageFactor].every(Number.isFinite) ?
    secondaryShotDamage * secondaryDamageScale * secondaryScalar / secondaryInterval * secondaryDamageFactor : null;
  const secondaryCryoScales = modifierInputs.filter(effect =>
    effect.attribute?.toLowerCase() === "attribute'impact_contribution_scalar'" &&
    (effect.useModeMask === undefined || (effect.useModeMask & 2) !== 0));
  const secondaryCryoBase = secondaryCryo && !secondaryCryoScales.some(scale =>
    scale.cookedValue !== null && scale.cookedValue !== 1 &&
    scale.reasons.includes('Template row precedence requires runtime verification')) ?
    evaluateScaleProduct(1, secondaryCryoScales, weaponScales) : null;
  const cryoTrial = secondaryCryo && secondaryCryoBase===null && secondaryCryoScales.every(s=>(s.useModeMask??3)===3)
    ? evaluateScaleProduct(1,secondaryCryoScales,weaponScales) : null;
  const secondaryCryoTrial = cryoTrial>0 ? applyPoints(cryoTrial,'elemental_power','CryoImpact',1,modifiersForMode(secondary)) : null;
  const secondaryCryoEfficiency = Number.isFinite(secondaryCryoBase) ?
    applyPoints(secondaryCryoBase, 'elemental_power', 'CryoImpact', 1, modifiersForMode(secondary)) : null;
  const stockCycle = stockReload && !chargeSources.length && !usesHeatMagazine && !selectedMode &&
    !showsCyclicRate && shotsPerMagazine > burstCount && burstCount >= 1 && shotCost > 0 && magazine > 0;
  let independentRate=null;
  const beamRoots=aspects.filter(({value:v})=>primary(v.usemodebitmask)&&v.selectionpriority==='High'&&v.usemodetag==='barrel');
  const beamRoot=beamRoots.length===1 && beamRoots[0].value.behavior;
  if(identity.type==='weapon_ai_custombase' && beamRoot?.damage?.attribute==="attribute'meathead_flamethrower_damage_formula'" &&
    !beamRoot.firerate && beamRoot.structtype?.endsWith("WeaponBehaviorDef_FireBeam'")){
    const estimate=applyPoints(evaluateScaledDeltas(2.5,rateEffects,rateScales),'fire_rate','Fire_Rate');
    if(estimate>0) independentRate={estimate,flame:true};
  }
  const address=firstRate?.input?.datatablevalue;
  if(rate==null && modes.length===1 && firstRate.burstCount===1 && firstRate.burstDelay===0 &&
     firstRate.tableRate==null && address?.datatable==="gbx_ue_data_table'Table_TedioreArmy_Weapon_Balance'" &&
     address.rowname==='Shotgun' && address.columnname?.startsWith('FireRate_Value_') &&
     firstRate.input.postscale==null && !firstRate.input.attribute) {
    const estimate=applyPoints(evaluateScaledDeltas(2,rateEffects,rateScales),'fire_rate','Fire_Rate');
    if(estimate>0)independentRate={estimate,army:true};
  }
  if(rate==null && modes.length===1 && burstCount===1 && !effectiveBurstDelay) {
    const pts=pointsFor('fire_rate'), op=firstRate.input;
    if(!manufacturer && directRate>0 && !rateEffects.length && pts.length && pts.every(x=>x===1)) {
      const delta=readStep('Fire_Rate','default');
      if(delta>0) independentRate={ai:true,missingScale:rarityScale==null,estimate:directRate*(1+pts.length*delta*(rarityScale??1))};
    }
    if(op.attribute==="attribute'turret_gadget_fire_rate'" && op.datatablevalue?.datatable==="gbx_ue_data_table'Gadget_AT_Weapon'" &&
       firstRate.tableRate>0 && Number(op.postscale)>0 && pts.every(Number.isFinite) && pts.reduce((a,b)=>a+b,0)===0 &&
       rateEffects.every(e=>e.operation==='ScaleMultiply' && (e.tableCell==='absent'||e.cookedValue===1)))
      independentRate={estimate:firstRate.tableRate*Number(op.postscale)};
    if (op.attribute==="attribute'turret_gadget_fire_rate'" && op.datatablevalue?.datatable==="gbx_ue_data_table'Gadget_AT_Weapon'" &&
        op.datatablevalue.rowname==='Beam' && op.postscale==null && firstRate.tableRate>0 &&
        pts.length && pts.every(Number.isFinite) && behavior?.lightbeam && !projectileEffects.length &&
        rateEffects.every(e=>e.operation==='ScaleMultiply' && (e.tableCell==='absent'||e.cookedValue===1)))
      independentRate={estimate:applyPoints(firstRate.tableRate,'fire_rate','Fire_Rate'),beamPoints:true};
  }
  const turretOp=firstRate?.input;
  if(rate==null && single && modes.length===1 && !effectiveBurstDelay && !independentRate &&
     turretOp?.attribute==="attribute'turret_gadget_fire_rate'" && turretOp.datatablevalue?.datatable==="gbx_ue_data_table'Gadget_AT_Weapon'" &&
     turretOp.datatablevalue.rowname==='RocketLauncher' && turretOp.postscale==null && firstRate.tableRate>0 && rateEffects.length){
    const scaled=applyPoints(evaluateScaledDeltas(firstRate.tableRate,rateEffects,rateScales),'fire_rate','Fire_Rate');
    if(scaled>0)independentRate={estimate:scaled,rocket:true};
  }
  const rocketBase=chargeBehaviors[0]?.value.behavior.chargetime?.constant;
  const rocketDelay=independentRate?.rocket && Number(rocketBase)>0 && !byAttr('weapon_charge_time').length &&
    chargeBehaviors.slice(1).every(m=>m.value.inv_aspect?.toLowerCase()==='borg_charge' &&
      m.value.selectionpriority==null && !m.value.behavior.chargetime?.constant &&
      m.value.behavior.chargetime?.datatablevalue?.datatable==="gbx_ue_data_table'Table_WeaponBorgCharge_Init'" &&
      tableValue(m.value.behavior.chargetime.datatablevalue)==null) ?
    applyPoints(Number(rocketBase),'fire_rate','Charge_Time',-1,mods,1,true):null;
  const loopDps=loopPreview>0 && displayReloadSeconds===0 && shotCost===1 && shotsPerMagazine>0 &&
    rate>0 && burstCount===1 && chargeBehaviors.length>1 && scaledCharge==null && damage>0 && projectiles>0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_compare_reload_time'":loopPreview,"attribute'weapon_compare_charge_time'":0}):null;
  const armyCycle=independentRate?.army && independentRate.estimate>0 && shotCost===0 && magazine>0 &&
    damage>0 && projectiles>0 && longReload>0 && Number.isFinite(scaledCharge) && scaledCharge>=0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_damage_per_shot'":damage*projectiles,
      "attribute'weapon_compare_shots_per_mag'":magazine,"attribute'weapon_compare_burst_fire_rate'":independentRate.estimate,
      "attribute'weapon_compare_reload_time'":longReload,"attribute'weapon_compare_charge_time'":scaledCharge}):null;
  const rocketCycle=rocketDelay>0 && shotsPerMagazine>=20*rocketDelay*independentRate.estimate && longReload>0 &&
    shotCost===1 && projectiles===1 && damage>0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_damage_per_shot'":damage,"attribute'weapon_compare_shots_per_mag'":shotsPerMagazine,
      "attribute'weapon_compare_burst_fire_rate'":independentRate.estimate,"attribute'weapon_compare_reload_time'":longReload,
      "attribute'weapon_compare_charge_time'":rocketDelay}):null;
  // Display only. Keep partial projectile and charge evidence out of resolved DPS.
  const defaultPellet=projectiles==null && !projectileEffects.length && !projectileOperand?.attribute &&
    projectileOperand?.constant==null && !projectileRef?.rowname && /^gbx_ue_data_table'Unique_[A-Z]{2}_Barrel_Init'$/i.test(projectileRef?.datatable) &&
    /^ProjectilesPerShot_Value_/i.test(projectileRef?.columnname) &&
    barrelSchema?.fields.some(f=>f.name.toLowerCase()===projectileRef.columnname.toLowerCase() && Number(f.default)===1) &&
    behavior?.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'") && /^light_projectile'Weapon_/i.test(behavior.lightprojectile);
  const defaultCycle=defaultPellet && single && damage>0 && rate>0 && shotsPerMagazine>=1 &&
    shotCost>0 && longCharge===0 && Number.isFinite(projectedReload) && projectedReload>=0 ?
    evaluateCycle({...dpsInputs,"attribute'weapon_damage_per_shot'":damage,
      "attribute'weapon_compare_reload_time'":projectedReload,"attribute'weapon_compare_charge_time'":0}):null;
  const turretBeam=beamEstimate && !independentRate?.ai && independentRate?.estimate>0 &&
    !projectileEffects.length && Number.isFinite(compareCharge) && compareCharge>=0;
  const orderProjection=orderSingleDisplay && projectiles==null && rate>0 &&
    (kinds.length===1 && kinds[0]==='order_charge' && shotCost===1 ||
     kinds.length && kinds.every(k=>k==='borg_charge') && longCharge===0);
  const turretReload=turretBeam && independentRate.beamPoints && longReload<0 && displayReloadSeconds===0 ? 0 : longReload;
  // Imported drones may consume no ammunition. Project the card cycle only
  // when all player barrels independently agree on the one-round default.
  const droneCycle=displayTie && single && shotCost===0 && !shotEffects.length && projectiles===1 &&
    damage>0 && rate>0 && magazine>0 && longReload>0 && longCharge===0 &&
    /^attribute'orderdrone_damage_formula'$/i.test(damageAttribute||'') &&
    selection.candidates.length>1 && selection.candidates.slice(1).every(m=>/^part_barrel_/i.test(m.part) &&
      Number(m.value.behavior.shotammocost??1)===1) ?
    evaluateCycle({...dpsInputs,"attribute'weapon_damage_per_shot'":damage,
      "attribute'weapon_compare_shots_per_mag'":magazine,"attribute'weapon_compare_burst_fire_rate'":rate,
      "attribute'weapon_compare_reload_time'":longReload,"attribute'weapon_compare_charge_time'":0}):null;
  const projectedSingleCycle=(turretBeam || orderProjection) && single && damage>0 && shotsPerMagazine>=1 &&
    shotCost>0 && Number.isFinite(turretReload) && turretReload>=0 && !negligibleReload ?
    evaluateCycle({...dpsInputs,"attribute'weapon_damage_per_shot'":damage,
     "attribute'weapon_compare_burst_fire_rate'":turretBeam?independentRate.estimate:rate,
     "attribute'weapon_compare_reload_time'":turretReload,"attribute'weapon_compare_charge_time'":turretBeam?compareCharge:0}):null;
  const orderedRate = rateSource ? damageVariants[0]?.fireRate : null;
  if(rate==null && orderedRate!=null && orderedRate*10%1===0.5)
    displayBaseRate=orderedDisplayRate;
  const heavyLeader = !selectedMode && !behavior && identity?.type === 'heavy_weapon_gadget' &&
    tied.length > 1 ? tied[0] : null;
  const heavyBehavior = heavyLeader?.value.behavior;
  const heavyOrder = heavyBehavior?.structtype?.endsWith(".WeaponBehaviorDef_OrderFireProjectile'");
  const projectHeavy = () => resolvePrimaryCandidate(
    {inventory,aspects,modifierInputs,statScale,rarity,manufacturer,level,parts,identity,inventoryStats},
    readFormula, {traceTiming, selectedMode:heavyLeader,displayTie:true});
  const heavyPreview = heavyBehavior?.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'") ||
    (heavyOrder && /^light_projectile'weapon_/i.test(heavyBehavior.lightprojectile) &&
     Number(heavyBehavior.automaticburstcount) === 1 &&
     !heavyBehavior.loadedshotsadditionalprojectiles) ? projectHeavy() : null;
  // Elemental DPS only needs the selected hit and its status modifiers.
  const heavyElemental = !heavyPreview && heavyOrder && heavyLeader.value.usemodetag === 'barrel' &&
    heavyBehavior.damage?.attribute && elemental && elemental.damagePerSecond === null ?
    projectHeavy().elemental : null;
  return {
    ...(traceTiming ? { timingTrace: { dpsInputs, estimatedReload, cycleCharge } } : {}),
    neutralReload, neutralCycle, loopDps, loopPreview, armyCycle, heavyCapacity, magazineSeconds, heavyAccuracy, sharedCapacity, defaultPellet, defaultCycle, zeroRate, floorCycle, floorHeavy, projectedSingleCycle, turretBeam, independentRate, thrownPreview, splitPreview, fireRatePerSecond: rate ?? orderedRate, reloadSeconds: reload, displayReloadSeconds, damage, magazine, projectiles, dps, heavyDps, damageRadius, radiusPreview, resetRadius, cooldown,
    primaryCryo, cryoEfficiency, cryoPercent, secondaryCryo, secondaryCryoEfficiency, secondaryCryoTrial, statusDamageScale, zoomRatio,
    primaryDamageType: primaryDamageTypes.size === 1 ? primaryDamageTypes.values().next().value : null,
    secondaryDamageType, secondaryChancePercent, secondaryDamagePerSecond,
    secondaryChancePreview: Number.isFinite(secondaryChanceEstimate) ? secondaryChance*secondaryChanceEstimate*100 : null,
    secondaryStatusInputs: secondaryDamageType && !secondaryCryo ? {
      damageScale: statusBase('damage', secondaryEffects),
      scalar: Number.isFinite(secondaryScalar) ? secondaryScalar : null,
      interval: secondaryInterval,
      chanceBeforeStatPoints: secondaryChance,
      hasStatusPoints: secondaryHasStatusPoints,
      alternateStatusFactor: sharedStatusModifiers && secondaryHasStatusPoints ? statusPointFactor('Status_Damage',elementalPoints) : null,
      projectedFactor: sharedDamagePoints && sharedStatusModifiers &&
        damageEffects.every(effect=>secondary(effect.useModeMask)) && secondaryShotEffects.length===damageEffects.length &&
        damageModes.every(({value})=>primary(value.usemodebitmask)===secondary(value.usemodebitmask)) ?
        statusPointFactor('Status_Damage',elementalPoints) : null,
      sharesBarrelDamage,
      competingPrimaryBehaviors: modes.length,
    } : null,
    heavySpread: selectedMode?.value.usemodetag==='barrel_02' || /^part_body/i.test(selectedMode?.part || ''),
    heavyPreview, ...(heavyElemental ? {heavyElemental} : {}),
    heatBeam, rocketCycle, droneCycle, inferredCycle, beamEstimate, beamCycle, heatCycle, explicitCycle, negligibleReload, clampedTiming, longCycle, displayTail:finalRipper && longReload==null && !sharedRipper && !(/^attribute'vla_hw_barrel_\d+_/i.test(damageAttribute || '') && scopedPoints>0 && sumPoints(damagePoints)>scopedPoints && shotsPerMagazine>=40*rate), finalRipper, estimatedOrderTap, projectedTap, commonTime, orderedTiming, splitTiming, timingEstimate, trialDps: behavior && !showsCyclicRate && (shotsPerMagazine >= burstCount || (shotsPerMagazine === 1 && burstCount === 2 && shotCost === 2 && compareCharge === 0 && (magazine === 2 || pairedIndex(magazineBases) !== undefined))) && burstCount >= 1 && dps > 0 ? dps : trialCycle,
    trialMode: !behavior && (scopedLead || orderLead || trialLeader || mixedLead || (numberedLeader && singleLeader)) && identity?.type !== 'heavy_weapon_gadget' ?
      resolvePrimaryCandidate({inventory, aspects, modifierInputs, statScale, rarity, manufacturer, level, parts, identity},
        readFormula, {traceTiming, selectedMode: scopedLead ? tiedHead : mixedLead && !orderLead && !trialLeader && !(numberedLeader && singleLeader) ? tied[0] : first, displayTie: true}) :
      !behavior && cadenceSource && !ambiguousSpread && identity?.type !== 'heavy_weapon_gadget' &&
      (!accuracyBehavior || projectileEffects.length || aspects.some(({value}) => value.comparisiontag?.toLowerCase() === 'borgmagattrmode01')) &&
      tied.every(m => m.value.usemodetag === 'barrel') ?
      resolvePrimaryCandidate({inventory, aspects, modifierInputs, statScale, rarity, manufacturer, level, parts, identity},
        readFormula, {traceTiming, selectedMode: cadenceSource, displayTie: true}) :
      !behavior && homogeneous && (tied.length !== 2 || singleLeader || localRate) && identity?.type !== 'heavy_weapon_gadget' ?
      resolvePrimaryCandidate({inventory, aspects, modifierInputs, statScale, rarity, manufacturer, level, parts, identity},
        readFormula, {traceTiming, selectedMode: first, displayTie:true}) : null,
    crossDamage: !behavior && !accuracyBehavior && cadenceSource && !ambiguousSpread &&
      identity?.type !== 'heavy_weapon_gadget' && tied.length === 2 &&
      tied.every(m => m.value.usemodetag === 'barrel') && !projectileEffects.length &&
      !aspects.some(({value}) => value.comparisiontag?.toLowerCase() === 'borgmagattrmode01') ?
      resolvePrimaryCandidate({inventory, aspects, modifierInputs, statScale, rarity, manufacturer, level, parts, identity},
        readFormula, {traceTiming, selectedMode: cadenceSource, displayTie: true}) : null,
    orderedDisplay: !behavior && accuracyBehavior && !projectileEffects.length &&
      !aspects.some(({value}) => value.comparisiontag?.toLowerCase() === 'borgmagattrmode01') ?
      resolvePrimaryCandidate({inventory, aspects, modifierInputs, statScale, rarity, manufacturer, level, parts, identity},
        readFormula, {traceTiming, selectedMode: cadenceSource, displayTie: true}) : null,
    accuracyPercentCandidate, accuracy, accuracyGap, projectedRatio, elemental, criticalDamage, shotCost, heatPreview, shotsToOverheat, heatTile, heatMagRatio,
    usesHeatMagazine: magazine === null && usesHeatMagazine,
    // A lone firing behavior inherits a cost of one. An authored scale can
    // make that cost visible without a literal cost or a base override.
    displayShotCost, explicitShotCost: displayShotCost!==null || shotOverrides.length === 1 || behaviorCosts.size === 1 ||
      (tied.length === 1 && modes.length === 1 && modes[0] === tied[0] &&
       behaviorCosts.size === 0 && Number.isInteger(shotCost) && shotCost > 1 && shotCost <= 2147483647 &&
       shotEffects.length > 0 && shotEffects.every(e => e.operation === 'ScaleMultiply' && Number.isFinite(e.cookedValue))),
    supportedDpsCycle: !(magazineBase?.excludeFromNaming && (projectileEffects.some(e => /^part_secondary_/i.test(e.part || '')) || (dps >= 100000 && dps < 1000000 && dps % 1000 >= 500) ||
      byAttr('weapon_reload_time').some(e => /^part_mag_ted_thrown_/i.test(e.part || '')))) && (orderTap || (missingChargeTable && Number.isFinite(compareCharge) && shotCost === 1) || (ripperDpsCharge > 0 && supportedDamageMode) ||
      (beam && supportedDamageMode && burstCount === 1 && projectiles === 1 &&
        Number.isFinite(shotsPerMagazine) && Number.isFinite(compareCharge)) ||
      behavior?.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'") &&
      !behavior.ammopershot && !behavior.chargetime && !byAttr('weapon_ammo_per_shot').length &&
      ((stockCycle && magazineBase?.excludeFromNaming && shotCost === 2 && magazineEffects.every(e => e.operation === 'ScaleMultiply')) || jakobsShotgun || usesHeatMagazine || (scopedMagazineReload && shotCost === 1 && burstCount > 1) || magazineEffects.length === 1 || shotCost === 1 && Number.isFinite(magazine) &&
        magazineEffects.every(effect => ['OverrideBaseValue', 'PreAdd', 'PostAdd', 'ScaleMultiply'].includes(effect.operation))) &&
      Number.isFinite(shotsPerMagazine) && (burstCount === 1 || shotsPerMagazine % burstCount === 0 ||
        (stockCycle && ((shotCost === 1 && Number.isInteger(shotsPerMagazine)) || (shotCost === 2 && magazineBase?.excludeFromNaming))) ||
        (usesHeatMagazine && shotsToOverheat > 0 && shotsPerMagazine === shotsToOverheat && burstCount > 1))),
    inputs: { [rawMagazine]: scaledMagazine, scopedMagazineReload: scopedMagazineReload ? matchingReload[0].part : null, reloadScales,
      heat: usesHeatMagazine ? { heatBase, heatModifiers, heatPointFactor, heatImpulse, heatMagRatio } : null,
      primaryMode: modes.length === 1 ? {
      part: modes[0].part, tag: modes[0].value.usemodetag, behavior: behavior.structtype,
    } : null, competingPrimaryModes: modes.length, damageCandidate,
      magazineEffects, magazineBase: magazineBase ?? null, magazinePoints: pointsFor('magazine_size'), projectileEffects,
      primaryModeCandidates: new Set(selection.candidates.map(candidate => JSON.stringify(candidate.value.behavior))).size,
      primarySelectionStatus: selection.status, cadenceSource: rate == null && orderedRate != null ? rateSource.part : null, primaryTiedSources: tied.map(m => m.part),
      primaryDamageTypeCandidates: [...primaryDamageTypes],
      ...(damageVariants ? { damageVariants } : {}),
      primaryOperandVariants: modes.length > 1 ? compareBehaviorInputs(modes,
        ['damage', 'projectilespershot', 'firerate', 'burstfiredelay', 'automaticburstcount', 'structtype']) : null,
      shotsPerMagazine, orderTap, implicitOrderCycle, chargeOverhead, chargeTrace, ripperDpsCharge, dpsMissingOperands, shotGaps, orderSingleDisplay,
      shotContext: { damageAttribute, behavior: behavior?.structtype, modes: modes.map(m => m.value.usemodetag) },
      neutralAiScale, heavyDpsInputs, projectedCapacityCycle, heavyWeaponDamageDpsCandidate,
      baseRate, displayBaseRate, rateCandidates, rateEffects, directRate, cyclicRate, burstCount, burstDelay, showsCyclicRate,
      effectiveBurstDelay, rateGap: orderedRate != null ? null : rateGap,
      baseReload, stockReload, reloadRemoved, reloadPoints, displayOverride, reloadDisplays, reloadConsensus, magazineDisplay,
      cycleReload, selectedReload, compareCharge, ...(shortProbe && orderedReload>0 ? {orderedReload}:{}), ...(splitProbe && rawSplit>0 && rawSplit<0.05 ? {rawSplit}:{}),
      // With only overrides, every positive candidate base cancels from
      // effective / baseline. Do not use rounded display seconds for naming.
      invariantReloadRatio: !reloadRemoved && reloadBases.size > 1 &&
        reloadEffects.length === reloadOverrides.length &&
        [...reloadBases].every(value => Number.isFinite(value) && value > 0) ?
        (reloadPoints.length ? reloadDisplayFactor : 1) : null,
      step, manufacturerScale, statScale, rarityScale, cooldownEffects, cooldownScales,
      damageFormula, damageEffects, damagePoints, damageStep, damageManuScale, primaryDamagePointScale,
      statStepDefaults: statStepDefaults.filter(({ rowname }) => ({
        Damage: damagePoints.length && Number.isFinite(damage),
        Reload_Time: reloadPoints.length && Number.isFinite(reload),
        Fire_Rate: Number.isFinite(rate),
        Burst_Fire_Delay: Number.isFinite(rate),
        Max_Loaded_Ammo: Number.isFinite(magazine),
        Damage_Radius: Number.isFinite(damageRadius),
      })[rowname]),
      accuracyInputs, adjustedSpread, adjustedImpulse, accuracyPoints: pointsFor('accuracy'), swayWeight,
      swayNormalization, swayValue, swayMax, swayDefault, swayExpression, accuracyExpression,
      accuracyBeforeStatPoints, accuracyWithStatPoints: accuracyWithPoints(true),
      accuracyWithStatPointsWithoutSway: accuracyRatio } };
}

function weaponProperties(candidate, model) {
  if (!candidate) return [];
  const heavyOrdnance = model.identity?.type === 'heavy_weapon_gadget';
  const comps = model.composition?.candidates ?? [];
  const lateComposition = comps.length === 1 &&
    !model.parts[0]?.candidates.some(p => p.key.toLowerCase() === comps[0].key.toLowerCase());
  const late = candidate.orderedDisplay && lateComposition;
  const cross = candidate.crossDamage && comps.length === 1 &&
    model.parts[0]?.candidates.some(p => p.key.toLowerCase() === comps[0].key.toLowerCase());
  const displayDamage = candidate.orderedDisplay ?? (cross ? candidate.crossDamage : candidate);
  const displayedHit = (displayDamage.projectiles > 0 || candidate.inputs.orderSingleDisplay) &&
      !(candidate.inputs.projectileEffects.length && candidate.inputs.primaryModeCandidates > 1) ? displayDamage.damage : null;
  const projected = candidate.orderedDisplay?.supportedDpsCycle ? candidate.orderedDisplay.dps : null;
  // Withhold six-digit labels where rounding and truncation disagree.
  const cycleDps = Number.isFinite(projected) && (projected < 100000 || projected >= 1000000 || projected % 1000 < 500)
    ? projected : candidate.supportedDpsCycle ? candidate.dps : null;
  const aiWeapon = model.inventory.chain.some(entry => entry.key?.toLowerCase() === 'weapon_ai_custombase');
  const complete = !model.inventory.unresolved && !model.composition.unresolved &&
    model.parts.every(part => part.candidates.length === 1) &&
    model.aspects.every(aspect => !aspect.unresolved.length);
  // Native DAD_AR cards with no primary mode show placeholders, even with an underbarrel.
  const noPrimary = complete && !lateComposition && model.inventory.chain.some(x=>x.key==='DAD_AR') &&
    model.parts.some(p=>p.candidates[0].key==='part_body') &&
    !model.aspects.some(({value:v})=> (v.usemodetag && !/^underbarrel_/i.test(v.usemodetag)) ||
      (v.behavior?.firerate && !/^underbarrel_/i.test(v.usemodetag)));
  const integer = value => {
    const n = Math.round(value);
    return (Number.isInteger(n) && !Number.isSafeInteger(n) ? BigInt(n) : n).toLocaleString('en-US');
  };
  const preview = {};
  const floorTrial=heavyOrdnance?candidate.heavyPreview:candidate.orderedDisplay??candidate.trialMode;
  if(complete && !lateComposition && floorTrial?.zeroRate){
    const assumption='Modifiers reduce the selected fire rate to zero. The DPS estimate assumes a one-shot-per-second comparison rate.';
    preview['Fire rate']={estimate:0,preview:'≈0.0/s',assumption};
    const n=heavyOrdnance?floorTrial.floorHeavy:floorTrial.floorCycle;
    if(n>0 && Number.isFinite(n) && floorTrial.damage>0 && Number.isInteger(floorTrial.projectiles) && floorTrial.projectiles>0)
      preview.DPS={estimate:n,preview:'≈'+integer(n),assumption};
  }
  if (complete && !lateComposition && Number.isFinite(candidate.sharedCapacity))
    preview.Magazine={estimate:candidate.sharedCapacity,preview:'≈'+integer(candidate.sharedCapacity),assumption:'Includes the second barrel capacity points for a shared dual mode with competing magazines. The displayed capacity is estimated separately from DPS.'};
  if(complete && !lateComposition && Number.isFinite(candidate.heavyCapacity))
    preview.Magazine={estimate:candidate.heavyCapacity,preview:'≈'+integer(candidate.heavyCapacity),assumption:'Assumes the standard 30-round starting capacity before scaling and final additions. Heavy capacity is estimated.'};
  const tiedRate=candidate.trialMode?.independentRate;
  const independent=candidate.independentRate??(tiedRate?.beamPoints||tiedRate?.army?tiedRate:null);
  if(independent && !lateComposition && !model.inventory.unresolved && model.parts.every(p=>p.candidates.length===1) &&
     model.aspects.every(a=>!a.unresolved.length) && (complete || (independent.ai && model.composition.unresolved==='No encoded composition')) &&
     (!independent.ai || (aiWeapon && (!independent.missingScale || model.composition.unresolved==='No encoded composition'))) && Number.isFinite(independent.estimate) && independent.estimate>0)
    preview['Fire rate']={estimate:independent.estimate,preview:'≈'+independent.estimate.toFixed(1)+'/s',assumption:independent.flame?'Assumes the high-priority AI flamethrower beam uses its observed 2.5/s base before rate modifiers.':independent.army?'Assumes a 2/s Tediore Army shotgun base from native controls, with the selected mode and fire-rate modifiers.':independent.ai?'Uses the default fire-rate step for an AI item without a manufacturer. Assumes neutral scaling if no composition is encoded.':'Uses the turret table rate with its applicable scale, modifiers and fire-rate points. Runtime attribute overrides are uncertain.'};
  if (model.composition.unresolved==='No encoded composition' && !model.inventory.unresolved &&
      model.parts.every(p=>p.candidates.length===1) && model.aspects.every(a=>!a.unresolved.length) &&
      !candidate.inputs.magazinePoints.length && candidate.inputs.magazineEffects.some(e=>e.operation==='OverrideBaseValue') &&
      candidate.magazine>0 && Number.isFinite(candidate.magazine) && !aiWeapon)
    preview.Magazine={estimate:candidate.magazine,preview:'≈'+integer(candidate.magazine),assumption:'Uses explicit magazine capacity and modifiers without rarity points. No composition is encoded.'};
  if (complete && !lateComposition && candidate.heatPreview>0 && Number.isFinite(candidate.heatPreview))
    preview['Shots to overheat']={estimate:candidate.heatPreview,preview:'≈'+integer(Math.ceil(candidate.heatPreview)),assumption:'Uses the last primary heat impulse override with magazine points. Competing magazine sources may change capacity.'};

  const { inputs, projectiles, damage, fireRatePerSecond: rate } = candidate;
  if (complete && !lateComposition && heavyOrdnance && candidate.heavyPreview) {
    const t=candidate.heavyPreview, assumption='Uses the first tied heavy firing mode and its scoped modifiers. Competing modes may change the displayed stats.';
    const rate=t.fireRatePerSecond;
    if(rate>0 && Number.isFinite(rate)) preview['Fire rate']={estimate:rate,preview:'≈'+rate.toFixed(1)+'/s',assumption};
    const {adjustedSpread,adjustedImpulse,accuracyInputs:{spread,impulse}}=t.inputs;
    const unchanged = spread.value===adjustedSpread && Number.isFinite(impulse.value) && Math.abs(impulse.value)===adjustedImpulse;
    if((t.heavySpread || unchanged) && t.accuracy>=0 && Number.isFinite(t.accuracy)) preview.Accuracy={estimate:t.accuracy,preview:'≈'+integer(t.accuracy)+'%',assumption};
    if(t.damage>0 && Number.isFinite(t.damage) && Number.isInteger(t.projectiles) && t.projectiles>0 && (t.magazine??t.heavyCapacity)>0) {
      const hitNote=assumption+(t.inputs.neutralAiScale?' Assumes a neutral scale for the omitted AI weapon damage field.':'');
      preview.Damage={estimate:t.damage,projectiles:t.projectiles,preview:'≈'+integer(t.damage)+(t.projectiles>1?' × '+integer(t.projectiles):''),assumption:hitNote};
      const n=t.magazine==null?t.inputs.projectedCapacityCycle:t.inputs.heavyWeaponDamageDpsCandidate;
      if(rate>0 && n>0 && Number.isFinite(n) && !t.inputs.showsCyclicRate)
        preview.DPS={estimate:n,preview:'≈'+integer(n),assumption:hitNote+(t.magazine==null?' Uses estimated heavy capacity.':'')};
    }
  }
  if (complete && !lateComposition && !heavyOrdnance && !candidate.orderedDisplay &&
      inputs.primaryModeCandidates > 1 && inputs.projectileEffects.length &&
      Number.isInteger(projectiles) && projectiles > 1 && Number.isFinite(damage) && damage > 0) {
    preview.Damage = { projectiles, preview: 'Unresolved × ' + integer(projectiles) };
  }
  if (complete && !lateComposition && !heavyOrdnance) {
    const trial = candidate.orderedDisplay ?? candidate.trialMode ?? candidate;
    if (candidate.trialMode && !candidate.orderedDisplay) {
      const assumption = 'Uses the first tied projectile source. Other sources may change the displayed stat.';
      if (Number.isFinite(trial.accuracy) && trial.accuracy >= 0)
        preview.Accuracy = {estimate:trial.accuracy,preview:'≈'+integer(trial.accuracy)+'%',assumption};
      const rate = trial.fireRatePerSecond;
      if (Number.isFinite(rate) && rate > 0)
        preview['Fire rate'] = {estimate:rate,preview:'≈'+(trial.inputs.displayBaseRate == null ? rate : Math.round(trial.inputs.displayBaseRate*10)/10).toFixed(1)+'/s',assumption};
    }
    const { damage:x } = trial;
    const p = trial.beamEstimate || trial.defaultPellet ? 1 : trial.projectiles;
    const n=trial.trialDps??trial.timingEstimate??(trial.displayTail && !Number.isFinite(displayedHit) ? null : trial.longCycle)??trial.beamCycle??trial.heatCycle??trial.explicitCycle??trial.projectedSingleCycle??trial.defaultCycle??trial.inferredCycle??trial.droneCycle??trial.rocketCycle??trial.heatBeam;
    if (Number.isFinite(x) && x > 0 && Number.isInteger(p) && p >= 1)
      preview.Damage = {estimate:x,projectiles:p,preview:'≈'+integer(x)+(p>1?' × '+integer(p):''),
        assumption:trial.defaultPellet?'Missing projectile table row. Assumes the single-projectile field default and selected cycle timing.':trial.beamEstimate?'Assumes one continuous beam without additional pellets. Uses selected timing and scaled charge when needed.':'Uses the preferred projectile source and scoped modifiers. Competing effects may differ.'};
    if (Number.isFinite(n) && n > 0 && (preview.Damage?.estimate || Number.isFinite(displayDamage.damage)))
      preview.DPS = {estimate:n,preview:'≈'+integer(n),
        assumption:trial.defaultPellet?'Missing projectile table row. Assumes the single-projectile field default and selected cycle timing.':trial.projectedSingleCycle!=null&&n===trial.projectedSingleCycle?(trial.turretBeam?'Assumes one continuous beam at the scaled turret table rate. Negative reload is clamped to zero. Runtime rate overrides and charge timing remain uncertain.':'Uses one uncharged Order projectile and the selected reload cycle. Competing charge behavior may change DPS.'):trial.beamEstimate && trial.heatBeam==null?'Assumes one continuous beam without additional pellets. Uses selected timing and scaled charge when needed.':trial.heatBeam!=null&&n===trial.heatBeam?'Assumes a continuous beam, fractional heat capacity, zero reload and the leading scaled charge. Competing charge timing is uncertain.':trial.rocketCycle!=null&&n===trial.rocketCycle?'Uses the turret table with stacked rate modifiers and the leading explicit charge. Runtime rate and charge precedence are uncertain.':trial.droneCycle!=null&&n===trial.droneCycle?'Assumes one round per shot from the competing barrel defaults. The drone mode specifies zero cost. Uses the selected magazine and reload with no charge delay.':trial.inferredCycle!=null&&n===trial.inferredCycle?'Assumes one scaled charge per magazine. Uses a one-second base if omitted or treats a same-source negative modifier as proportional. Timing is uncertain.':trial.explicitCycle!=null&&n===trial.explicitCycle?'Uses the highest-priority explicit charge time scaled by fire-rate points and the selected reload cycle. Charge precedence and timing remain uncertain.':trial.heatCycle!=null&&n===trial.heatCycle?'Uses fractional heat capacity and the selected reload cycle. If timing conflicts, assumes matching thrown magazines take precedence over the underbarrel. Assumes zero or minimum charge.':trial.finalRipper&&trial.trialDps==null&&trial.longCycle!=null?'Estimates DPS from the final magazine override and Ripper charge timing. Reload precedence and scaling are uncertain.':trial.estimatedOrderTap&&trial.trialDps==null&&trial.longCycle!=null?'Assumes an uncharged Order shot with the selected magazine and reload. Charge precedence is uncertain.':trial.negligibleReload&&trial.longCycle!=null?'Assumes negligible reload in a long cycle because all reload sources round to zero. Charge timing is estimated.':trial.clampedTiming?'Assumes zero reload at the display clamp and zero charge after fire-rate scaling.':trial.trialDps==null&&trial.longCycle!=null?'Uses the selected magazine cycle and available reload timing. Uses selected charge timing when available, otherwise assumes a one-second base scaled by fire-rate points. Competing modes may change DPS.':trial.splitTiming&&trial.trialDps==null?'Uses matching final magazine overrides and separate mode speed factors in a long firing cycle. Mode and charge timing remain uncertain.':trial.commonTime!=null?'Uses the common scaled charge time across competing sources and the selected reload cycle. Source precedence is uncertain.':trial.projectedTap && trial.trialDps==null?'Uses the uncharged Order shot and selected reload cycle. Competing charge timing remains uncertain.':trial.orderedTiming && trial.trialDps==null?'Uses the final explicit reload override before display rounding and the selected cadence. Charge timing and source order remain uncertain.':trial.inputs.showsCyclicRate?'Uses cyclic cadence for the Ripper burst override and the installed reload cycle. Uncertain charge uses a scaled one-second base.':trial.trialDps==null?'Uses the installed cycle and selected magazine reload. Uncertain Ripper charge uses a one-second comparison base scaled by fire-rate points.':'Uses the selected mode and installed firing cycle. Reload, burst or modifier precedence is uncertain.'+
          (trial.inputs.cycleReload == null || trial.inputs.cycleReload < 0 ? ' Assumes zero reload.' : '')};
  }
  const heavyEstimate=heavyOrdnance && complete && !lateComposition ? candidate.heavyAccuracy??candidate.heavyPreview?.heavyAccuracy : null;
  const projectedAccuracy=(candidate.orderedDisplay?.projectedRatio ?? candidate.trialMode?.projectedRatio ?? candidate.projectedRatio);
  if(complete && !lateComposition && !heavyOrdnance && candidate.accuracy==null && !preview.Accuracy && Number.isFinite(projectedAccuracy) && projectedAccuracy>=0 && projectedAccuracy<=1)
    preview.Accuracy={estimate:projectedAccuracy*100,preview:'≈'+integer(projectedAccuracy*100)+'%',assumption:'Uses the selected mixed mode with paired beam defaults or clamped spread. Competing modes may differ.'};
  if(Number.isFinite(heavyEstimate))preview.Accuracy={estimate:heavyEstimate,preview:'≈'+integer(heavyEstimate)+'%',assumption:'Uses the heavy ordnance spread and impulse stat bindings. Mode selection and omitted impulse behavior remain estimated.'};
  const fields = [
    ['DPS', heavyOrdnance ? candidate.heavyDps : cycleDps, integer,
      candidate.inputs.chargeTrace?.chargeScaleUnverified ? 'Charge scaling with stock reload is unverified' :
      candidate.inputs.showsCyclicRate ? 'Sustained rate and charge timing with Ripper burst override are unresolved' :
        'Firing and reload cycle is unresolved for this weapon'],
    ['Damage', displayedHit,
      value => integer(value) + (displayDamage.projectiles > 1 ? ` × ${integer(displayDamage.projectiles)}` : ''),
      candidate.inputs.competingPrimaryModes > 1 ? 'Multiple primary firing behaviors have equal priority' :
        candidate.inputs.primaryMode?.tag === 'barrel_01' ? 'Damage scaling for this firing behavior is unresolved' : undefined],
    ['Accuracy', Number.isFinite(heavyEstimate)?null:candidate.accuracy, value => `${integer(value)}%`, candidate.accuracyGap || 'Accuracy inputs are unresolved'],
    ['Reload', candidate.displayReloadSeconds ?? candidate.reloadSeconds, value => `${value.toLocaleString('en-US', {
      minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false,
    })}s`],
    ['Fire rate', independent?.flame && preview['Fire rate'] ? null : candidate.fireRatePerSecond, value =>
      `${(candidate.inputs.displayBaseRate == null ? value :
        Math.round(candidate.inputs.displayBaseRate * 10) / 10).toFixed(1)}/s`, candidate.inputs.rateGap],
    candidate.usesHeatMagazine ?
      // uistat_shots_to_overheat uses CeilToInt. Retain fractional heat for DPS.
      ['Shots to overheat', candidate.heatTile>0 && Number.isFinite(candidate.heatTile) &&
        Math.ceil(candidate.heatTile)!==Math.ceil(candidate.shotsToOverheat) ? candidate.heatTile : candidate.shotsToOverheat, value => integer(Math.ceil(value)),
        'Heat magazine capacity and its modifiers are unresolved'] :
      ['Magazine', complete && !lateComposition && Number.isFinite(candidate.sharedCapacity) ? null : candidate.magazine, integer,
        candidate.inputs.magazineEffects.filter(effect => effect.operation === 'OverrideBaseValue').length > 1 ?
          'Multiple magazine base values compete in the primary firing mode' :
          candidate.inputs.magazineEffects.some(effect => effect.operation !== 'OverrideBaseValue') ?
            'Magazine modifier order is unresolved' : undefined],
  ];
  if(complete && !preview.DPS && candidate.loopDps>0 && Number.isFinite(candidate.loopDps))
    preview.DPS={estimate:candidate.loopDps,preview:'≈'+integer(candidate.loopDps),assumption:'Assumes a single-round reload loop with separate shared and mode bonuses and no extra charge delay. Mixed feed and charge priority remain uncertain.'};
  const armyDps=(candidate.trialMode??candidate).armyCycle;
  if(preview['Fire rate'] && !preview.DPS && armyDps>0 && Number.isFinite(armyDps))
    preview.DPS={estimate:armyDps,preview:'≈'+integer(armyDps),assumption:'Assumes the selected Tediore Army shotgun uses one shot per magazine unit despite zero shot cost. Includes estimated fire rate, reload and charge timing.'};
  if (heavyOrdnance) fields.push(['Cooldown', candidate.cooldown, value => `${integer(value)}s`]);
  if (complete && !lateComposition && candidate.radiusPreview>0 && Number.isFinite(candidate.radiusPreview)) {
    preview['Damage radius']={estimate:candidate.radiusPreview,preview:'≈'+integer(Math.fround(candidate.radiusPreview))+'cm',assumption:'Estimates competing barrel radii using source priority and order. Mixed radius precedence is uncertain.'};
    fields.push(['Damage radius',null,null,'Competing radius overrides']);
  }
  if (complete && !lateComposition && candidate.resetRadius>0 && Number.isFinite(candidate.resetRadius)) {
    preview['Damage radius']={estimate:candidate.resetRadius,preview:'≈'+integer(Math.fround(candidate.resetRadius))+'cm',assumption:'Estimates radius from the magazine alone. Repeated barrel overrides reference an absent radius cell.'};
    fields.push(['Damage radius',null,null,'Competing radius overrides']);
  } else if (candidate.damageRadius > 0) {
    // Native UI receives a single-precision radius before rounding to centimeters.
    fields.push(['Damage radius', candidate.damageRadius, value => `${integer(Math.fround(value))}cm`]);
  }
  if (Number.isFinite(candidate.criticalDamage) && candidate.criticalDamage !== 0) {
    fields.push(['Critical damage', candidate.criticalDamage,
      value => `${value > 0 ? '+' : ''}${integer(Math.fround(value * 100))}%`]);
  }
  if ((candidate.displayShotCost??candidate.shotCost) > 1 && candidate.explicitShotCost) {
    fields.push(['Ammo per shot', candidate.displayShotCost??candidate.shotCost, value => `${integer(value)}/Shot`]);
  }
  if (candidate.primaryCryo) {
    fields.push(['Cryo efficiency', candidate.cryoEfficiency,
      value => `${integer(Number.isFinite(candidate.cryoPercent)?candidate.cryoPercent:value*100)}% Cryo Efficiency`]);
  } else if (candidate.elemental) {
    const { element, damagePerSecond, chancePercent } = candidate.elemental;
    const name = element[0].toUpperCase() + element.slice(1).toLowerCase();
    const heavyElemental = candidate.heavyPreview?.elemental ?? candidate.heavyElemental;
    const heavyEstimate = heavyElemental?.element === element ? heavyElemental.damagePerSecond : null;
    if (damagePerSecond == null && complete && !lateComposition && heavyOrdnance &&
        Number.isFinite(heavyEstimate) && heavyEstimate > 0) {
      preview[name+' damage'] = {estimate:heavyEstimate, preview:'≈'+integer(heavyEstimate)+' DMG/s',
        assumption:'Uses the leading tied heavy projectile and its status modifiers. Competing firing modes may change the hit.'};
    }
    if (damagePerSecond==null && complete && !lateComposition && !heavyOrdnance && (candidate.orderedDisplay || candidate.trialMode)) {
      const {damageScale, scalar, interval, damageFactor}=candidate.elemental.inputs;
      const hit=(candidate.orderedDisplay ?? candidate.trialMode).damage;
      if ([hit,damageScale,scalar,interval,damageFactor].every(x=>Number.isFinite(x)&&x>0)) {
        const estimate=hit*damageScale*scalar/interval*damageFactor;
        if (Number.isFinite(estimate)) preview[name+' damage']={estimate,preview:'≈'+integer(estimate)+' DMG/s',assumption:'Uses the preferred primary hit with the installed elemental multiplier and tick interval. Mixed firing modes may change the hit.'};
      }
    }
    fields.push([`${name} damage`, damagePerSecond, value => `${integer(value)} DMG/s`],
      ['Elemental chance', chancePercent, value => `${integer(value)}%`]);
  }
  if (candidate.secondaryCryo) {
    fields.push(['Secondary Cryo efficiency', candidate.secondaryCryoEfficiency,
      value => `${integer(Math.fround(value * 100))}% Cryo Efficiency`]);
  }
  if (/^damagetype'(fire|shock|corrosive|radiation)'$/.test(candidate.secondaryDamageType || '')) {
    const status = candidate.secondaryStatusInputs;
    if(candidate.secondaryDamagePerSecond==null && complete && !lateComposition && !heavyOrdnance && status) {
      const hit=(candidate.orderedDisplay ?? candidate.trialMode)?.damage;
      const {damageScale,scalar,interval,projectedFactor}=status;
      if([hit,damageScale,scalar,interval,projectedFactor].every(x=>Number.isFinite(x)&&x>0)){
        const estimate=hit*damageScale*scalar/interval*projectedFactor;
        if(Number.isFinite(estimate)) preview['Secondary elemental damage']={estimate,preview:'≈'+integer(estimate)+' DMG/s',assumption:'Uses the preferred hit for both elements where shot modifiers and stat points are shared. Alternate firing behavior may differ.'};
      }
    }
    const damageGap = !Number.isFinite(status?.damageScale) ? 'Secondary status damage modifier is unresolved' :
      status.competingPrimaryBehaviors > 1 ? 'Multiple primary firing behaviors have equal priority' :
      !status.sharesBarrelDamage ? 'Secondary firing behavior damage is unresolved' :
      'Shared shot damage or secondary status stat points are unresolved';
    fields.push(['Secondary elemental damage', candidate.secondaryDamagePerSecond,
      value => `${integer(value)} DMG/s`, damageGap,
      candidate.secondaryDamageType.split("'")[1]]);
    const chance=candidate.secondaryChancePreview;
    if(complete && !Number.isFinite(candidate.secondaryChancePercent) && Number.isFinite(chance) && chance>=0)
      preview['Secondary elemental chance']={estimate:chance,preview:'≈'+integer(chance)+'%',assumption:'Uses shared elemental stat points with secondary status modifiers. Competing firing behaviors may differ.'};
    fields.push(['Secondary elemental chance', candidate.secondaryChancePercent,
      value => `${integer(value)}%`, 'Secondary status chance inputs are unresolved',
      candidate.secondaryDamageType.split("'")[1]]);
  }
  return fields.filter(([label]) => !heavyOrdnance || label !== 'Reload').map(([label, value, format, reason, element]) => {
    if (late && ['DPS','Accuracy','Reload','Fire rate','Magazine','Shots to overheat','Damage','Critical damage','Damage radius'].includes(label)) {
      return { label, value:null, display:'Unresolved', status:'unresolved',
        source:'Inventory inheritance', unresolved:['Rarity scaling for a non-leading composition is unverified'] };
    }
    if(aiWeapon && label==='Accuracy' && value==null && !preview.Accuracy &&
       !model.inventory.unresolved && (!model.composition.unresolved || model.composition.unresolved==='No encoded composition') &&
       model.parts.every(p=>p.candidates.length===1) && model.aspects.every(a=>!a.unresolved.length) &&
       !model.modifierInputs.some(e=>/weapon_(spread|accuracy_impulse|sway)_ui_weight/i.test(e.attribute||'')))
      return {label,value:null,estimate:0,display:'≈0%',resolution:'estimated',status:'unresolved',
        source:'Inventory inheritance',assumption:'AI item without UI accuracy weights. Estimates the native zero display only. This does not measure shot accuracy.'};
    if (aiWeapon && label === 'Magazine') {
      return { label, value: null, display: 'Unresolved', status: 'unresolved',
        source: 'Inventory inheritance', unresolved: ['AI weapon magazine display context is unresolved'] };
    }
    // Explicit consumption is read from scoped effects or a single
    // distinct behavior cost. Never promote a default or an ambiguous part.
    const scopedStat = ((label === 'Ammo per shot' && candidate.explicitShotCost) || label === 'Damage radius' ||
      (['Critical damage','Elemental chance'].includes(label) && model.composition.candidates.length > 1 && model.identity.type?.startsWith('weapon_'))) &&
      !model.inventory.unresolved && model.parts.every(p => p.candidates.length === 1) &&
      model.aspects.every(a => !a.unresolved.length);
    if(label==='Reload' && complete && value===0 && candidate.loopPreview>0 && Number.isFinite(candidate.loopPreview))
      return {label,value:null,estimate:candidate.loopPreview,display:'≈'+format(candidate.loopPreview),resolution:'estimated',status:'unresolved',
       source:'Installed balance calculation',assumption:'Assumes one round per single-load step and separate shared and mode reload bonuses. Mixed feed selection is uncertain.'};
    const beamTime=(candidate.orderedDisplay??candidate.trialMode??candidate).thrownPreview;
    if(label==='Reload' && complete && value==null && beamTime>0)
      return {label,value:null,estimate:beamTime,display:'≈'+format(beamTime),resolution:'estimated',status:'unresolved',
        source:'Installed balance calculation',assumption:'Assumes the final thrown magazine, proportional reload adjustment and separate shared and mode bonuses.'};
    if (label==='Reload' && complete && Number.isFinite(candidate.splitPreview) && (value==null || value===0)) {
      const estimate=candidate.splitPreview;
      return {label,value:null,estimate,display:'≈'+format(estimate),resolution:'estimated',status:'unresolved',
        source:'Installed balance calculation',assumption:'Uses matching final magazine overrides with shared and firing-mode reload bonuses applied separately. Cycle timing remains uncertain.'};
    }
    if(label==='Reload' && complete && value==null && candidate.magazineSeconds>0 && Number.isFinite(candidate.magazineSeconds)){
      const estimate=candidate.magazineSeconds;
      return {label,value:null,estimate,display:'≈'+format(estimate),resolution:'estimated',status:'unresolved',
        source:'Installed balance calculation',assumption:'Uses the last primary magazine with mode-specific reload points. Override precedence is uncertain. This estimate does not determine DPS.'};
    }
    if(noPrimary && ['Reload','Fire rate','Magazine'].includes(label))
      return {label,value:null,display:label==='Magazine'?'-':label==='Reload'?'0.0s':'0.0/s',
        resolution:'resolved',status:'calculated',source:'Native display placeholder without a primary mode'};
    const valid = (complete || scopedStat) && Number.isFinite(value) && (value >= 0 || label === 'Critical damage');
    return { label, ...(!valid ? preview[label] : {}), ...(element ? { element } : {}), value: valid ? value : null,
      display: valid ? format(value) : preview[label]?.preview ?? 'Unresolved',
      resolution: valid ? 'resolved' : !preview[label] ? 'unresolved' : preview[label].preview.startsWith('≈') ? 'estimated' : 'partial',
      source: 'Installed balance calculation', status: valid ? 'calculated' : 'unresolved',
      unresolved: valid ? [] : [complete ? reason || 'Required inputs are unresolved' : 'Item inheritance or parts are unresolved'] };
  });
}

const rawMagazine = Symbol('rawMagazine');
module.exports = { rawMagazine, resolvePrimaryCandidate, weaponProperties };
