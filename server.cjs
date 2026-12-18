require('./env.cjs');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { makeBalanceResolver } = require('./balance-resolver.cjs');
const { makeTextResolver } = require('./text-resolver.cjs');
const { makeAspectResolver } = require('./aspect-inheritance.cjs');
const { makeModifierReader } = require('./modifier-inputs.cjs');
const { makeInventoryResolver } = require('./inventory-inheritance.cjs');
const { makeBaseFormulaReader } = require('./base-formulas.cjs');
const { resolveGrenadeStats, grenadeProperties, grenadeStatDelta, grenadeStep } = require('./grenade-stats.cjs');
const { resolvePrimaryCandidate, weaponProperties } = require('./weapon-primary-candidate.cjs');
const { shieldProperties } = require('./shield-scaling-candidate.cjs');
const { traceAlternateMode } = require('./weapon-mode-trace.cjs');
const { fingerprintBalance } = require('./balance-fingerprint.cjs');
const { countPartCombinations } = require('./count-part-combinations.cjs');
const structuralProfiles=[];
const structuralProfileKey = (inventory, composition) =>
  inventory && composition ? JSON.stringify([inventory.toLowerCase(), composition.toLowerCase()]) : null;
const structuralProfileIndex = new Map(structuralProfiles.map(profile =>
  [structuralProfileKey(profile.inventory, profile.composition), profile]));
const { evaluateInlineCondition } = require('./attribute-condition.cjs');
const { indexSkillNodes, indexSkillPresentation, resolveClassModPassives } = require('./class-mod-passives.cjs');
const { indexDropCandidates, traceDropRules } = require('./drop-rule-trace.cjs');
const { indexDropPools, traceDropPoolParents, explainPoolMember } = require('./drop-pool-index.cjs');
const { resolveRepkitFraction, resolveRepkitScaledValue, fixedHealingSuppression } = require('./repkit-duration.cjs');
const { resolveStatPrefixCandidate } = require('./weapon-naming-candidate.cjs');

const decoderRoot = path.join(__dirname,'decoder');
const balances = path.join(__dirname,'installed-evidence');
let balanceIdentity;
function installedBalanceIdentity() {
  return balanceIdentity ??= fingerprintBalance(balances);
}
const skillNodes = indexSkillNodes(balances);
const skillPresentation = indexSkillPresentation(balances);
const passiveIconOnly = new Map(Object.entries({
  "progress_corpohacker_branch_assimilation_01,branch - row 2 - 3": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_red_18.loveless_passive_red_18'",
  "progress_corpohacker_branch_assimilation_01,branch - row 3 - 3": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_red_20.loveless_passive_red_20'",
  "progress_corpohacker_branch_assimilation_02,branch - row 2 - 2": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_red_24.loveless_passive_red_24'",
  "progress_corpohacker_branch_assimilation_03,branch - row 2 - 2": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_red_31.loveless_passive_red_31'",
  "progress_corpohacker_branch_assimilation_03,branch - row 3 - 3": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_red_34.loveless_passive_red_34'",
  "progress_corpohacker_branch_hackandslash_02,branch - row 3 - 3": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_blue_27.loveless_passive_blue_27'",
  "progress_corpohacker_branch_hackandslash_03,branch - row 2 - 2": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_blue_31.loveless_passive_blue_31'",
  "progress_corpohacker_branch_hackandslash_03,branch - row 3 - 3": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_blue_34.loveless_passive_blue_34'",
  "progress_corpohacker_branch_virology_01,branch - row 3 - 3": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_green_20.loveless_passive_green_20'",
  "progress_corpohacker_trunk_assimilation,trunk - row 1 - 2": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_red_02.loveless_passive_red_02'",
  "progress_corpohacker_trunk_assimilation,trunk - row 1 - 4": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_red_04.loveless_passive_red_04'",
  "progress_corpohacker_trunk_assimilation,trunk - row 3 - 3": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_red_11.loveless_passive_red_11'",
  "progress_corpohacker_trunk_hackandslash,trunk - row 3 - 1": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_blue_09.loveless_passive_blue_09'",
  "progress_corpohacker_trunk_virology,trunk - row 1 - 3": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_green_03.loveless_passive_green_03'",
  "progress_corpohacker_trunk_virology,trunk - row 3 - 5": "Asset'/Game/DLC/Harmonica/uiresources/corpo_hacker_icons/Passives/loveless_passive_green_13.loveless_passive_green_13'",
  "progress_robo_branch_cleromancy_1,branch - row 2 - 2": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_green_17.c4sh_passive_green_17'",
  "progress_robo_branch_cleromancy_3,branch - row 2 - 1": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_green_30.c4sh_passive_green_30'",
  "progress_robo_branch_cleromancy_3,branch - row 2 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_green_32.c4sh_passive_green_32'",
  "progress_robo_branch_crossfire_1,branch - row 3 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_red_20.c4sh_passive_red_20'",
  "progress_robo_branch_crossfire_2,branch - row 2 - 1": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_red_23.c4sh_passive_red_23'",
  "progress_robo_branch_crossfire_2,branch - row 3 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_red_27.c4sh_passive_red_27'",
  "progress_robo_branch_crossfire_3,branch - row 2 - 2": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_red_31.c4sh_passive_red_31'",
  "progress_robo_branch_crossfire_3,branch - row 3 - 1": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_red_33.c4sh_passive_red_33'",
  "progress_robo_branch_sleightofhand_1,branch - row 3 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_blue_20.c4sh_passive_blue_20'",
  "progress_robo_branch_sleightofhand_3,branch - row 3 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_blue_34.c4sh_passive_blue_34'",
  "progress_robo_trunk_cleromancy,trunk - row 1 - 2": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_green_02.c4sh_passive_green_02'",
  "progress_robo_trunk_cleromancy,trunk - row 1 - 4": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_green_04.c4sh_passive_green_04'",
  "progress_robo_trunk_cleromancy,trunk - row 3 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_blue_11.c4sh_passive_blue_11'",
  "progress_robo_trunk_crossfire,trunk - row 1 - 2": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_red_02.c4sh_passive_red_02'",
  "progress_robo_trunk_crossfire,trunk - row 2 - 1": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_red_06.c4sh_passive_red_06'",
  "progress_robo_trunk_crossfire,trunk - row 3 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_blue_11.c4sh_passive_blue_11'",
  "progress_robo_trunk_sleightofhand,trunk - row 1 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_blue_03.c4sh_passive_blue_03'",
  "progress_robo_trunk_sleightofhand,trunk - row 3 - 1": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_blue_09.c4sh_passive_blue_09'",
  "progress_robo_trunk_sleightofhand,trunk - row 3 - 3": "Asset'/Game/DLC/Cowbell/uiresources/skill_icons/passives/c4sh_passive_blue_11.c4sh_passive_blue_11'"
}));
const dropPools = indexDropPools(balances);
const Base85 = require(path.join(decoderRoot, 'Base85.js'));
const Serial = require(path.join(decoderRoot, 'Serial.js'));
const index = new Map();
const partIndex = new Map();
const definitions = new Map();
const classModDefaultParts = new Map();
const groups = [];
for (const layer of [0, 4, 6]) {
  const source = path.join(balances, `Nexus-Data-inv${layer}.json`);
  const data = unwrap(JSON.parse(fs.readFileSync(source, 'utf8')));
  groups.push({ layer, records: data.inv.records });
  for (const group of data.inv.records) {
    for (const entry of group.entries || []) {
      for (const [key, item] of Object.entries(entry)) {
        const serial = item?.serialindex;
        if (serial?._category !== 'inv_type' || serial._scope !== 'Root') continue;
        const byName = index.get(String(serial.index)) || new Map();
        byName.set(key, { key, category: item.criteriontagdisplayname, rarity: item.rarity, layer });
        index.set(String(serial.index), byName);
      }
    }
  }
}

function unwrap(node) {
  if (Array.isArray(node)) return node.map(unwrap);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.__type === 'string' && Object.hasOwn(node, 'value')) return unwrap(node.value);
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, unwrap(value)]));
}
const rootIds = new Map();
const dropCandidates = indexDropCandidates(groups);
for (const [id, entries] of index) {
  for (const key of entries.keys()) rootIds.set(key, id);
}
for (const { layer, records } of groups) {
  for (const group of records) {
    for (const entry of group.entries || []) {
      if (entry.classmod?.inv?.toLowerCase() === 'classmod') {
        for (const row of entry.__dep_entries || []) {
          for (const [key, part] of Object.entries(row)) {
            if (part?.stat_group1 && !part.serialindex) classModDefaultParts.set(key.toLowerCase(), part);
          }
        }
      }
      for (const key of Object.keys(entry)) {
        const root = rootIds.get(key);
        if (!root) continue;
        for (const dependency of entry.__dep_entries || []) {
          for (const [partKey, part] of Object.entries(dependency)) {
            const id = part?.serialindex;
            if (id?._scope !== 'Sub' || id._category !== 'inv_type') continue;
            const lookup = `${root}:${id.index}`;
            const candidates = partIndex.get(lookup) || new Map();
            candidates.set(partKey, { key: partKey, layer });
            definitions.set(`${lookup}:${partKey}`, part);
            partIndex.set(lookup, candidates);
          }
        }
      }
    }
  }
}

function hasOnlyForeignDurationScales(inputs) {
  const rows = inputs.filter(e => e.attribute?.toLowerCase() === "attribute'repair_kit_duration'");
  return rows.length > 0 && rows.every(e => e.operation === null && e.tableCell === 'absent' &&
    e.cookedValue == null && e.proposed?.datatable?.toLowerCase() === "gbx_ue_data_table'repkit_augmentdata'" &&
    /^duration_scale_/i.test(e.proposed.columnname) && /^(o_firerate|o_reloadspeed|u_movespeed)$/i.test(e.proposed.rowname));
}

// Normalize only the final public fields, after composition projections.
function decode(input, options) {
  const result=evaluateItem(input, options);
  const fields=result.properties;
  const damage=fields.find(f=>f.label==='Damage');
  const shots=result.weaponPrimaryCandidate?.inputs?.shotsPerMagazine;
  const hit=damage?.value ?? damage?.estimate;
  const total=shots>0 && hit>0 && !/[×x]/.test(damage.display) ? hit*shots : null;
  for (const field of fields) formatLargeField(field,total,result.identity?.type);
  return result;
}

function formatLargeField(field,total,type) {
  const raw=field.value ?? field.estimate;
  if (typeof raw!=='number') return;
  const estimated=field.resolution==='estimated';
  if (!Number.isFinite(raw)) {
    field[field.value!=null?'value':'estimate']=null;
    field.nonFinite=String(raw);
    if (raw!==Infinity) { field.display='Unresolved'; return; }
  }
  const heavyStatusEstimate = type === 'heavy_weapon_gadget' && estimated &&
    /^(Fire|Shock|Corrosive|Radiation) damage$/.test(field.label);
  if (heavyStatusEstimate && raw >= 1e5 && raw < 1e7) {
    field.full ??= field.display;
    const thousands = Math.floor(Math.fround(Math.fround(raw) / 1000));
    field.display = '≈' + thousands.toLocaleString('en-US') + 'k DMG/s';
    if (field.preview) field.preview = field.display;
    return;
  }
  if (field.label === 'Capacity' && raw >= 1e5 && raw < 1e7) {
    field.full ??= field.display;
    field.display = (estimated ? '≈' : '') + Math.round(raw / 1000).toLocaleString('en-US') + 'k';
    if (field.preview) field.preview = field.display;
    return;
  }
  if (!(raw>=1e7) || !/^(Capacity|Recharge rate|DPS|Damage|Grenade damage|Magazine|Healing|Instant Heal|(?:Secondary elemental|Fire|Shock|Corrosive|Radiation) damage)$/.test(field.label)) return;
  const millions=Math.fround(Math.fround(raw)/1e6);
  const damage=field.label==='Damage';
  const cycle=field.label==='DPS' && total>0 && !Number.isFinite(Math.fround(total));
  const overflow=damage && millions>=2147483648;
  const suffix=field.display?.match(/( [×x] [\d,]+| DMG\/s|\/s)$/)?.[0] ?? '';
  const truncate = damage || (type === 'heavy_weapon_gadget' && (field.label === 'DPS' || heavyStatusEstimate));
  const n=overflow ? -2147483648 : truncate ? Math.floor(millions) : Math.round(millions);
  const text=cycle || !Number.isFinite(n) ? 'Inf' : BigInt(n).toLocaleString('en-US');
  if (overflow || text==='Inf') field.displayOverflow=overflow?'int32':cycle?'cycle-float32':'float32';
  field.display=(estimated?'≈':'')+text+'M'+suffix;
  if (field.preview) field.preview=field.display;
}

function evaluateItem(input, { traceWeaponNaming = false, projected = false, traceTiming = false, compositionIndex = null } = {}) {
  const original = input.trim();
  // Only remove recognized Markdown punctuation escapes. The recovered
  // payload must survive both encoding and binary serialization unchanged.
  const value = original.startsWith('@U') && original.length<=4096 ?
    original.replace(/\\([~_&])/g,'$1') : original;
  let decoded = value;
  if (value.startsWith('@')) {
    if (value.startsWith('@U') && [...value.slice(2)].some(character => !Base85.CHARSET.includes(character))) {
      throw new Error('Serial contains characters outside the BL4 Base85 alphabet.');
    }
    const [serial, , error] = Serial.deserialize(Base85.decode(value));
    if (error || !serial) {
      if (value.startsWith('@U') && (value.length - 2) % 5 === 1) {
        throw new Error('Serial ends with an incomplete Base85 group. Check that the full code was copied.');
      }
      throw new Error(error?.message || 'Serial could not be decoded.');
    }
    if (original!==value && (Base85.encode(Base85.decode(value))!==value ||
        Base85.encode(Serial.serialize(serial))!==value)) throw new Error('Noncanonical escaped serial');
    decoded = serial.toString();
  }
  const header = decoded.match(/^\s*(?:"([^"]+)"|(\d+))\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\|/);
  if (!header) throw new Error('Expected a BL4 item serial or decoded item header.');
  const type = header[1] || header[2];
  const records = [...(index.get(type)?.values() || [])];
  // Cosmetic records are separate from inventory parts. Retain decoded verbatim.
  const partRecords=decoded.replace(/\|\s*"c"\s*,\s*"[^"|]*"[^|]*/g,'|');
  const blocks = [...partRecords.matchAll(/\{([^{}]*)\}/g)].map(match => match[1].trim());
  const expandedBlocks = blocks.flatMap(block => {
    const group = block.match(/^(\d+):\[([\d\s]+)\]$/);
    return group ? group[2].trim().split(/\s+/).map(id => `${group[1]}:${id}`) : [block];
  });
  const parts = expandedBlocks.map(block => {
    const match = block.match(/^(?:(\d+):)?(\d+)$/);
    const scope = match?.[1] || type;
    const candidates = match ? [...(partIndex.get(`${scope}:${match[2]}`)?.values() || [])] : [];
    return { block, scope, candidates };
  });
  const selectedEntries = parts.flatMap(part => {
    if (part.candidates.length !== 1) return [];
    const suffix = part.block.split(':').at(-1);
    const { key } = part.candidates[0];
    const definition = definitions.get(`${part.scope}:${suffix}:${key}`);
    return definition ? [{ key, definition, scope: part.scope }] : [];
  });
  const selected = selectedEntries.map(entry => entry.definition);
  const inventory = records.length === 1 ? inheritance.inventory(records[0].key) : { chain: [], unresolved: type };
  const compositionParts = selected.filter(part => part.inv_comp);
  const compositionChoices = selectedEntries.filter(({ definition }) => definition.inv_comp)
    .map(({ definition, scope }) => ({ scope, key: definition.inv_comp, local: scope === type }));
  // Local diagnostics can inspect one parent chain without removing explicit parts.
  // Regular evaluations still abstain when the encoded composition is ambiguous.
  if (compositionIndex !== null && (!Number.isInteger(compositionIndex) ||
      compositionIndex < 0 || compositionIndex >= compositionParts.length)) {
    throw new RangeError('Invalid diagnostic composition index');
  }
  const selectedComposition = compositionIndex !== null ? compositionParts[compositionIndex] :
    compositionParts.length === 1 ? compositionParts[0] : null;
  const composition = selectedComposition ? inheritance.composition(selectedComposition) :
    { chain: [], unresolved: compositionParts.length ? 'Multiple encoded compositions' : 'No encoded composition' };
  if (!inventory.unresolved && !composition.unresolved &&
      inventory.chain.some(entry => entry.definition.inv?.toLowerCase() === 'classmod')) {
    const tags = new Set(selected.flatMap(part => [...part.addtags || [], ...part.basetags || []]
      .flatMap(Object.keys)).map(tag => tag.toLowerCase()));
    const group = Object.values(selectedComposition?.parttypeselectionrules?.pairs || {})
      .find(rule => rule.key === 'stat_group1')?.value;
    if (group?.parts?.length === 1 && !selected.some(part => part.stat_group1)) {
      const part = classModDefaultParts.get(group.parts[0].part?.toLowerCase());
      const dependencies = part?.dependencytags?.flatMap(Object.keys);
      if (dependencies?.length && dependencies.every(tag => tags.has(tag.toLowerCase()))) selected.push(part);
    }
  }
  const aspects = resolveAspects([...inventory.chain.map(entry => entry.definition),
    ...composition.chain.map(entry => entry.definition), ...selected]);
  const grenade = inventory.chain.some(entry => entry.definition.inv === 'grenade_gadget');
  const manufacturer = inventory.chain.map(entry => entry.definition.manufacturer).filter(Boolean).at(-1);
  const naming = !inventory.unresolved && parts.every(part => part.candidates.length === 1) ? {
      requireUniqueTitle: Boolean(composition.unresolved) || inventory.chain.some(entry => entry.definition.inv === 'heavy_weapon_gadget'),
      manufacturer: manufacturer?.toLowerCase(),
      aspects: aspects.filter(aspect => !aspect.unresolved.length).map(aspect => aspect.value),
      normalSelector: selected.some(part => part.magazine_acc &&
        part.dependencytags?.some(set => Object.hasOwn(set, 'tor_mag')) &&
        part.addtags?.some(set => Object.hasOwn(set, 'torgue_mag_normal'))),
      torMagazineAccessory: selected.some(part => part.magazine_acc &&
        (part.dependencytags || []).some(set => Object.keys(set).some(k => k.toLowerCase() === 'tor_mag'))),
      tags: new Set(selected.flatMap(part => (part.addtags || []).flatMap(Object.keys)).map(tag => tag.toLowerCase())),
    } : null;
  const headerKind = Number(header[4]);
  // A kind-2 first block without a level block retains its original payload.
  // Kind 6 followed only by the seed has no explicit item level.
  const level = headerKind === 6 && /^\s*2\s*,\s*\d+\s*\|\s*\|/.test(decoded.slice(header[0].length)) ? 1 :
    headerKind === 1 ? Number(header[5]) :
    headerKind === 2 && /^\s*\|/.test(decoded.slice(header[0].length)) ? 1 : null;
  const rarity = [selectedComposition, ...composition.chain.map(entry => entry.definition)]
    .map(part => part?.inv_comp).find(key => /^(?:base_)?comp_\d+_(common|uncommon|rare|epic|legendary|pearlescent)$/i.test(key || ''))
    ?.split('_').at(-1);
  // Explicit rarity can differ from the inherited composition tier.
  const statRarity = rarity && inventory.chain.some(e=>/^weapon_/i.test(e.definition.inv||'')) ?
    selectedComposition?.rarity?.match(/^rarity'\d+_(common|uncommon|rare|epic|legendary|pearlescent)'$/i)?.[1] ?? rarity : rarity;
  const statScale = statRarity ? readBaseFormula.tableValue({
    datatable: "gbx_ue_data_table'Rarity_Balance'",
    rowname: statRarity.toLowerCase() === 'pearlescent' ? 'Pearl' : statRarity,
    columnname: 'stat_scale',
  }) : null;
  const grenadeStatStep = grenade ?
    Object.fromEntries(['Damage', 'Cooldown', 'Radius', 'CryoImpact'].map(rowname => [rowname, readBaseFormula.tableValue({
      datatable: "gbx_ue_data_table'GrenadeMod_Stats'", rowname, columnname: 'default',
    })])) : null;
  const modifierInputs = readModifiers(aspects).map(input =>
    input.sourceAttribute && input.sourceAttribute.toLowerCase() !== "attribute'none'" &&
      input.cookedValue === null ?
      { ...input, baseFormula: readBaseFormula(input.sourceAttribute, level) } : input);
  const primaryEffects = new Map();
  for (const effect of modifierInputs) {
    if (!effect.attribute || effect.useModeMask !== undefined && !(effect.useModeMask & 1)) continue;
    const key = effect.attribute.toLowerCase();
    const entries = primaryEffects.get(key) || [];
    entries.push(effect);
    primaryEffects.set(key, entries);
  }
  const completeContext = naming && aspects.every(aspect => !aspect.unresolved.length);
  function readShieldAugment(tag, index, project = false, overflow = false, balanced = false) {
    if (typeof tag !== 'string') return null;
    const missileSwarm = tag === 'ra_missile_swarm';
    const miniNova = tag === 'ra_nova';
    const armorAugment = tag.startsWith('ra_');
    const familyRoot = armorAugment ? /^armor_shield$/i :
      tag.startsWith('unv_') ? /^(energy|armor)_shield$/i : /^energy_shield$/i;
    if (!completeContext || composition.unresolved ||
        !inventory.chain.some(entry => familyRoot.test(entry.definition.inv))) return null;
    // Adaptive can coexist with a unique reaction that owns a separate resistance attribute.
    const slots = aspects.filter(({ value }) => value.augment?.tag === tag &&
      (tag !== 'unv_adaptive' || value.augment.adaptresistanceattribute?.toLowerCase() ===
        "attribute'shield_unv_adaptive_value'")).map(({ part }) => part);
    const primary = slots.some(part => part.endsWith('_primary'));
    const secondary = slots.some(part => part.endsWith('_secondary'));
    if (!slots.length || (slots.length !== Number(primary) + Number(secondary) &&
        (!project || (!overflow && !balanced && tag !== 'unv_turtle' && primary && secondary && slots.length > 4)))) return null;
    const rows = new Set(aspects.filter(({ part, value }) => slots.includes(part) &&
      value.attributeeffecttemplate?.modifiervalue?.datatablevalue?.datatable?.toLowerCase() ===
        "gbx_ue_data_table'shield_augment_init'")
      .map(({ value }) => value.attributeeffecttemplate.modifiervalue.datatablevalue.rowname));
    if (rows.size !== 1 || !(/^(eng|unv)_/.test(tag) || armorAugment) ||
        !([0, 1].includes(index) || index === 2 && ['unv_adaptive', 'unv_pinpoint'].includes(tag))) return null;
    const family = armorAugment ? 'Armor' : tag.startsWith('eng_') ? 'Energy' : 'Universal';
    const [initializerRow] = rows;
    if (miniNova && initializerRow !== 'MiniNova') return null;
    // Magazine Booster uses different keys in the initializer and magnitude tables.
    if (missileSwarm && initializerRow !== 'MicroMissleSwarm') return null;
    const magnitudeRow = missileSwarm ? 'MissileSwarm' :
      tag === 'unv_mag_refresh_booster' && initializerRow === 'MagRefresh' ? 'MagBooster' : initializerRow;
    // Pinpoint's magnitude table stores handling and projectile speed in the continuation row.
    const rowSuffix = tag === 'unv_pinpoint' && index > 0 ? '_1' : index === 2 ? '_2' : '';
    const secondColumn = missileSwarm ? index === 0 : tag === 'unv_pinpoint' ? index === 2 : index === 1;
    return readBaseFormula.tableValue({
      datatable: `gbx_ue_data_table'Shield_Augment_${family}'`,
      rowname: magnitudeRow + rowSuffix,
      columnname: `augment_${primary && secondary ? (overflow?'secondary':'both') : primary ? 'primary' : 'secondary'}${secondColumn ? '_2' : ''}`,
    });
  }
  const effectiveValues = new Map();
  const calculatedAttributes = new Map();
  function readCondition(condition, resolveAttribute) {
    if (condition?.type === 'ValueResolver') {
      return evaluateInlineCondition(condition, resolveAttribute, readBaseFormula.tableValue);
    }
    if (!condition?.externalattribute || Object.keys(condition).length !== 1) return null;
    const definition = readBaseFormula.resolverFor(condition.externalattribute);
    if (definition?.structtype !== "Asset'/Script/OakGame.GbxCondition_WeaponPartValue'" ||
        definition.type !== 'Reload') return null;
    const effects = primaryEffects.get("attribute'weapon_part_reload_value'") || [];
    const target = Number(definition.value);
    if (!Number.isFinite(target) || !effects.length || effects.some(effect =>
      effect.operation !== 'OverrideBaseValue' || !Number.isFinite(effect.cookedValue))) return null;
    const results = new Set(effects.map(effect => effect.cookedValue === target));
    return results.size === 1 ? results.values().next().value : null;
  }
  function readEffective(reference, visiting = new Set()) {
      if (!completeContext || typeof reference !== 'string') return null;
      const key = reference.toLowerCase();
      if (visiting.has(key) || visiting.size >= 32) return null;
      if (calculatedAttributes.has(key)) return calculatedAttributes.get(key);
      if (!visiting.size && effectiveValues.has(key)) return effectiveValues.get(key);
      const effects = primaryEffects.get(key) || [];
      if (grenade && !composition.unresolved && effects.length > 1 &&
          effects.every(effect => effect.operation === 'OverrideBaseValue' && Number.isFinite(effect.cookedValue))) {
        // A selected payload add-on takes precedence over the value supplied by its payload.
        const overrides = effects.filter(effect => effects.every(other => other === effect ||
          effect.part.toLowerCase().startsWith(other.part.toLowerCase() + '_')));
        if (overrides.length === 1) return overrides[0].cookedValue;
      }
      if (effects.length === 1 && effects[0].operation === 'OverrideBaseValue') {
        const effect = effects[0];
        if (Number.isFinite(effect.cookedValue)) return effect.cookedValue;
        return effect.sourceAttribute ? readEffective(effect.sourceAttribute, new Set(visiting).add(key)) : null;
      }
      if (effects.length) return null;
      const resolver = readBaseFormula.resolverFor(reference);
      if (/^attribute'weapon_ted_(?:homing|javelin|legs|combo|mirv|replicator|shooting)'$/.test(key) &&
          !composition.unresolved && resolver?.structtype.endsWith(".InventoryStatsContainerValueResolver'") &&
          ['Bool', 'Int'].includes(resolver.resolvedtype) &&
          !modifierInputs.some(effect => effect.attribute?.toLowerCase() === key)) {
        return 0;
      }
      if (resolver?.structtype.endsWith(".InventoryAugmentAttributeValueResolver'")) {
        const index = Number(resolver.augmentindex ?? 0);
        return readShieldAugment(resolver.augmenttag, index);
      }
      const chain = new Set(visiting).add(key);
      const resolved = readBaseFormula(reference, level, visiting,
        dependency => readEffective(dependency, chain),
        condition => readCondition(condition, dependency => readEffective(dependency, chain)));
      const value = Object.keys(resolved.dependencies || {}).some(dependency => primaryEffects.has(dependency)) ?
        null : resolved.candidate;
      if (!visiting.size) effectiveValues.set(key, value);
      return value;
  }
  const compositionIdentities = compositionParts.map(part =>
    cardIdentity(inventory, inheritance.composition(part), part, manufacturer).rarity);
  const sharedRarity = compositionIdentities.length > 1 &&
    compositionIdentities.every(value => value === compositionIdentities[0]) ? compositionIdentities[0] : null;
  const model = { type, level, headerKind, encodedHeaderValue: Number(header[5]), records, blocks, parts, decoded,
    identity: cardIdentity(inventory, composition, selectedComposition, manufacturer, rarity || sharedRarity),
    inventory: { chain: inventory.chain.map(entry => ({ key: entry.definition.inv, layer: entry.layer })),
      unresolved: inventory.unresolved },
    composition: { parents: composition.chain.map(entry => ({ key: entry.definition.inv_comp, layer: entry.layer })),
      candidates: compositionChoices, unresolved: composition.unresolved },
    aspects, modifierInputs, statScale, grenadeStatStep };
  const directPoolReferences = selectedComposition && records.length === 1 ?
    dropPools.get(`inv'${records[0].key}.${selectedComposition.inv_comp}'`.toLowerCase()) || [] : [];
  model.naturalDrop = {
      serialLevel: level,
      validAtSerialLevel: null,
      composition: selectedComposition?.inv_comp ?? null,
      legalCombinationCount: null,
      combinationLegality: 'unverified',
      naturalDropEligibility: 'unverified',
      weightedProbability: null,
      directPoolReferences: directPoolReferences.map(row => explainPoolMember(row, model.identity)),
      parentPoolReferences: traceDropPoolParents(dropPools, directPoolReferences)
        .map(row => explainPoolMember(row, model.identity)),
      ruleTrace: traceDropRules(inventory, composition, selectedComposition, dropCandidates,
        selectedEntries, type, rootIds, attribute => readBaseFormula(attribute, null).candidate),
      reason: inventory.unresolved ? 'The inventory definition could not be fully resolved.' :
        composition.unresolved ? 'The item composition could not be fully resolved.' :
          'Drop-generation rules have not been verified for this composition.',
  };
  const structuralProfile = structuralProfileIndex.get(structuralProfileKey(
    inventory.chain.at(-1)?.definition.inv, selectedComposition?.inv_comp));
  if (!inventory.unresolved && !composition.unresolved && structuralProfile &&
      installedBalanceIdentity().cookedFingerprint === structuralProfile.cookedFingerprint) {
    const { slots, baseTags, requiredTags, tagLimits, conditionalSlotMinimums } = structuralProfile;
    const options = { ordered: true, baseTags, requiredTags, tagLimits, conditionalSlotMinimums };
    const thresholds = [...new Set([0, ...slots.flatMap(slot =>
      slot.parts.map(part => part.minimumGameStage))])].sort((a, b) => a - b);
    const selectedParts = model.naturalDrop.ruleTrace.selectedParts.flatMap(part =>
      Array(part.copies).fill(part.key.toLowerCase()));
    const total = countPartCombinations(slots, { ...options, selectedParts });
    model.naturalDrop.combinationLegality = total.selectedLegal === true ? 'legal' :
      total.selectedLegal === false ? 'illegal' : 'unverified';
    model.naturalDrop.combinationViolations = total.violations;
    model.naturalDrop.legalCombinationCount = total.count;
    model.naturalDrop.stageCounts = thresholds.map(minimumGameStage => {
      const result = countPartCombinations(slots.map(slot => ({
        ...slot, parts: slot.parts.filter(part => part.minimumGameStage <= minimumGameStage),
      })), { ...options, selectedParts });
      return { minimumGameStage, count: result.count,
        selectedLegal: total.selectedLegal === true ? result.selectedLegal ?? null : total.selectedLegal ?? null };
    });
    if (level != null) model.naturalDrop.validAtSerialLevel =
      model.naturalDrop.stageCounts.findLast(row => row.minimumGameStage <= level)?.selectedLegal ?? null;
    model.naturalDrop.reason = 'Structural counts use installed candidate data and cross-checked Legit Builder slot rules.';
  }
  const economyInputs = [...inventory.chain, ...composition.chain].map(entry => ({
    key: entry.definition.inv || entry.definition.inv_comp, definition: entry.definition,
  })).concat(selectedEntries).flatMap(({ key, definition }) => ['monetaryvalue', 'monetaryvaluemodifier'].flatMap(field => {
    const input = definition[field];
    if (!input) return [];
    return [{ key, field, input, override: definition.bmonetaryvalueoverride === 'true' ||
      definition.bmonetaryvalueoverride === true,
      candidate: input.attribute ? readBaseFormula(input.attribute, level).candidate : null }];
  }));
  const grenadeStats = resolveGrenadeStats(model, readBaseFormula);
  const pendingDamage = grenadeStats.find(x=>x.field==='damage' && x.displayed==null && x.estimate==null);
  if (pendingDamage && grenade && level && compositionIndex===null && selected[0]?.inv_comp &&
      compositionParts.length>=3 && compositionParts.length<=7 && !inventory.unresolved &&
      parts.every(x=>x.candidates.length===1)) {
    const branches=compositionParts.map((_,i)=>evaluateItem(input,{compositionIndex:i}));
    if (branches.every(x=>!x.composition.unresolved && x.aspects.every(y=>!y.unresolved.length &&
        !y.value.structtype?.includes('GrenadeBehaviorAspect')))) {
      const estimate=branches[0].grenadeStats.find(x=>x.field==='damage')?.candidate;
      if (estimate>0 && estimate<100000) Object.assign(pendingDamage,{estimate,estimateReason:'Assumes the first composition supplies inherited grenade damage. All explicit parts are retained.'});
      // Display-only. Require a positive explicit base and a complete first branch.
      const cd = grenadeStats.find(x => x.field === 'cooldownSeconds' && x.displayed == null && x.estimate == null);
      const first = branches[0];
      const duration = first.grenadeStats.find(x => x.field === 'cooldownSeconds')?.candidate;
      const sources = first.modifierInputs.filter(x => x.attribute?.toLowerCase() === "attribute'gadget_cooldown'");
      const bases = sources.filter(x => x.operation === 'OverrideBaseValue');
      if (cd && Number.isFinite(duration) && duration > 0 && bases.length &&
          bases.every(x => x.cookedValue === bases[0].cookedValue) &&
          sources.every(x => ['OverrideBaseValue','ScaleMultiply'].includes(x.operation) &&
            Number.isFinite(x.cookedValue) && x.cookedValue > 0)) {
        Object.assign(cd, {estimate:Math.fround(duration), estimateReason:'Assumes the leading composition supplies inherited cooldown scaling. Explicit cooldown bases must agree.'});
      }
    }
  }
  // Evaluate direct kit inputs separately. Never feed a projection back into the resolver.
  const kitPreview = new Map();
  if (model.identity.type === 'repair_kit' && composition.unresolved === 'Multiple encoded compositions' &&
      !inventory.unresolved && selectedEntries.length===parts.length && aspects.every(a=>!a.unresolved.length)) {
    const rows = suffix => primaryEffects.get("attribute'repair_kit_"+suffix+"'") || [];
    const scaled = suffix => resolveRepkitScaledValue(rows(suffix),readBaseFormula.lookupTable,
      suffix==='health'?'PreAdd':'OverrideBaseValue');
    const fraction = suffix => resolveRepkitFraction(rows(suffix),readBaseFormula.lookupTable);
    kitPreview.set('Cooldown',scaled('cooldown'));
    const hp=scaled('health'), instant=fraction('health_instant_pct'), timed=fraction('health_over_time_pct');
    if (!fixedHealingSuppression(aspects) && hp>0 && Number.isFinite(instant)) {
      kitPreview.set('Instant Heal',hp*instant);
      if (Number.isFinite(timed)) {
        kitPreview.set('Healing',hp*(instant+timed));
        kitPreview.set('timed',hp*timed);
        kitPreview.set('duration',scaled('duration'));
      }
    }
  }
  if (model.identity.type === 'repair_kit' && completeContext && !composition.unresolved) {
    for (const key of ["attribute'repair_kit_health_instant_pct'", "attribute'repair_kit_health_over_time_pct'"]) {
      const value = resolveRepkitFraction(primaryEffects.get(key) || [], readBaseFormula.lookupTable);
      if (Number.isFinite(value)) calculatedAttributes.set(key, value);
    }
    for (const key of ["attribute'repair_kit_duration'", "attribute'repair_kit_cooldown'"]) {
      const value = resolveRepkitScaledValue(primaryEffects.get(key) || [], readBaseFormula.lookupTable);
      if (Number.isFinite(value)) calculatedAttributes.set(key, value);
    }
    const key = "attribute'repair_kit_health'";
    const suppression = fixedHealingSuppression(aspects);
    if (suppression) {
      model.fixedHealingSuppression = suppression;
      for (const stat of ['calc_ui_repair_kit_health_total', 'repair_kit_health_instant_value',
        'repair_kit_health_over_time_value']) calculatedAttributes.set("attribute'" + stat + "'", 0);
    }
    const health = resolveRepkitScaledValue(primaryEffects.get(key) || [], readBaseFormula.lookupTable, 'PreAdd');
    if (!suppression && Number.isFinite(health)) {
      calculatedAttributes.set(key, health);
      const instant = readEffective("attribute'repair_kit_health_instant_pct'");
      const overTime = readEffective("attribute'repair_kit_health_over_time_pct'");
      if ([instant, overTime].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
        calculatedAttributes.set("attribute'calc_ui_repair_kit_health_total'", health * (instant + overTime));
      }
    }
  }
  if (grenade && completeContext && !composition.unresolved) {
    const damage = grenadeStats.find(field => field.field === 'damage')?.candidate;
    if (Number.isFinite(damage)) calculatedAttributes.set("attribute'grenade_gadget_damage'", damage);
    const mirvCounts = new Set(aspects.flatMap(({ value }) => {
      const { behavior } = value;
      const count = behavior?.mirvcount;
      return behavior?.structtype?.endsWith(".GrenadeBehaviorDef_PayloadMirv'") &&
        count?.attribute?.toLowerCase() === "attribute'grenade_mirv_count'" &&
        count.datatablevalue?.datatable?.toLowerCase() === "gbx_ue_data_table'none'" &&
        (count.constant == null || (typeof count.constant === 'string' && count.constant.trim())) ?
          [count.constant == null ? null : Number(count.constant)] : [];
    }));
    // An explicit payload count supersedes the omitted base (Swarm).
    if (mirvCounts.delete(null) && !mirvCounts.size) mirvCounts.add(4);
    const mirvCount = mirvCounts.size === 1 ? mirvCounts.values().next().value : null;
    const additions = primaryEffects.get("attribute'grenade_mirv_count'") || [];
    if (Number.isInteger(mirvCount) && mirvCount > 0 &&
        additions.every(e => e.operation === 'PreAdd' && Number.isInteger(e.cookedValue))) {
      calculatedAttributes.set("attribute'grenade_mirv_count'", additions.reduce((sum,e)=>sum+e.cookedValue,mirvCount));
    }
  }
  const weaponContext = { ...model, rarity, manufacturer: manufacturer?.match(/^manufacturer'([^']+)'$/i)?.[1],
    inventoryStats: inventory.chain.at(-1)?.definition.stats };
  // Only weapon calculations consume the scoped operands. Keep all inspector sources.
  if (compositionChoices.length === 1 && (selected[0]?.foregrip || selected[0]?.barrel)) weaponContext.statScale = 1;
  const borg = new Map();
  for (const entry of selectedEntries) {
    const key = entry.key.toLowerCase();
    if (/^part_mag_(?:05_)?borg_(?:barrel_0[12]|clarity)$/.test(key))
      borg.set(key, (borg.get(key) || 0) + Number(entry.scope === type));
  }
  // For the two ordinary local Borg sources the first group owns comparison
  // modifiers, including repeats. A later duplicate cannot transfer ownership.
  const bParts = selectedEntries.map(e=>e.scope+':'+e.key.toLowerCase());
  const bMags = bParts.filter(x=>x.includes(':part_mag_')).join(',');
  const clearB = selectedEntries.length===parts.length && compositionChoices.length===1;
  const burstB = clearB && type==='20' && bParts[0]==='20:comp_05_legendary_raiden' &&
    bParts.includes('20:part_barrel_01_raiden') &&
    /^20:part_mag_05_borg,(?:2:part_mag_05_borg_barrel_01,20:part_mag_borg_barrel_0([12])(?:,20:part_mag_borg_barrel_0\1)?|2:part_mag_05_borg_barrel_01,2:part_mag_05_borg_barrel_01,20:part_mag_borg_barrel_0[12])$/.test(bMags);
  const repeatB = clearB && type==='9' && bParts[0]==='9:comp_05_legendary_tkswave' &&
    bParts.includes('8:part_barrel_01_bod') && bParts.includes('14:part_barrel_01_murder') &&
    bParts.includes('289:part_barrel_02_gammavoid') &&
    /^9:part_mag_01_b02,(?:18:part_mag_02,){3}(?:20:part_mag_borg_barrel_0([12]),20:part_mag_borg_barrel_0(?!\1)([12]),20:part_mag_borg_barrel_0\2|20:part_mag_borg_barrel_0([12]),(?:20:part_mag_borg_barrel_0\3,)?20:part_mag_borg_barrel_0(?!\3)[12])$/.test(bMags);
  if (burstB || (repeatB && arguments[1]?.repeatTrial)) {
    const winner=borg.keys().next().value;
    weaponContext.splitProbe=repeatB && /^9:part_mag_01_b02,(?:18:part_mag_02,){3}20:part_mag_borg_barrel_0([12]),20:part_mag_borg_barrel_0(?!\1)([12]),20:part_mag_borg_barrel_0\2$/.test(bMags);
    weaponContext.shortProbe=repeatB && !weaponContext.splitProbe;
    weaponContext.modifierInputs=modifierInputs.filter(e=>!borg.has(e.part.toLowerCase())||e.part.toLowerCase()===winner);
  } else if (borg.size === 2 && Math.min(...borg.values()) > 0 &&
      borg.has('part_mag_borg_barrel_01') && borg.has('part_mag_borg_barrel_02')) {
    const winner = selectedEntries.find(e => e.scope === type && borg.has(e.key.toLowerCase())).key.toLowerCase();
    weaponContext.modifierInputs = modifierInputs.filter(e => !borg.has(e.part.toLowerCase()) || e.part.toLowerCase() === winner);
  } else if (borg.size === 2 && Math.max(...borg.values()) > 0 && (Math.min(...borg.values()) === 0 || borg.has('part_mag_05_borg_clarity'))) {
    const [winner] = [...borg.keys()].sort((a,b) => borg.get(b)-borg.get(a) || Number(a.endsWith('_clarity'))-Number(b.endsWith('_clarity')));
    weaponContext.modifierInputs = modifierInputs.filter(e => !borg.has(e.part.toLowerCase()) || e.part.toLowerCase() === winner);
  }
  const weaponPrimaryCandidate = inventory.chain.some(entry => entry.definition.inv === 'Weapon') ?
    resolvePrimaryCandidate(weaponContext, readBaseFormula, { traceTiming, traceDamageVariants: traceWeaponNaming || compositionChoices.length === 1 }) : null;
  const evaluateWeaponPrefix = weaponPrimaryCandidate && completeContext && !composition.unresolved &&
    (traceWeaponNaming || compositionChoices.length === 1);
  if (evaluateWeaponPrefix) {
    const baselineContext = { ...weaponContext,
      aspects: aspects.map(aspect => ({ ...aspect, value: { ...aspect.value, statmodifiers: [] } })),
    };
    const compareModes = weaponPrimaryCandidate.inputs.competingPrimaryModes > 1;
    const overridesOnly = resolvePrimaryCandidate({ ...baselineContext,
      modifierInputs: weaponContext.modifierInputs.filter(effect => effect.operation === 'OverrideBaseValue'),
    }, readBaseFormula, { traceDamageVariants: compareModes });
    const operands = {
      Damage: candidate => candidate.damage,
      FireRate: candidate => candidate.fireRatePerSecond,
      ReloadSpeed: candidate => candidate.reloadSeconds,
      MagSize: candidate => candidate.inputs.magazineBase?.excludeFromNaming ? null : candidate.magazine,
      // The primary status multiplier also participates without a visible DoT banner.
      ElementalPower: candidate => candidate.elemental?.inputs.damageScale ?? candidate.statusDamageScale,
      // The displayed accuracy value is a score. Test the complementary loss term.
      Accuracy: candidate => Number.isFinite(candidate.accuracy) ? 1 - candidate.accuracy / 100 : null,
      // Test the multiplier relative to an unmodified critical hit, using the resolved additive bonus.
      CritDamage: candidate => Number.isFinite(candidate.criticalDamage) ? 1 + candidate.criticalDamage : null,
    };
    const ratiosAgainst = candidate => Object.fromEntries(Object.entries(operands).map(([name, read]) => {
      const effective = read(weaponPrimaryCandidate);
      const baseline = read(candidate);
      return [name, { effective, baseline, ratio: Number.isFinite(effective) && baseline > 0 ?
        effective / baseline : null }];
    }));
    const overrideRatios = ratiosAgainst(overridesOnly);
    // The comparison cycle already resolves removed reload to zero.
    if (weaponPrimaryCandidate.inputs.reloadRemoved && overridesOnly.inputs.baseReload > 0) {
      overrideRatios.ReloadSpeed = { effective: 0, baseline: overridesOnly.inputs.baseReload,
        ratio: 0, source: 'Removed reload versus positive base time' };
    }
    const reloadRatio = weaponPrimaryCandidate.inputs.invariantReloadRatio;
    if (overrideRatios.ReloadSpeed.ratio == null && overridesOnly.inputs.invariantReloadRatio === 1 &&
        Number.isFinite(reloadRatio) && reloadRatio >= 0) {
      overrideRatios.ReloadSpeed = { ratio: reloadRatio, source: 'Common reload multiplier across candidate bases' };
    }
    if (weaponPrimaryCandidate.zoomRatio > 0)
      overrideRatios.ADSProficiency = { ratio: weaponPrimaryCandidate.zoomRatio, source: 'Primary zoom duration scales' };
    if (weaponPrimaryCandidate.usesHeatMagazine && overridesOnly.heatMagRatio === 1 &&
        weaponPrimaryCandidate.heatMagRatio > 0 && overrideRatios.MagSize.ratio == null) {
      overrideRatios.MagSize = { ratio: weaponPrimaryCandidate.heatMagRatio, source: 'Proportional heat magazine modifiers' };
    }
    // A tied firing mode can still yield an invariant naming ratio.
    const variants = weaponPrimaryCandidate.inputs.damageVariants;
    const bases = overridesOnly.inputs.damageVariants;
    if (compareModes && variants && bases?.length === variants.length) {
      for (const [operand, key] of [['Damage', 'damage'], ['FireRate', 'fireRate']]) {
        if (overrideRatios[operand].ratio != null) continue;
        const ratios = variants.map(({part, tag, [key]: value}, i) => {
          const base = bases[i];
          return part === base.part && tag === base.tag && Number.isFinite(value) && Number.isFinite(base[key]) && base[key] > 0 ?
            value / base[key] : null;
        });
        if (ratios.every(r => Number.isFinite(r) && Math.fround(r) === Math.fround(ratios[0]))) {
          overrideRatios[operand] = { ratio: Math.fround(ratios[0]), modeRatios: ratios };
        } else if (ratios.every(r => Number.isFinite(Math.fround(r)) && r !== null)) {
          overrideRatios[operand] = { ratio: null, modeRatios: ratios.map(Math.fround) };
        }
      }
    }
    if (traceWeaponNaming) {
      weaponPrimaryCandidate.namingPointRatios =
        ratiosAgainst(resolvePrimaryCandidate(baselineContext, readBaseFormula));
      weaponPrimaryCandidate.namingOverrideRatios = overrideRatios;
      const elementalOperands = {
        statusScale: candidate => candidate.primaryCryo ? candidate.statusDamageScale :
          candidate.elemental?.inputs.damageScale,
        statusChance: candidate => candidate.elemental?.chancePercent,
        combined: candidate => Number.isFinite(candidate.elemental?.chancePercent) ?
          candidate.elemental.inputs.damageScale * candidate.elemental.chancePercent : null,
        cryo: candidate => candidate.cryoEfficiency,
      };
      weaponPrimaryCandidate.namingElementalTrials = Object.fromEntries(
        Object.entries(elementalOperands).map(([name, read]) => {
          const effective = read(weaponPrimaryCandidate);
          const baseline = read(overridesOnly);
          return [name, Number.isFinite(effective) && baseline > 0 ? effective / baseline : null];
        }));
    }
    const strategy = inventory.chain.map(({ definition }) => definition.namingstrategydef).filter(Boolean).at(-1);
    const prefixTrace = {};
    if (traceWeaponNaming) {
      const trials = weaponPrimaryCandidate.namingElementalTrials;
      prefixTrace.strategy = strategy;
      prefixTrace.elementalCandidates = Object.fromEntries(Object.entries(trials).map(([key, ratio]) =>
        [key, resolveStatPrefixCandidate(strategy, { ...overrideRatios, ElementalPower: { ratio } })?.text ?? null]));
    }
    weaponPrimaryCandidate.tierPrefix = resolveStatPrefixCandidate(strategy, overrideRatios);
    const exactRatios = Object.fromEntries(Object.entries(overrideRatios).map(([key, value]) =>
      [key, value?.ratio == null ? {ratio: null} : value]));
    weaponPrimaryCandidate.statPrefixCandidate =
      resolveStatPrefixCandidate(strategy, exactRatios, prefixTrace);
    if (prefixTrace) weaponPrimaryCandidate.statPrefixTrace = prefixTrace;
  }
  const alternateModeTrace = weaponPrimaryCandidate ?
    traceAlternateMode(aspects, modifierInputs, level, readBaseFormula, weaponPrimaryCandidate) : null;
  const status = weaponPrimaryCandidate?.secondaryStatusInputs;
  if (status && weaponPrimaryCandidate.secondaryDamagePerSecond === null && !status.hasStatusPoints &&
      /^Underbarrel_(Rcokets|Rockets|Grenade|Blowback|Multitaser|Taser|Railgun)$/i.test(alternateModeTrace?.tag || '') &&
      status.scalar > 0 && status.interval > 0 &&
      [status.damageScale, alternateModeTrace.withPointsCandidate].every(Number.isFinite)) {
    weaponPrimaryCandidate.secondaryDamagePerSecond =
      alternateModeTrace.withPointsCandidate * status.damageScale * status.scalar / status.interval;
  }
  const weaponFields = weaponProperties(weaponPrimaryCandidate, model);
  // Run a display-only projection. Do not give the item an inferred rarity.
  if (model.inventory.chain.some(e=>e.key==='TOR_SG') && composition.unresolved==='No encoded composition' &&
      !inventory.unresolved && parts.every(p=>p.candidates.length===1) && aspects.every(a=>!a.unresolved.length)) {
    const source=e=>/^part_mag_(?:05_)?borg_barrel_0[12]$/i.test(e.part) && ((e.useModeMask??1)&1) &&
      /^attribute'weapon_(damage|fire_rate)'$/i.test(e.attribute) && e.proposed?.datatable && e.proposed.rowname ?
      e.proposed.datatable+'|'+e.proposed.rowname:null;
    const groups=new Set(modifierInputs.map(source).filter(Boolean));
    const lead=aspects.find(({value:v})=>v.usemodetag==='barrel' && v.behavior?.firerate && ((v.usemodebitmask??1)&1));
    const winner=groups.values().next().value;
    if(lead && groups.size>1 && !lead.value.bremovefromusemodes && !parts.some(p=>p.scope==model.type && /borg_barrel/i.test(p.candidates[0].key))) {
      const t=resolvePrimaryCandidate({...weaponContext,statScale:1,
        modifierInputs:modifierInputs.filter(e=>!source(e)||source(e)===winner)},readBaseFormula,{selectedMode:lead,displayTie:true});
      if(t.projectiles===1 && t.trialDps>0 && t.damage>0 && t.fireRatePerSecond>0)
        for(const [label,estimate] of [['Damage',t.damage],['DPS',t.trialDps],['Reload',t.displayReloadSeconds],['Fire rate',t.fireRatePerSecond]]){
          const field=weaponFields.find(x=>x.label===label);
          if(field?.resolution==='unresolved' && Number.isFinite(estimate) && estimate>0)
            Object.assign(field,{resolution:'estimated',estimate,assumption:'No composition is encoded. Assumes neutral rarity, the first barrel and the first imported Borg magazine source for damage and cadence.',
              display:'≈'+(label==='Reload'?estimate.toFixed(1)+'s':label==='Fire rate'?estimate.toFixed(1)+'/s':Math.round(estimate).toLocaleString('en-US'))});
        }
    }
  }
  const neutralLead=model.inventory.chain.some(e=>e.key==='BOR_SM') &&
    aspects.find(({value:v})=>v.behavior?.firerate && ((v.usemodebitmask??1)&1) && v.usemodetag==='barrel' && ![true,'true'].includes(v.bremovefromusemodes));
  if (weaponPrimaryCandidate && (neutralLead || model.inventory.chain.some(e=>e.key==='MAL_SM')) &&
      composition.unresolved==='No encoded composition' && !inventory.unresolved &&
      parts.every(p=>p.candidates.length===1) && aspects.every(a=>!a.unresolved.length) &&
      (neutralLead || weaponPrimaryCandidate.inputs.rateCandidates?.length===1)) {
    const projected=resolvePrimaryCandidate({...weaponContext,statScale:1},readBaseFormula,
      neutralLead?{selectedMode:neutralLead,displayTie:true}:{});


    const fields=weaponProperties(projected,{...model,composition:{...model.composition,unresolved:null}});
    for(const [label,value] of [['Reload',projected.neutralReload],['DPS',projected.neutralCycle]]){
      const field=weaponFields.find(p=>p.label===label);
      if(field?.resolution==='unresolved' && Number.isFinite(value) && value>0)
        Object.assign(field,{estimate:value,resolution:'estimated',
          display:'≈'+(label==='Reload'?value.toFixed(1)+'s':Math.round(value).toLocaleString('en-US')),
          assumption:neutralLead?'No composition is encoded. Assumes neutral rarity scaling, the first primary barrel and final magazine reload timing.':'Assumes neutral rarity scaling and the final magazine reload override. DPS includes reload and the selected mode timing.'});
    }
    for(const p of fields){
      if(!['Damage','Accuracy' ,'Fire rate','Magazine','Critical damage'].includes(p.label) ||
         p.resolution!=='resolved' || !Number.isFinite(p.value))continue;
      const slot=weaponFields.findIndex(x=>x.label===p.label || (p.label==='Magazine' && x.label==='Shots to overheat'));
      if(slot>=0 && weaponFields[slot].resolution!=='unresolved')continue;
      const field={label:p.label,value:null,status:'unresolved',resolution:'estimated',estimate:p.value,
        display:'≈'+p.display,assumption:neutralLead?'No composition is encoded. Assumes neutral rarity scaling, the first primary barrel and final magazine reload timing.':'No composition is encoded. Assumes neutral rarity scaling for the single primary mode.',source:'Installed balance calculation'};
      if(slot>=0)weaponFields[slot]=field;
      else if(p.label==='Critical damage')weaponFields.push(field);
    }
  }
  if (completeContext && !composition.unresolved && model.identity?.type==='weapon_ps') {
    const lead=aspects.find(({value:v})=>v.usemodetag==='barrel' && v.behavior?.damage && ((v.usemodebitmask??1)&1));
    const b=lead?.value.behavior;
    if (lead?.part==='part_body' && !b.firerate && b.lightprojectile && b.aidamagescale &&
        b.structtype?.endsWith(".WeaponBehaviorDef_FireProjectile'") && !lead.value.bremovefromusemodes) {
      const selectedMode={...lead,aiProjection:true,value:{...lead.value,behavior:{...b,firerate:{constant:'2.5'}}}};
      const t=resolvePrimaryCandidate(weaponContext,readBaseFormula,{selectedMode,displayTie:true});
      if (t.inputs.neutralAiScale && t.projectiles===1 && t.damage>0 && t.fireRatePerSecond>0 && t.trialDps>0) {
        for(const [label,estimate] of [['Damage',t.damage],['Fire rate',t.fireRatePerSecond],['DPS',t.trialDps]]) {
          const field=weaponFields.find(x=>x.label===label);
          if(field?.resolution==='unresolved' && Number.isFinite(estimate))
            Object.assign(field,{resolution:'estimated',estimate,assumption:'Assumes the leading AI projectile uses neutral damage scaling and a 2.5/s base rate before modifiers. Both fields are omitted in the installed data.',
              display:'≈'+(label==='Fire rate'?estimate.toFixed(1)+'/s':Math.round(estimate).toLocaleString('en-US'))});
        }
      }
    }
  }
  const ice=weaponFields.find(p=>p.label==='Secondary Cryo efficiency');
  const iceTrial=weaponPrimaryCandidate?.secondaryCryoTrial;
  if (ice?.resolution==='unresolved' && completeContext && !composition.unresolved && iceTrial>0 && Number.isFinite(Math.fround(iceTrial*100)))
    Object.assign(ice,{estimate:iceTrial,resolution:'estimated',display:'≈'+Math.round(Math.fround(iceTrial*100)).toLocaleString('en-US')+'% Cryo Efficiency',
      assumption:'Uses shared Cryo modifiers and secondary points. Template precedence may differ.'});
  const altField = weaponFields.find(p=>p.label==='Secondary elemental damage');
  if (altField?.resolution==='unresolved' && completeContext && !composition.unresolved &&
      status?.alternateStatusFactor>0 && status.interval>0 && status.scalar>0 && status.damageScale>0 && alternateModeTrace?.withPointsCandidate>0) {
    const first=aspects.find(({value:v})=>v.behavior?.damage && (Number(v.usemodebitmask)&3)===2)?.value.usemodetag;
    const estimate=alternateModeTrace.withPointsCandidate*status.damageScale*status.scalar/status.interval*status.alternateStatusFactor;
    if (/^Underbarrel_/i.test(first||'') && first===alternateModeTrace.tag && Number.isFinite(estimate))
      Object.assign(altField,{estimate,resolution:'estimated',display:'≈'+Math.round(estimate).toLocaleString('en-US')+' DMG/s',
        assumption:'Uses the leading alternate mode with shared elemental points. Mixed firing modes may change the hit.'});
  }
  if (altField?.resolution==='unresolved' && completeContext && !composition.unresolved &&
      status && (!status.hasStatusPoints || status.alternateStatusFactor>0) && status.interval>0 && status.scalar>0 && status.damageScale>0) {
    const mirv = status.hasStatusPoints;
    const barrels=aspects.filter(({value:v})=>v.behavior?.damage && (Number(v.usemodebitmask)&3)===2 &&
      v.usemodetag===(mirv?'Underbarrel_MirvGrenade':'barrel') && ![true,'true'].includes(v.bremovefromusemodes));
    if ((mirv ? barrels.length>0 && barrels.every(a=>a.value.behavior.damage.attribute===barrels[0].value.behavior.damage.attribute) : barrels.length===1) && aspects.find(({value:v})=>v.behavior?.damage && (Number(v.usemodebitmask)&3)===2)===barrels[0]) {
      const secondary=resolvePrimaryCandidate({...weaponContext,
        modifierInputs:modifierInputs.filter(e=>((e.useModeMask??3)&2)).map(e=>({...e,useModeMask:3})),
        aspects:aspects.filter(a=>((a.value.usemodebitmask??3)&2)).map(a=>({...a,value:{...a.value,usemodebitmask:3}}))
      },readBaseFormula,{selectedMode:barrels[0]});
      const estimate=(mirv ? secondary?.inputs?.damageCandidate*status.alternateStatusFactor : secondary?.damage)*status.damageScale*status.scalar/status.interval;
      if (estimate>0 && Number.isFinite(estimate)) Object.assign(altField,{estimate,resolution:'estimated',
        display:'≈'+Math.round(estimate).toLocaleString('en-US')+' DMG/s',assumption:mirv?'Uses the leading MIRV damage reference with alternate modifiers and shared elemental points. Competing modes may differ.':'Uses the dedicated alternate barrel with secondary modifiers and status scaling. Mixed firing modes may change the hit.'});
    }
  }
  if (altField?.resolution==='unresolved' && completeContext && !composition.unresolved &&
      status && !status.hasStatusPoints && status.interval>0 && status.scalar>0 && status.damageScale>0 &&
      alternateModeTrace?.withPointsCandidate>0 &&
      !aspects.some(({value:v})=>v.behavior?.damage && (Number(v.usemodebitmask)&3)===2 &&
        !/^underbarrel/i.test(v.usemodetag||''))) {
    const estimate=alternateModeTrace.withPointsCandidate*status.damageScale*status.scalar/status.interval;
    if(Number.isFinite(estimate)) Object.assign(altField,{estimate,resolution:'estimated',
      display:'≈'+Math.round(estimate).toLocaleString('en-US')+' DMG/s',assumption:'Uses the sole alternate damage source and installed status scaling. Shared firing modes may change the hit.'});
  }
  if (altField?.resolution==='unresolved' && completeContext && !composition.unresolved &&
      status && !status.hasStatusPoints && status.interval>0 && status.scalar>0 && status.damageScale>0) {
    const modes=aspects.filter(({value:v})=>v.behavior?.damage && (Number(v.usemodebitmask)&3)===2 &&
      ![true,'true'].includes(v.bremovefromusemodes));
    const leader=modes.find(a=>a.value.selectionpriority==='High');
    if (modes.length>=2 && leader && /^(?:barrel|Underbarrel_(?:Rockets|Rcokets|Taser|MirvGrenade))$/i.test(leader.value.usemodetag) &&
        modes.every(a=>['Default','Low','Medium','High'].includes(a.value.selectionpriority??'Default'))) {
      const secondary=resolvePrimaryCandidate({...weaponContext,
        modifierInputs:modifierInputs.filter(e=>((e.useModeMask??3)&2)).map(e=>({...e,useModeMask:3})),
        aspects:aspects.filter(a=>((a.value.usemodebitmask??3)&2)).map(a=>({...a,value:{...a.value,usemodebitmask:3}}))
      },readBaseFormula,{selectedMode:leader});
      const estimate=secondary?.inputs?.damageCandidate*status.damageScale*status.scalar/status.interval;
      if (estimate>0 && Number.isFinite(estimate)) Object.assign(altField,{estimate,resolution:'estimated',
        display:'≈'+Math.round(estimate).toLocaleString('en-US')+' DMG/s',assumption:'Uses the first high-priority alternate damage source and secondary modifiers. Competing modes may differ.'});
    }
  }
  if (weaponPrimaryCandidate && completeContext && !composition.unresolved) {
    const { projectiles, magazine, shotCost, shotsToOverheat } = weaponPrimaryCandidate;
    // Use the validated single tap for comparison expressions only. The
    // loaded projectile count is a separate operand and can remain unknown.
    const {orderTap, orderSingleDisplay} = weaponPrimaryCandidate.inputs;
    if (orderTap && orderSingleDisplay && projectiles == null) {
      calculatedAttributes.set("attribute'weapon_compare_projectiles_per_shot'", 1);
    }
    for (const [attribute, value] of Object.entries({
      weapon_projectile_per_shot: projectiles, weapon_max_loaded_ammo: magazine,
      weapon_shot_cost: shotCost, weapon_shots_to_overheat: shotsToOverheat,
    })) {
      if (Number.isFinite(value)) calculatedAttributes.set(`attribute'${attribute}'`, value);
    }
    for (const reference of ["attribute'weapon_ui_calc_elemental_dps_scalar'",
      "attribute'weapon_ui_calc_elemental_dps_scalar_mode02'"]) {
      const resolver = readBaseFormula.resolverFor(reference);
      if (resolver?.structtype !== "Asset'/Script/OakGame.OakStatusEffectApplicationDefaultsValueResolver'" ||
          ![true, 'true'].includes(resolver.bresolveelementfromcontext)) continue;
      const index = Number(resolver.index ?? 0);
      const damageType = [weaponPrimaryCandidate.primaryDamageType, weaponPrimaryCandidate.secondaryDamageType][index];
      const rowname = damageType?.match(/^damagetype'(cryo|fire|shock|corrosive|radiation)'$/i)?.[1];
      const cell = rowname ? readBaseFormula.tableCell({
        datatable: resolver.datatable, rowname, columnname: resolver.property,
      }) : null;
      const raw = cell?.value ?? cell;
      const value = typeof raw === 'string' && raw.trim() ? Number(raw) : null;
      if (Number.isFinite(value)) calculatedAttributes.set(reference, value);
    }
    effectiveValues.clear();
  }
  const operationEvidence = new Map();
  const shieldFields = shieldProperties(model, readBaseFormula.tableValue, reference => readEffective(reference), operationEvidence);
  for (const [attribute, label] of [['shield_capacity', 'Capacity'], ['shield_regen_rate', 'Recharge rate'],
    ['shield_regen_delay', 'Recharge delay'], ['shield_segments', 'Armor segments']]) {
    const field = shieldFields.find(row => row.label === label);
    if (field?.status === 'calculated' && Number.isFinite(field.value))
      calculatedAttributes.set(`attribute'${attribute}'`, field.value);
  }
  // Keep projected operands out of calculated attributes and effect descriptions.
  if (shieldFields.some(f => ['Capacity','Recharge rate','Recharge delay'].includes(f.label) && f.value === null)) {
    const largeArmor=inventory.chain.some(d=>d.definition.inv?.toLowerCase()==='armor_shield') &&
      ['primary','secondary'].every(slot=>aspects.filter(a=>a.value.augment?.tag && a.part.endsWith('_'+slot)).length>128);
    const counts=['primary','secondary'].map(slot=>aspects.filter(a=>a.value.augment?.tag==='unv_capacity' && a.part.endsWith('_'+slot)).length);
    const energySlots=['primary','secondary'].map(slot=>aspects.filter(a=>a.value.augment?.tag && a.part.endsWith('_'+slot)));
    const largeEnergy=inventory.chain.some(d=>d.definition.inv?.toLowerCase()==='energy_shield') &&
      energySlots.some(list=>list.length>128) && energySlots.every(list=>list.some(a=>a.value.augment.tag==='unv_turtle'));
    // The paired lookup sees only the leading entries of the wrapped slot count.
    const missesPair=tag=>largeEnergy && energySlots.some(list=>{
      const n=list.length%256;
      return n>128 || !list.slice(0,n).some(a=>a.value.augment.tag===tag);
    });
    const overflow=largeArmor && counts[0]>2 && counts[0]===counts[1];
    const projected = shieldProperties(model, readBaseFormula.tableValue, ref => {
      const resolver = readBaseFormula.resolverFor(ref);
      return resolver?.structtype?.endsWith(".InventoryAugmentAttributeValueResolver'") ?
        readShieldAugment(resolver.augmenttag, Number(resolver.augmentindex ?? 0), true,
          (overflow || missesPair(resolver.augmenttag)) && ['unv_capacity','unv_turtle'].includes(resolver.augmenttag), largeEnergy && resolver.augmenttag==='unv_capacity' && counts[0]===counts[1]) : readEffective(ref);
    }, new Map(), true, overflow, largeEnergy);
    for (const field of shieldFields) {
      if (field.value !== null || !['Capacity','Recharge rate','Recharge delay'].includes(field.label)) continue;
      const row = projected.find(r => r.label === field.label);
      if (Number.isFinite(row?.value)) Object.assign(field, { display:'≈'+(row.display),
        resolution:'estimated', estimate:row.value, assumption:largeEnergy && field.label==='Capacity'?'Estimates paired Capacity and Turtle using ordered augment slots and a wrapping count. Mixed effects may differ.':overflow?'Both augment slots exceed 128 entries. Uses secondary scaling for paired Capacity and Turtle, counting each Capacity pair once.':'Uses repeated shield augments, counting combined capacity pairs once and excluding imported recharge bonuses. Stack behavior remains uncertain.' });
    }
  }
  if (shieldFields.length) effectiveValues.clear();
  if (completeContext && !composition.unresolved && inventory.chain.some(entry =>
    ['energy_shield', 'armor_shield'].includes(entry.definition.inv?.toLowerCase()))) {
    const elements = aspects.filter(({ value }) =>
      value.structtype?.endsWith(".DamageTypeAspect'") &&
      /^damagetype'(shock|fire|corrosive|radiation|cryo)'$/i.test(value.damagetype));
    const special = aspects.some(({ value }) => value.uistatstoinclude?.some(ref =>
      ref.toLowerCase() === "ui_stat'uistat_shield_element_resist_momento'"));
    const source = special ? "attribute'ui_attr_momento_element_resist'" :
      "attribute'shield_elemental_damage_reduction'";
    const overrides=primaryEffects.get(source)||[];
    const shared=overrides[0]?.cookedValue;
    if(!special && elements.length>1 && overrides.length===elements.length && Number.isFinite(shared) && shared<0 &&
       overrides.every(e=>e.operation==='OverrideBaseValue' && e.cookedValue===shared && !e.reasons?.length)){
      shieldFields.push({label:'Elemental resistance',element:elements[0].value.damagetype.split("'")[1],
        display:'≈+'+Math.round(-100*shared)+'% Resist',source,value:null,estimate:-100*shared,
        status:'unresolved',resolution:'estimated',assumption:'Identical shield resistance overrides. The first damage type is the estimated banner element.'});
    }
    const resistance = elements.length === 1 ? readEffective(source) : null;
    if (Number.isFinite(resistance) && resistance < 0) {
      const element = elements[0].value.damagetype.split("'")[1];
      shieldFields.push({ label: 'Elemental resistance', value: -100 * resistance, element,
        display: `+${Math.round(-100 * resistance)}% Resist`, status: 'calculated', source });
    }
  }
  const propertyBindings = new Map([
    ["attribute'weapon_damage'", weaponPrimaryCandidate?.orderedDisplay ? null : weaponFields.find(field => field.label === 'Damage')?.value],
    ["attribute'impact_contribution_scalar'", weaponFields.find(field => field.label === 'Cryo efficiency')?.value],
    ["attribute'weapon_max_loaded_ammo'", weaponFields.find(field => field.label === 'Magazine')?.value],
    ["attribute'shield_capacity'", shieldFields.find(field => field.label === 'Capacity')?.value],
    ["attribute'shield_regen_rate'", shieldFields.find(field => field.label === 'Recharge rate')?.value],
    ...(model.identity.type === 'repair_kit' && !composition.unresolved ?
      [["attribute'repair_kit_max_charges'", readEffective("attribute'repair_kit_max_charges'")]] : []),
    ...Object.entries({ damage: 'grenade_gadget_damage', radiusCm: 'grenade_gadget_radius',
      cooldownSeconds: 'gadget_cooldown', charges: 'grenade_gadget_max_number_of_charges' })
      .map(([field, attribute]) => [`attribute'${attribute}'`, grenadeStats.find(stat => stat.field === field)?.candidate]),
  ]);
  const inventoryStats = inventory.unresolved ? [] :
    inventory.chain.flatMap(({ definition }) => definition.uistats || []);
  const classModPassives = model.identity.type === 'classmod' ?
    resolveClassModPassives(aspects, skillNodes, skillPresentation) : null;
  const classModNamingRows = aspects.filter(({ value, unresolved }) => !unresolved.length &&
    value.titlepartlist?.length && value.datatablerowname).map(({ value }) => value.datatablerowname.toLowerCase());
  const classModNaming = classModPassives && completeContext && (!composition.unresolved || composition.unresolved === "Multiple encoded compositions") && classModNamingRows.length >= 1 && classModNamingRows.length <= 1024 ?
    { strategy: inventory.chain.map(({ definition }) => definition.namingstrategydef).filter(Boolean).at(-1),
      mixed: !!composition.unresolved, row: classModNamingRows[0], bodyRefs: aspects.filter(a => a.value.titlepartlist?.length && a.value.datatablerowname)
        .map(a => a.unresolved.length || a.value.titlepartlist.length !== 1 ? null : a.value.titlepartlist[0]), passives: classModPassives, skillNodes } : null;
  if (completeContext && !composition.unresolved && weaponPrimaryCandidate?.inputs.primaryMode &&
      model.identity.manufacturer === 'Torgue' && !modifierInputs.some(e => /weapon_part_underbarrel_value/i.test(e.attribute)) &&
      !selectedEntries.some(p => /underbarrel/i.test(p.key)) &&
      aspects.some(a => a.value.usemodebitmask === '2' && a.value.usemodetag === 'barrel')) {
    naming.secondaryBarrelWithoutUnderbarrel = true;
  }
  if (naming?.manufacturer === "manufacturer'daedalus'" &&
      selectedEntries.some(e => /^part_mag_(?:05_)?borg_barrel_0[12]$/i.test(e.key)) &&
      selectedEntries.every(e => !/^part_mag_/i.test(e.key) || /^part_mag_(?:05_)?borg_barrel_0[12]$/i.test(e.key)))
    naming.tags.add('borg_mag');
  const presentation = resolveText([...selected, { uistats: inventoryStats }], grenade ? naming : null,
    inventory.chain.some(entry => entry.definition.inv === 'Weapon') ? naming : null, level, aspects,
    (reference, purpose) => {
      // Identical payload duration overrides agree irrespective of application order.
      if(purpose==='display-duration' && completeContext){
        const entries=primaryEffects.get(reference.toLowerCase())||[],v=entries[0]?.cookedValue;
        return entries.length>1 && Number.isFinite(v) && v>0 && entries.every(e=>e.operation==='OverrideBaseValue' &&
          !e.sourceAttribute && !e.reasons?.length && e.cookedValue===v) ? v : null;
      }
      // Grasp reads a Replicator count. Without a base, even repeated bonuses display zero.
      // Keep this interpretation out of predicates and gameplay calculations.
      if (purpose === 'display-count' && reference.toLowerCase() === "attribute'weapon_ted_replicator'" && completeContext) {
        const entries = primaryEffects.get(reference.toLowerCase()) || [];
        const bonuses = entries.filter(e => e.operation === null && !e.sourceAttribute &&
          e.part?.toLowerCase() === 'part_barrel_02_rubysgrasp' && Number.isSafeInteger(e.cookedValue) && e.cookedValue > 0);
        const bases = entries.filter(e => e.operation === 'OverrideBaseValue' && !e.sourceAttribute && e.cookedValue === 1);
        if (bonuses.length && bonuses.length === entries.length) return 0;
        if (entries.length === 2 && bases.length === 1 && bonuses.length === 1)
          return bases[0].cookedValue + bonuses[0].cookedValue;
      }
      // A direct health argument reads the scaled pool before the instant/over-time split.
      if (reference.toLowerCase() === "attribute'repair_kit_health'") {
        return calculatedAttributes.get(reference.toLowerCase()) ?? null;
      }
      // Bind formula operands after the primary card values are finalized.
      // Re-entering the base reader alone loses the selected damage modifiers.
      const resolver = readBaseFormula.resolverFor(reference);
      if (completeContext && !composition.unresolved && !primaryEffects.has(reference.toLowerCase()) &&
          resolver?.structtype?.endsWith(".BalanceFormulaValueResolver'") &&
          Object.values(resolver).some(input => input?.attribute?.toLowerCase() === "attribute'weapon_damage'")) {
        const key = reference.toLowerCase();
        return readBaseFormula(reference, level, new Set(), dependency =>
          dependency.toLowerCase() === "attribute'weapon_damage'" ?
            propertyBindings.get(dependency.toLowerCase()) ?? null :
            readEffective(dependency, new Set([key]))).candidate;
      }
      return readEffective(reference);
    }, (reference, mode) => {
      if (mode === 1) {
        if (!completeContext || composition.unresolved) return null;
        const attribute = reference.toLowerCase();
        if (attribute === "attribute'impact_contribution_scalar'") {
          return weaponFields.find(field => field.label === 'Secondary Cryo efficiency')?.value ?? null;
        }
        if (attribute === "attribute'weapon_projectile_per_shot'") return alternateModeTrace?.projectileCount ?? null;
        // A direct reference to the alternate behavior's source requests
        // the unmodified formula, unlike the effective weapon_damage property.
        if (typeof alternateModeTrace?.source === 'string' &&
            alternateModeTrace.source.toLowerCase() === attribute &&
            !modifierInputs.some(e => e.attribute?.toLowerCase() === attribute)) {
          return alternateModeTrace.base;
        }
        const formula = readBaseFormula.resolverFor(reference);
        if (alternateModeTrace?.tag === 'Underbarrel_KillDrone' &&
            formula?.structtype?.endsWith(".BalanceFormulaValueResolver'") &&
            formula.multiplier?.attribute?.toLowerCase() === "attribute'weapon_damage'" &&
            Number(formula.level?.constant) === 1 && Number(formula.power?.constant) === 1 &&
            !formula.scalar && !formula.offset && Number.isFinite(alternateModeTrace.withPointsCandidate) &&
            Number.isFinite(Number(formula.multiplier.postscale))) {
          return Math.fround(alternateModeTrace.withPointsCandidate * Number(formula.multiplier.postscale));
        }
        // Spread launchers use the same damage path when their projectile count also resolves.
        return attribute === "attribute'weapon_damage'" &&
          (/^Underbarrel_(Rcokets|Rockets?|EnergyBurst|Airstrike|Seeker|BuffDrone|Mine|Beam_Tosser|Taser|SwarmGrenade|Knife|Blowback|SpaceLaser|KillDrone)$/i.test(alternateModeTrace?.tag || '') ||
            (/^Underbarrel_(Shotgun|Shrapnel)$/i.test(alternateModeTrace?.tag || '') &&
              alternateModeTrace.projectileCount > 1) ||
            (alternateModeTrace?.tag === 'Underbarrel_Grenade' &&
              (alternateModeTrace.projectileBase === null || alternateModeTrace.projectileCount > 1))) ?
          alternateModeTrace.withPointsCandidate : null;
      }
      const candidate = propertyBindings.get(reference.toLowerCase());
      return completeContext && Number.isFinite(candidate) ? candidate : null;
    }, (tag, index) => {
      // The extra segment is already counted by the PostAdd modifier.
      // Read its explicit magnitude for UI text only, never add it again.
      if (tag === 'ra_armor_segment' && index === 0 && completeContext && !composition.unresolved) {
        const selected = aspects.filter(({ value }) => value.augment?.tag === tag);
        const entries = modifierInputs.filter(effect => selected.length === 1 &&
          effect.part === selected[0].part && effect.operation === 'PostAdd' &&
          effect.attribute === "attribute'shield_segments'" &&
          effect.explicit?.datatable === "gbx_ue_data_table'Shield_Augment_Armor'" &&
          effect.explicit.rowname === 'ArmorExtraSegment');
        if (entries.length === 1 && Number.isFinite(entries[0].cookedValue)) return entries[0].cookedValue;
      }
      return readShieldAugment(tag, index);
    }, completeContext && !composition.unresolved &&
      inventory.chain.map(({ definition }) => definition.namingstrategydef).filter(Boolean).at(-1)?.toLowerCase() ===
        "inv_name_strategy'shieldnamestrat'", reference => {
      if (!grenade || !completeContext || composition.unresolved) return null;
      if (/^attribute'grenade_(gadget_homing_turn|shooting_projectile)_speed_scale'$/i.test(reference)) {
        const mods = aspects.flatMap(a => a.value.attributeeffects || []).filter(e =>
          e.attributetomodify?.toLowerCase() === reference.toLowerCase() && !e.modifiertype);
        const raw = mods[0]?.modifiervalue;
        if (mods.length !== 1 || !(Number(raw?.postscale) < 0) ||
            raw.datatablevalue?.datatable?.toLowerCase() !== "gbx_ue_data_table'grenademod_stats'") return null;
        const step = readBaseFormula.tableValue(raw.datatablevalue);
        return Number.isFinite(step) ? step * Number(raw.postscale) : null;
      }
      const definition = {
        gadget_cooldown: ['cooldown', 'Cooldown', -1],
        grenade_gadget_damage: ['damage', 'Damage', 1],
        grenade_gadget_radius: ['splash_radius', 'Radius', 1],
        grenade_gadget_force: ['force', 'Force', 1],
        grenade_gadget_crit_chance: ['critical_chance', 'CritChance', 1],
        grenade_gadget_transfusion_percent: ['transfusion', 'Transfusion', 1],
        grenade_damage_modifier_base_status_effect_chance: ['elemental_power', 'StatusChance', 1],
        grenade_damage_modifier_base_status_effect_damage: ['elemental_power', 'StatusDamage', 1],
      }[reference.toLowerCase().match(/^attribute'(\w+)'$/)?.[1]];
      if (!definition) return null;
      const [tag, rowname, direction] = definition;
      const step = grenadeStep(model, readBaseFormula, rowname);
      const scale = ['Damage','Radius'].includes(rowname) && Number.isFinite(statScale) ? Math.fround(statScale) : statScale;
      return grenadeStatDelta(aspects, tag, step, scale, direction);
    }, classModNaming, model.identity.type === 'enhancement' && completeContext && !composition.unresolved && model.identity,
    model.identity.type === 'heavy_weapon_gadget' && completeContext && !composition.unresolved ? {
      strategy: inventory.chain.map(({ definition }) => definition.namingstrategydef).filter(Boolean).at(-1),
      parts: selectedEntries.map(({ key }) => key),
      localParts: parts.filter(p=>String(p.scope)===String(model.type)).map(p=>p.candidates[0].key),
    } : null, model.identity.type === 'repair_kit' && completeContext && !composition.unresolved,
    model.identity.type === 'armor_shield' && completeContext && !composition.unresolved &&
      hasOnlyForeignDurationScales(modifierInputs), model.identity.type === 'classmod', kitPreview.size>0 ?
      {limit:Number(inventory.chain.map(x=>x.definition.maxnumprefixes).filter(x=>x!=null).at(-1)??3)} : null);
  if (model.identity.type === 'classmod') {
    const refs = new Map(presentation.stats.filter(s=>s.group?.toLowerCase()==="ui_stat_group'text'" &&
      /^ui_stat'uistat_cm_/i.test(s.ref) && s.visibility!=='hidden').map(s=>[s.ref,s.visibility]));
    if (refs.size) {
      const [[ref,visibility]]=refs;
      const unique=refs.size===1 && visibility==='visible';
      presentation.classLegendary={status:unique?'resolved':'unresolved',headline:unique?ref:null,candidates:[...refs.keys()]};
    }
  }
  if (model.identity.type==='heavy_weapon_gadget' && completeContext && !composition.unresolved &&
      presentation.titles.length===2 && presentation.titles[0].priority!=null &&
      presentation.titles[0].priority===presentation.titles[1].priority) {
    const host=new Set(), imported=new Set(), localKeys=new Set(), accessoryKeys=new Set();
    for (const {key,scope,definition} of selectedEntries) {
      if (scope==type && definition.barrel) localKeys.add(key.toLowerCase());
      if (scope!=type && definition.barrel_acc) accessoryKeys.add(key.toLowerCase());
    }
    for (const a of aspects) {
      const key=a.part?.toLowerCase();
      for (const ref of a.value.titlepartlist||[]) {
        if (localKeys.has(key)) host.add(ref.toLowerCase());
        if (accessoryKeys.has(key)) imported.add(ref.toLowerCase());
      }
    }
    const title=presentation.titles.find(t=>host.has(t.ref.toLowerCase()))?.text;
    const other=presentation.titles.find(t=>imported.has(t.ref.toLowerCase()))?.text;
    const name=presentation.properties.find(p=>p.label==='Name');
    if (host.size===1 && imported.size===1 && title && other && title!==other && name?.display===other) {
      Object.assign(name,{display:'≈'+title,estimate:title,status:'unresolved',resolution:'estimated',
        source:'Heavy barrel title',assumption:'Uses the local heavy barrel title over an imported accessory at equal priority. Prefix precedence is uncertain.'});
      presentation.partialTitle=title;
    }
  }
  // Match BrowserModel when imported class flavor competes with one host barrel.
  if (model.identity.type?.startsWith('weapon_') || model.identity.type==='heavy_weapon_gadget') {
    const red=presentation.properties.find(p=>p.label==='Red text' && p.display==='Unresolved');
    if (red) {
      const rows=presentation.stats.filter(s=>s.group?.toLowerCase()==="ui_stat_group'redtext'" && s.visibility!=='hidden');
      const host=rows.filter(s=>!/^ui_stat'uistat_cm_/i.test(s.ref));
      if (rows.length>1 && rows.every(s=>s.visibility==='visible' && s.display) &&
          host.length===1 && host[0].sourceParts?.some(p=>/^part_barrel_/i.test(p))) {
        Object.assign(red,{display:host[0].display,source:host[0].ref,status:'resolved',unresolved:[]});
      }
    }
  }
  const tiedFlavor=presentation.properties.find(p=>p.label==='Red text' && p.display!=='Unresolved');
  if(tiedFlavor){
    const rows=presentation.stats.filter(s=>s.group?.toLowerCase()==="ui_stat_group'redtext'" && s.visibility!=='hidden');
    if(rows.length>=2 && rows.length<=8 && rows[1].display===tiedFlavor.display && rows[0].display!==rows[1].display &&
       rows.every(s=>s.visibility==='visible' && s.display && Number.isFinite(s.priority) && s.priority>=rows[0].priority) &&
       rows[0].priority===rows[1].priority && rows.slice(1).some(s=>s.sourceParts?.some(p=>p.toLowerCase()==='part_predatordrone')))
      Object.assign(tiedFlavor,{display:'≈'+rows[0].display,source:rows[0].ref,status:'estimated',resolution:'estimated',assumption:'Estimates the first tied flavor line when Predator Drone competes with other parts. Native ordering is uncertain.'});
  }
  // Only estimate after established flavor selectors, including host barrel precedence.
  const flavor=model.identity.type && presentation.properties.find(p=>p.label==='Red text' && p.display==='Unresolved');
  if (flavor) {
    const group=presentation.stats.filter(s=>s.group?.toLowerCase()==="ui_stat_group'redtext'" && s.visibility!=='hidden');
    if (group.length>=2 && group.every(s=>s.visibility==='visible' && s.display && Number.isFinite(s.priority))) {
      const min=Math.min(...group.map(s=>s.priority));
      // Ordinary body permutations retain the second numbered legendary
      // across reversal and repetition. Keep raid and foreign ties separate.
      const shortClass=model.identity.type==='classmod' && group.length<5;
      const refs=group.map(s=>/^ui_stat'uistat_cm_(robo|srn|pld|exo|grav)_legendary_l(0[1-4])_redtext'$/i.exec(s.ref));
      const ordinary=shortClass && refs.every(r=>r && r[1]===refs[0][1]) &&
        group.every(s=>s.priority===min) && ['01,02','01,02,03','01,02,04'].includes(refs.map(r=>r[2]).sort().join(','));
      let winner=shortClass ? (ordinary ? group[refs.findIndex(r=>r[2]==='02')] : null) : group.length<=8 ? (group[0].priority===min && group[1].priority===min ? group[1] : null)
        : (group.every(s=>s.priority===min) || (group.length<=11 && group[0].priority===min && group[Math.floor(group.length/2)].priority===min)) ? group[Math.floor(group.length/2)] : null;
      // Small mixed priority partitions move the first maximum to the tail.
      if (!winner && group.length<=8 && group.some(s=>s.priority!==min)) {
        const work=group.slice();
        for(let end=work.length-1; end>0; end--){
          let high=0;
          for(let j=1;j<=end;j++) if(work[j].priority>work[high].priority) high=j;
          [work[high],work[end]]=[work[end],work[high]];
        }
        winner=work[0];
      }
      if(!winner && shortClass && refs.some(r=>!r) && group.every(s=>s.priority===min)) {
        const raids=group.filter(s=>/_raid\d+_redtext'/i.test(s.ref));
        const numbered=group.filter(s=>/_l0[1-4]_redtext'/i.test(s.ref));
        // Two numbered bodies followed by a raid body in the same class.
        const pairBeforeRaid=group.length===3 && refs[0] && refs[1] && refs[0][1]===refs[1][1] &&
          group[2].ref.toLowerCase().startsWith("ui_stat'uistat_cm_"+refs[0][1]+"_legendary_raid") && raids.length===1;
        if(pairBeforeRaid || !raids.length || group.some(s=>/_dlc\d+_redtext'/i.test(s.ref))) winner=group[1];
        else if(numbered.length===1 && raids.length===1 && group.length===2 && /_l02_redtext'/i.test(numbered[0].ref)) winner=numbered[0];
      }
      if(!winner && group.length>8 && group[Math.floor(group.length/2)].priority===min &&
          group.filter(s=>s.priority!==min).length===1) winner=group[Math.floor(group.length/2)];
      // Follow the minimum partition only. A large tied partition pivots
      // at its midpoint. Small partitions move the first maximum to the end.
      // Even mixed partitions with two equally preferred centers are ambiguous.
      if (!winner && group.length>8 && (group.length%2 ||
          group[group.length/2].priority!==min || group[group.length/2-1].priority!==min)) {
        let work=group.slice();
        while (work.length>8) {
          const mid=Math.floor(work.length/2);
          [work[0],work[mid]]=[work[mid],work[0]];
          let left=1,right=work.length-1;
          while (left<=right) {
            while (left<=right && work[left].priority<=work[0].priority) left++;
            while (right>0 && work[right].priority>=work[0].priority) right--;
            if (left<right) [work[left],work[right]]=[work[right],work[left]];
          }
          if (!right) {work.length=1;break;}
          work[0]=work[right];
          work.length=right;
        }
        for (let end=work.length-1;end>0;end--) {
          let high=0;
          for(let j=1;j<=end;j++) if(work[j].priority>work[high].priority) high=j;
          work[high]=work[end];
        }
        winner=work[0];
      }
      if (winner) Object.assign(flavor,{display:'≈'+winner.display,source:winner.ref,status:'estimated',resolution:'estimated',
        assumption:ordinary?'Estimated from tied legendary body descriptions in the same class. Body order alone does not establish flavor priority.':'Tied flavor text uses visible UI-stat order. Repeated parts may change the winner.'});
    }
  }
  // Detached swap controls: restrict to the leading pair, even after duplicate-source projection.
  const line=presentation.properties.find(p=>p.label==='Red text');
  if(line && ['weapon_ar','grenade_gadget'].includes(model.identity.type)){
    const tied=presentation.stats.filter(s=>s.group?.toLowerCase()==="ui_stat_group'redtext'" && s.visibility!=='hidden');
    if(tied.length>=3 && tied.length<=8 && tied.every(s=>s.visibility==='visible' && s.display &&
       Number.isFinite(s.priority) && s.priority===tied[0].priority) &&
       [tied[1].display,'≈'+tied[1].display].includes(line.display)){
      const pair=tied.slice(0,2).map(s=>s.sourceParts?.length===1?s.sourceParts[0].toLowerCase():'').join('/');
      if(model.identity.type==='weapon_ar'?pair==='part_barrel_02_plasmacoil/part_barrel_coldshoulder':
         ['body_flare/part_barb','part_vla_waterfall/part_predatordrone'].includes(pair))
        Object.assign(line,{display:'≈'+tied[0].display,source:tied[0].ref,status:'estimated',resolution:'estimated',assumption:'Estimated from tied flavor sources that retained their line under order reversal. Other combinations may differ.'});
    }
  }
  // Waterfall precedes Predator Drone among minimum-priority rows even
  // when imported class text displaces the leading entry.
  if(line?.resolution==='estimated' && ['weapon_ps','grenade_gadget'].includes(model.identity.type)){
    const rows=presentation.stats.filter(s=>s.group?.toLowerCase()==="ui_stat_group'redtext'" && s.visibility!=='hidden');
    if(rows.length>=3 && rows.length<=8 && rows.every(s=>s.visibility==='visible' && s.display && Number.isFinite(s.priority))){
      const min=Math.min(...rows.map(s=>s.priority)), low=rows.filter(s=>s.priority===min);
      const j=low.findIndex(s=>s.sourceParts?.length===1 && s.sourceParts[0].toLowerCase()==='part_vla_waterfall');
      if(j>=0 && j<=1 && low[j+1]?.sourceParts?.length===1 && low[j+1].sourceParts[0].toLowerCase()==='part_predatordrone')
        Object.assign(line,{display:'≈'+low[j].display,source:low[j].ref,assumption:'Estimates Waterfall over a competing Predator Drone. Imported flavor priority is uncertain.'});
    }
  }
  // A removed reload can have an explicit localized primary tile instead
  // of a duration. Keep its numeric value absent for attribute consumers.
  if (weaponPrimaryCandidate?.inputs.reloadRemoved) {
    const replacements = presentation.stats.filter(row =>
      /^ui_stat'uistat_reload_speed_/i.test(row.ref) && row.visibility === 'visible' &&
      row.group?.toLowerCase() === "ui_stat_group'primary'" && row.textState === 'resolved' && row.display);
    const index = weaponFields.findIndex(field => field.label === 'Reload' && field.status === 'unresolved');
    if (index >= 0 && replacements.length === 1) {
      const row = replacements[0];
      weaponFields[index] = { label:'Reload', value:null, display:row.display,
        source:row.ref, status:'resolved', unresolved:[] };
    }
  }
  if (weaponPrimaryCandidate?.statPrefixCandidate && (!presentation.nameInputs?.priorityTitleCandidate?.text ||
      aspects.some(({ value }) => [true, 'true'].includes(value.bdisableprefixes)))) {
    weaponPrimaryCandidate.statPrefixCandidate = null;
  }
  let statPrefix = weaponPrimaryCandidate?.statPrefixCandidate?.text;
  const namingInputs = presentation.nameInputs;
  const accessoryColumn = namingInputs?.accessoryColumn;
  if(namingInputs) delete namingInputs.accessoryColumn;
  const title = namingInputs?.priorityTitleCandidate?.text;
  const licensed = namingInputs?.licensed;
  // A Torgue mode selector accompanies its magazine, but is not a second
  // magazine. Keep mixed and repeated magazines out of this fallback.
  const magazineTags = [...(naming?.tags || [])].filter(tag => tag.endsWith('_mag'));
  const magazines = selectedEntries.filter(({ key }) => /^part_mag_/i.test(key));
  // Daedalus Ripper barrel adapters supply modifiers for the magazine.
  // Retain them in evaluation, but count only the licensing source here.
  const adapter = namingInputs?.manufacturer === 'DAD' && magazineTags[0] === 'borg_mag' &&
    magazines.length >= 2 && magazines.some(({key}) => /^part_mag_\d+_borg$/i.test(key)) &&
    magazines.find(({key}) => {
      if (!/^part_mag_(?:\d+_)?borg_barrel_\d+$/i.test(key)) return false;
      const rows = aspects.filter(a => a.part === key);
      return rows.length && rows.every(a => !a.unresolved.length &&
        a.value.inv_aspect === 'magazine_attr_base_values');
    });
  const singleMagazine = magazineTags.length === 1 && magazines.filter(({ key }) =>
    !(adapter && /^part_mag_(?:05_)?borg_barrel_0[12]$/i.test(key) && aspects.filter(a => a.part === key).every(a => !a.unresolved.length && a.value.inv_aspect === 'magazine_attr_base_values')) &&
    !(magazineTags[0] === 'tor_mag' && /^part_mag_torgue_(normal|sticky)(?:_|$)/i.test(key))).length === 1;
  // Only publish manufacturer/column combinations with native evidence.
  const supportedMagazine = ({
    JAK: ['borg_mag', 'tor_mag', 'cov_mag'], DAD: ['borg_mag', 'cov_mag', 'tor_mag'],
    BOR: ['cov_mag', 'tor_mag'], TOR: ['borg_mag', 'cov_mag'], ORD: ['tor_mag'],
  })[namingInputs?.manufacturer] || [];
  const fallbackOnly = !licensed?.length && namingInputs?.licensedFallbacks.length === 1;
  const singleDefault = fallbackOnly && completeContext && !composition.unresolved &&
    compositionChoices.length === 1 && magazines.length === 1;
  const specificFallbacks = namingInputs?.licensedFallbacks.filter(({ row, column }) =>
    row.toLowerCase() !== 'default' ||
    (singleDefault && namingInputs.manufacturer === 'TED' && column.toLowerCase() === 'default') ||
    (singleMagazine && column.toLowerCase() === magazineTags[0] && supportedMagazine.includes(magazineTags[0])) ||
    (['TED', 'MAL', 'VLA'].includes(namingInputs.manufacturer) && column.toLowerCase() !== 'default'));
  // Cooked licensed-prefix rows are ordered. Within the first matching
  // row, the last explicit matching column supplies its text.
  const firstLicensedRow = licensed?.[0]?.row;
  // Mixed-title observations support explicit licensed rows outside Order.
  // Order and fallback-only combinations still have competing prefix sources.
  const rankedAccessory = singleDefault && namingInputs.manufacturer === 'BOR' &&
    namingInputs.licensedFallbacks[0].row.toLowerCase() === 'jak_barrel_acc' &&
    presentation.titles.filter(t => t.priority === Math.max(...presentation.titles.map(x=>x.priority))).length === 1;
  const uncertainLicense = presentation.titles.length > 1 && !rankedAccessory &&
    (namingInputs?.manufacturer === 'ORD' || (!licensed?.length && namingInputs?.licensedFallbacks?.length));
  const selectorPrefix = completeContext && !composition.unresolved && compositionChoices.length === 1 &&
    (presentation.titles.length > 1 || naming?.tags.has('borg_mag') || (presentation.titles.length===1 && !namingInputs?.licensedFallbacks?.length)) && !licensed?.length && namingInputs?.selectorWord &&
    !naming.tags.has('tor_mag') && !naming.tags.has('cov_mag') &&
    namingInputs.licensedFallbacks.every(f => f.row.toLowerCase() === 'default')
      ? namingInputs.selectorWord : null;
  const licensedPrefix = selectorPrefix || (uncertainLicense ? null : licensed?.length ? licensed.filter(({ row }) => row === firstLicensedRow).at(-1)?.text :
    licensed?.length === 0 && specificFallbacks?.length === 1 ? specificFallbacks[0].text :
      licensed?.length === 0 && namingInputs.licensedFallbacks.length === 0 && completeContext && !composition.unresolved ?
        '' : null);
  if (weaponPrimaryCandidate) {
    const missing = [];
    if (!evaluateWeaponPrefix) missing.push('incomplete context');
    if (!title) missing.push('title selection');
    if (licensedPrefix == null || licensedPrefix.startsWith('-')) missing.push('licensed prefix');
    if (!statPrefix) {
      const trace = weaponPrimaryCandidate.statPrefixTrace;
      if (trace?.missingLeadingRatios?.length) {
        for (const operand of trace.missingLeadingRatios) missing.push('ratio ' + operand);
      } else missing.push(trace?.leadingCandidates?.length ? 'stat priority or visibility' : 'no eligible stat prefix');
    }
    const alreadyNamed = presentation.properties.some(p => p.label === 'Name' && p.display &&
      p.display !== 'Unresolved' && p.status !== 'unresolved');
    weaponPrimaryCandidate.namingDependencies = alreadyNamed ? [] : missing;
  }
  const damageWord=(()=>{
    if(model.identity.type!=='weapon_ar'||!weaponPrimaryCandidate||weaponPrimaryCandidate.tierPrefix||presentation.partialTitle||
       presentation.titles.length<2||licensedPrefix||namingInputs?.licensed?.length)return null;
    const trace=weaponPrimaryCandidate.statPrefixTrace;
    if(trace?.missingLeadingRatios?.join()!=='Damage'||trace.leadingCandidates?.length!==1)return null;
    const lead=trace.leadingCandidates[0];
    if(lead.first!=='Damage'||lead.second!=='CritDamage')return null;
    const scale=modifierInputs.filter(e=>e.attribute?.toLowerCase()==="attribute'weapon_damage'"&&e.operation==='ScaleMultiply')
      .reduce((n,e)=>n*(e.cookedValue??1),1);
    return Number.isFinite(scale)&&scale>=2?lead.text:null;
  })();
  const allowEstimate = completeContext && !composition.unresolved && compositionChoices.length === 1 &&
    weaponPrimaryCandidate && title && model.identity.type !== 'heavy_weapon_gadget' &&
    !aspects.some(({value}) => [true,'true'].includes(value.bdisableprefixes));
  if (allowEstimate && namingInputs.manufacturer === 'JAK' && licensedPrefix === '' &&
      presentation.titles.length === 2 && presentation.partialTitle)
    statPrefix ??= weaponPrimaryCandidate.tierPrefix?.text;
  const shieldSources = selected.filter(p=>p.addtags?.some(s=>Object.hasOwn(s,'hyp_shield')));
  const intrinsicShield = !licensed?.length && namingInputs?.licensedFallbacks.length===1 && specificFallbacks?.length===1 &&
    specificFallbacks[0].row.toLowerCase()==='hyp_shield' && shieldSources.length>0 &&
    shieldSources.every(p=>p.barrel && !p.barrel_acc);
  const mixedLicense = allowEstimate && licensedPrefix && (statPrefix || weaponPrimaryCandidate.tierPrefix?.text) &&
    (intrinsicShield || (['JAK','TOR'].includes(namingInputs.manufacturer) && (naming.normalSelector || (namingInputs.manufacturer==='JAK' && naming.tags.has('base_mag') && naming.tags.has('borg_mag'))) && naming.tags.has('jak_barrel_acc')));
  const licensedOnly = weaponPrimaryCandidate?.statPrefixTrace?.noEligiblePrefix &&
    licensedPrefix && presentation.titles.length === 1 &&
    !aspects.some(({value}) => [true,'true'].includes(value.bdisableprefixes));
  if (!mixedLicense && compositionChoices.length === 1 && (statPrefix || licensedOnly) && title && licensedPrefix != null && !licensedPrefix.startsWith('-')) {
    weaponPrimaryCandidate.namingDependencies = [];
    const resolvedName = { label: 'Name', display: [licensedPrefix, statPrefix, title].filter(Boolean).join(' '),
      source: 'Installed weapon naming strategy and licensed-part prefix table' };
    const index = presentation.properties.findIndex(property => property.label === 'Name');
    if (index === -1) presentation.properties.push(resolvedName);
    else presentation.properties[index] = resolvedName;
  }
  if (allowEstimate && !presentation.properties.some(p => p.label === 'Name' && p.display && p.display !== 'Unresolved') &&
      (presentation.partialTitle || weaponPrimaryCandidate.tierPrefix || licensedPrefix || damageWord)) {
    // Ordered licensed rows are evidence for a mixed-title estimate only.
    const orderWord = namingInputs?.manufacturer==='ORD' && presentation.titles.length>1 &&
      ['jak_barrel_acc','licensed_ted'].includes(firstLicensedRow) &&
      licensed.every(e=>['borg_mag','tor_mag'].includes(e.column.toLowerCase())) ?
      licensed.filter(e=>e.row===firstLicensedRow).at(-1)?.text : null;
    // Mixed titles can still carry the default row's Torgue column.
    // Preserve accessory-specific rows and require an independent stat word.
    const dualMagazine=model.identity.type==='weapon_sg' && namingInputs.manufacturer==='JAK' &&
      magazineTags.includes('borg_mag') && magazineTags.includes('tor_mag');
    const magazineWord = (presentation.titles.length>1 || dualMagazine) && weaponPrimaryCandidate.tierPrefix?.text &&
      !licensed?.length && magazineTags.includes('base_mag') &&
      namingInputs.licensedFallbacks.every(f=>f.row.toLowerCase()==='default')
      ? namingInputs.licensedFallbacks.find(f=>f.column.toLowerCase()==='tor_mag' && f.text && !f.text.startsWith('-'))?.text : null;
    const soleFallback = namingInputs.licensedFallbacks.length===1 && namingInputs.licensedFallbacks[0];
    const accessoryWord = presentation.titles.length>1 && weaponPrimaryCandidate.tierPrefix?.text &&
      !licensed?.length && magazineTags.length===1 && magazineTags[0]==='base_mag' &&
      soleFallback && ['jak_barrel_acc','licensed_ted'].includes(soleFallback.row.toLowerCase()) &&
      soleFallback.column.toLowerCase()==='default' && soleFallback.text && !soleFallback.text.startsWith('-')
      ? soleFallback.text : null;
    // A specific accessory row precedes the generic default. A normal
    // selector can suppress that row even when both accessory tags exist.
    const orderedAccessory = !licensed?.length && namingInputs.licensedFallbacks.length>1 &&
      magazineTags.length===1 && magazineTags[0]==='base_mag' && weaponPrimaryCandidate.tierPrefix?.text &&
      !(naming.normalSelector && ['TOR','JAK'].includes(namingInputs.manufacturer))
      ? namingInputs.licensedFallbacks.find(f=>f.row.toLowerCase()!=='default') : null;
    const rankedWord = orderedAccessory?.row.toLowerCase()==='jak_barrel_acc' && orderedAccessory.text &&
      !orderedAccessory.text.startsWith('-') ? orderedAccessory.text : null;
    // Only project a default magazine column when no licensed row competes.
    const defaultBorg = presentation.titles.length>1 && (weaponPrimaryCandidate.tierPrefix?.text||damageWord) &&
      !licensed?.length && magazineTags.includes('borg_mag') && !naming.tags.has('jak_barrel_acc') &&
      namingInputs.licensedFallbacks.every(f=>f.row.toLowerCase()==='default');
    const borgWord = defaultBorg && naming.torMagazineAccessory ?
      (naming.tags.has('torgue_mag_normal')!==naming.tags.has('torgue_mag_sticky') ? accessoryColumn : null) :
      defaultBorg && magazineTags.every(tag=>['base_mag','borg_mag'].includes(tag)) ?
        namingInputs.licensedFallbacks.find(f=>f.column.toLowerCase()==='borg_mag')?.text : null;
    const estimate = [mixedLicense || licensedPrefix?.startsWith('-') ? null : licensedPrefix ?? orderWord ?? magazineWord ?? accessoryWord ?? rankedWord ?? (borgWord?.startsWith('-') ? null : borgWord),
      ((mixedLicense && statPrefix) || weaponPrimaryCandidate.tierPrefix?.text || damageWord), title].filter(Boolean).join(' ');
    const field = {label:'Name',display:'≈'+estimate,estimate,resolution:'estimated',status:'unresolved',
      assumption:damageWord?'Assumes the stacked damage multipliers meet the damage threshold alongside the critical damage bonus. Unknown scales are treated as neutral for naming only.':mixedLicense && intrinsicShield ? 'Omits the shield prefix because only the barrel supplies the shield tag. Licensing precedence is uncertain.' : mixedLicense ? 'Omits the licensed prefix because a Jakobs accessory competes with other magazine or selector tags. Prefix precedence is uncertain.' : 'Ranked title and available prefixes only. Prefix eligibility or title order is uncertain.'};
    const index = presentation.properties.findIndex(p => p.label === 'Name');
    if (index < 0) presentation.properties.push(field);
    else presentation.properties[index] = field;
  }
  // Isolate category-specific title evidence from ordinary prefix selection.
  if (!inventory.unresolved && parts.length && selectedEntries.length===parts.length &&
      !presentation.properties.some(p=>p.label==='Name' && p.display && p.display!=='Unresolved')) {
    const titles=presentation.titles;
    const ai=inventory.chain.some(e=>e.definition.inv==='Weapon_AI_CustomBase');
    let estimate,assumption;
    if(ai && titles.length && titles.every(t=>t.text && Number.isFinite(t.priority))){
      const top=Math.max(...titles.map(t=>t.priority));
      estimate=titles.find(t=>t.priority===top).text;
      assumption='Uses the first highest-priority title on an AI inventory root. Prefixes are uncertain.';
    }else if(model.identity.type?.startsWith('weapon_') && model.composition.unresolved==='No encoded composition' &&
              titles.length>1 && titles.every(t=>t.text && Number.isFinite(t.priority)) && Math.max(...titles.map(t=>t.priority))===3){
      estimate=titles.find(t=>t.priority===3).text;
      assumption='Only the first highest-priority title is shown. The missing composition leaves prefixes uncertain.';
    }else if(/^weapon_(ar|sg|ps|sm|sr)$/.test(model.identity.type) && !composition.unresolved && titles.length>1){
      const refs=aspects.filter(a=>/^part_(unique_)?barrel_/i.test(a.part)).flatMap(a=>a.value.titlepartlist||[]);
      const readable=titles.filter(t=>refs.includes(t.ref) && t.text && Number.isFinite(t.priority));
      const best=Math.max(...readable.map(t=>t.priority));
      if (readable.length && (best===3 || (readable.length===1 && titles.every(t=>Number.isFinite(t.priority)&&t.priority<=best)))) {
        estimate=readable.find(t=>t.priority===best).text;
        assumption='Partial name. Uses the highest-ranked readable barrel title. Imported titles, prefixes and suffixes remain uncertain.';
      }
    }else if(model.identity.type==='grenade_gadget' && titles.length>1){
      const suppressed=aspects.filter(a=>[true,'true'].includes(a.value.bdisableprefixes));
      const refs=suppressed.length===1 && suppressed[0].value.titlepartlist;
      const t=refs?.length===1 && titles.find(t=>t.ref===refs[0]);
      if(t && t.priority===3 && titles.every(other=>other.priority<=t.priority)){
        estimate=t.text;
        assumption='Uses the highest-ranked imported title that disables prefixes. Mixed title order is uncertain.';
      }
    }else if(model.identity.type==='classmod' && !titles.length && classModPassives?.bonuses?.length &&
             !aspects.some(a=>a.value.titlepartlist?.length)){
      const raw=inventory.chain.at(-1)?.definition.itembasename;
      if(typeof raw==='string' && / Class Mod$/i.test(raw)){
        estimate=raw.replace(/^[^,]+,\s*[0-9a-f]{32},\s*/i,'');
        assumption='Uses the class-specific inventory name because no title source was found.';
      }
    }
    if(estimate){
      const field={label:'Name',display:'≈'+estimate,estimate,resolution:'estimated',status:'unresolved',assumption};
      const index=presentation.properties.findIndex(p=>p.label==='Name');
      if(index<0)presentation.properties.push(field);else presentation.properties[index]=field;
    }
  }
// Funk's detached preview calculations. Do not mutate the primary calculation.
  if (weaponPrimaryCandidate && completeContext && !composition.unresolved && compositionParts.length===1 &&
      level && parts.every(x=>x.candidates.length===1) && !aspects.some(a=>a.unresolved.length)) {
    const late=!selected[0]?.inv_comp, c=weaponPrimaryCandidate, i=c.inputs, f=Math.fround;
    const ui=new Map(presentation.stats.map(x=>[x.ref,x.visibility]));
    const family=model.inventory.chain.at(-1)?.key;
    const active=aspects.map(x=>x.value).filter(x=>((x.usemodebitmask??1)&1)&&/^barrel(?:_\d+)?$/i.test(x.usemodetag)&&x.behavior?.firerate).map(x=>x.behavior);
    const expr=(name,args)=>require('./attribute-expression.cjs').evaluateExpression(readBaseFormula.expressionFor("attribute'"+name+"'"),k=>args[k.toLowerCase()]??null,()=>null,true);
    const a=alternateModeTrace;
    if(family==='MAL_SM'&&a?.occurrences===1&&a.base>0&&a.points?.every(Number.isFinite)&&a.pointGroups?.shared===0&&
       aspects.filter(x=>x.value.usemodebitmask==='2'&&x.value.behavior?.damage).length===1&&
       !aspects.some(x=>x.value.usemodebitmask==null&&x.value.statmodifiers?.some(y=>y.stattagname?.toLowerCase()==='damage'))){
      const ref=({Underbarrel_Railgun:"ui_stat'uistat_UB_MAL_SM_03'",Underbarrel_Laserwire:"ui_stat'uistat_UB_MAL_SM_01'"})[a.tag];
      const row=presentation.stats.find(x=>x.ref===ref);
      if(row?.visibility==='visible'&&row.textState==='unresolved-arguments'&&row.arguments?.damage?.attribute==="attribute'weapon_damage'"&&
         row.partialText?.replace('{damage}','').indexOf('{')===-1&&row.partialText.includes('{damage}')){
        const edits=modifierInputs.filter(x=>x.attribute?.toLowerCase()==="attribute'weapon_damage'"&&((x.useModeMask??3)&2));
        const operand=x=>{
          if(Number.isFinite(x.cookedValue))return x.cookedValue;
          if(x.tableCell!=='absent'||!x.proposed)return null;
          const cell=readBaseFormula.lookupTable(x.proposed);
          if(cell.status!=='absent'||!cell.rowStruct)return null;
          const schema=require('./installed-evidence/fmodel-gear-struct-defaults.json').records.filter(z=>("Asset'"+z.package+'.'+z.struct+"'").toLowerCase()===cell.rowStruct.toLowerCase());
          const clean=s=>s.toLowerCase().replace(/_\d+_[a-f0-9]{32}$/,'');
          const fields=schema.length===1?schema[0].fields.filter(z=>clean(z.name)===clean(x.proposed.columnname)):[];
          return fields.length===1?fields[0].default:null;
        };
        if(edits.length===a.modifiers.length&&edits.every(x=>x.operation==='ScaleMultiply')){
          const step=f(f(f(i.damageStep)*f(late?1:i.rarityScale))*f(i.damageManuScale));
          const bonus=f(1+Math.max(-1,f(step*f(a.points.reduce((sum,x)=>sum+x,0)))));
          const factors=[...edits.filter(x=>x.useModeMask==null).map(operand),bonus,...edits.filter(x=>x.useModeMask!=null).map(operand)];
          const hit=f(f(a.base)*factors.reduce((v,x)=>f(v*f(x)),1));
          if(factors.every(Number.isFinite)&&hit>0&&hit<9999999){
            const whole=Math.floor(f(hit+.5));
            const shown=whole>=100000?Math.round(f(whole/1000)).toLocaleString('en-US')+'k':whole.toLocaleString('en-US');
            row.cookedText=row.partialText.replace('{damage}','≈'+shown);
            row.partialText=null;row.textState='resolved';
            row.arguments.damage={attribute:"attribute'weapon_damage'",estimate:hit,resolution:'estimated'};
          }
        }
      }
    }

    const project=(label,n)=>{
      const v=weaponFields.find(x=>x.label===label);
      if (!v || v.value!=null || !(n>0&&n<99999.5) || (label==='Damage'&&v.display!=='Unresolved'))return;
      const text='≈'+Math.round(n).toLocaleString('en-US');
      Object.assign(v,{estimate:n,preview:text,display:text,resolution:'estimated',status:'unresolved',value:null,
        assumption:family==='BOR_SG'?'Uses the Relay headline formula with the selected reload and charge timing.':'Uses the selected beam and single projectile override. Only a leading composition supplies inherited damage scaling.'});
    };
    if (family==='BOR_SG' && ui.get("ui_stat'uistat_dps_headline_relay'")==='visible' &&
        ui.get("ui_stat'uistat_dps_headline'")==='hidden' && active.some(b=>b.damage?.attribute?.toLowerCase()==="attribute'bor_sg_relay_damage'")){
      const w=resolvePrimaryCandidate({...weaponContext,statScale:late?1:weaponContext.statScale},readBaseFormula,{traceTiming:true,traceDamageVariants:true});
      const t=(w?.orderedDisplay??w?.trialMode??w)?.timingTrace;
      if(t?.dpsInputs){
        const a={...t.dpsInputs},r="attribute'weapon_compare_reload_time'",q="attribute'weapon_compare_charge_time'";
        if(a[r]==null||a[q]==null){
          a[r]??=t.estimatedReload;a[q]??=t.cycleCharge;
          if(Object.values(a).every(x=>Number.isFinite(x)&&x>=0))project('DPS',expr('weapon_dps_estimate_relay',a));
        }
      }
    }
    if(family==='BOR_HW' && ui.has("ui_stat'uistat_dps_estimate_heavy'")&&ui.get("ui_stat'uistat_damage_heavy'")==='visible' &&
       active.length&&active.every(b=>b.lightbeam&&b.lightbeam===active[0].lightbeam&&b.projectilespershot==null&&b.damage?.attribute?.toLowerCase()==="attribute'bor_hw_barrel_01_damage'")&&
       c.projectiles==null&&i?.burstCount===1&&!i.showsCyclicRate&&c.fireRatePerSecond>0&&Number.isInteger(c.magazine)&&c.magazine>0&&!c.usesHeatMagazine&&
       !aspects.some(a=>a.value.statmodifiers?.some(m=>m.stattagname?.toLowerCase()==='damage'))&&
       i.damageFormula?.candidate>0&&i.projectileEffects?.length===1&&i.projectileEffects[0].operation==='OverrideBaseValue'&&i.projectileEffects[0].cookedValue===1&&
       !modifierInputs.some(x=>["attribute'grenade_gadget_damage'","attribute'weapon_compare_projectiles_per_shot'","attribute'ordnance_damage_compare'"].includes(x.attribute?.toLowerCase()))&&
       i.damageEffects?.every(x=>x.operation==='ScaleMultiply'&&Number.isFinite(x.cookedValue)&&((x.useModeMask??3)&1))){
      const ops=i.damageEffects.filter(x=>!late||!x.part.startsWith('comp_')).sort((a,b)=>Number(a.useModeMask!=null)-Number(b.useModeMask!=null));
      const hit=f(f(i.damageFormula.candidate)*ops.reduce((v,x)=>f(v*f(x.cookedValue)),1));
      const shot=expr('weapon_damage_per_shot',{"attribute'weapon_damage'":hit,"attribute'weapon_compare_projectiles_per_shot'":1});
      if(shot>0){
        project('Damage',hit);
        project('DPS',expr('weapon_dps_estimate_heavy',{"attribute'ordnance_damage_compare'":shot,"attribute'weapon_max_loaded_ammo'":c.magazine,"attribute'weapon_compare_burst_fire_rate'":c.fireRatePerSecond}));
      }
    }
  }

  // Independent cyclic operand. Preserve comparison inputs used by DPS and naming.
  if (borg.size === 2 && parts[0]?.candidates[0]?.key===compositionChoices[0]?.key && selectedEntries.length === parts.length && compositionChoices.length === 1) {
    const sources = selectedEntries.filter(e => borg.has(e.key.toLowerCase()));
    const barrels = selectedEntries.filter(e=>/^part_barrel_[0-9]+(?:_[a-z]{2,})?$/i.test(e.key)).map(e=>e.scope+':'+e.key.toLowerCase()).join(',');
    const pair = sources.map(e => e.scope + ':' + e.key.toLowerCase()).join(',');
    const field = weaponFields.find(x => x.label === 'Fire rate');
    if (field?.resolution === 'resolved' && weaponPrimaryCandidate?.inputs?.burstCount === 1 &&
        ((type === '2' && barrels==='2:part_barrel_02_soulsurvivor' && /^20:part_mag_borg_barrel_01,2:part_mag_05_borg_barrel_0[12]$/.test(pair)) ||
         (type === '25' && barrels==='25:part_barrel_01_asher' && pair === '25:part_mag_05_borg_clarity,25:part_mag_05_borg_barrel_01'))) {
      const loser = sources[1].key.toLowerCase();
      const trial = resolvePrimaryCandidate({...weaponContext,
        modifierInputs:modifierInputs.filter(e => e.part.toLowerCase() !== loser)}, readBaseFormula, {traceTiming:true});
      const rate = trial?.inputs?.cyclicRate;
      const next = trial && weaponProperties(trial,model).find(x => x.label === 'Fire rate');
      if (next?.resolution === 'resolved' && Number.isFinite(rate) && rate > 0 && Math.abs(next.value-rate)<1e-6)
        Object.assign(field,{value:next.value,display:next.display});
    }
  }
  const result = { ...model, modifierInputs: modifierInputs.map(input => {
    const evidence = operationEvidence.get(input);
    return evidence ? { ...input, operationEvidence: evidence } : input;
   }), presentation, classModPassives: classModPassives && { ...classModPassives,
      bonuses: classModPassives.bonuses.map(b => !b.presentation?.icon && passiveIconOnly.has(b.key)
        ? {...b, presentation: {...b.presentation, icon: passiveIconOnly.get(b.key)}} : b)
    }, grenadeStats, weaponPrimaryCandidate, alternateModeTrace, economyInputs,
    properties: [
      ...(!model.identity.rarity && compositionIdentities.length > 1 && compositionIdentities.every(Boolean) ?
        [{label:'Rarity',display:'≈'+compositionIdentities[0],estimate:compositionIdentities[0],resolution:'estimated',
          status:'unresolved',value:null,assumption:'Uses the first inherited composition rarity for display only. Mixed scaling remains uncertain.'}] : []),
      ...grenadeProperties(grenadeStats), ...weaponFields, ...shieldFields,
      ...(model.identity.type === 'repair_kit' ? presentation.stats.filter(stat =>
        /^ui_stat'uistat_repkit_(?:cooldown|total_heal|initial_heal|heal_over_time(?:_zero)?)'$/i.test(stat.ref) &&
        stat.visibility === 'visible')
        .map(stat => {
          const value = stat.display ?? stat.cookedText;
          const display = value === '0' &&
            /^ui_stat'uistat_repkit_(?:total_heal|initial_heal|heal_over_time_zero)'$/i.test(stat.ref) ? '-' : value;
          const estimate=kitPreview.get(stat.label);
          if(display==null && Number.isFinite(estimate) && estimate>=0.5) {
            const full='≈'+Math.round(estimate).toLocaleString('en-US')+(stat.label==='Cooldown'?'s':'');
            const n=Math.round(estimate), scale=n>=1e7?1e6:1e3;
            const short=stat.label!=='Cooldown' && n>=1e5 && n<1e9 ?
              '≈'+Math.floor(n/scale).toLocaleString('en-US')+(scale===1e6?'M':'k') : full;
            return {label:stat.label,display:short,full,estimate,source:stat.ref,status:'unresolved',resolution:'estimated',
              assumption:'Uses direct Repkit modifiers. Mixed compositions may change inherited bonuses.'};
          }
          return { label: stat.label, display: display ?? 'Unresolved', source: stat.ref,
            status: display == null ? 'unresolved' : 'calculated',
            unresolved: display == null ? ['Required Repkit stat inputs are unresolved'] : [] };
        }) : []),
      ...presentation.properties, ...resolveBalances(parts).filter(field =>
        !weaponPrimaryCandidate || field.label !== 'Projectiles per shot')] };
  if (model.identity.type==='grenade_gadget' && input.length<=4096) {
    const title=require('./grenade-name.cjs')(model,groups);
    if(title){
      const old=result.properties.find(x=>x.label==='Name');
      const next={label:'Name',display:title,source:'Ordered grenade naming aspects'};
      if(old && (old.resolution==='estimated'||old.status==='unresolved') && old.display!=='Unresolved') {
        next.display='≈'+title;next.estimate=title;next.resolution='estimated';next.status='unresolved';next.assumption=old.assumption;
      }
      for(const fields of [result.properties,presentation.properties]){
        const idx=fields.findIndex(x=>x.label==='Name');
        if(idx<0)fields.unshift(next);else fields[idx]=next;
      }
    }
  }
  // The mutually exclusive timed-heal widgets test the same pool against zero.
  const timedRows=presentation.stats.filter(s=>/^ui_stat'uistat_repkit_heal_over_time(?:_zero)?'$/i.test(s.ref));
  const timedPool=kitPreview.get('timed'), duration=kitPreview.get('duration');
  if(timedRows.length===2 && timedRows.every(s=>s.visibility==='unresolved') &&
    Number.isFinite(timedPool) && timedPool>=0.5 && timedPool<1e9 && Number.isFinite(duration) && duration>=0.5 && duration<1e5){
    const n=Math.round(timedPool),unit=n>=1e7?1e6:n>=1e5?1000:1;
    const suffix=' over '+Math.round(duration)+'s';
    const pos=result.properties.findIndex(f=>f.label==='Cooldown');
    result.properties.splice(pos<0?result.properties.length:pos,0,{label:'Heal Over Time',value:null,estimate:timedPool,
      display:'≈'+Math.floor(n/unit).toLocaleString('en-US')+(unit===1?'':unit===1000?'k':'M')+suffix,
      full:'≈'+n.toLocaleString('en-US')+suffix,resolution:'estimated',status:'unresolved',
      assumption:'Uses the direct timed healing fraction and duration. Mixed composition inheritance is uncertain.'});
  }
  for (const field of result.properties) {
    if (!['Radius','Damage radius','Cooldown'].includes(field.label)) continue;
    const match=/^([0-9,]+) ?(cm|s)$/.exec(field.display);
    if (!match) continue;
    const amount=Number(match[1].replaceAll(',',''));
    if (amount>=100000 && Number.isSafeInteger(amount)) {
      const million=amount>=10000000;
      field.full??=field.display;
      field.display=Math.round(amount/(million?1000000:1000)).toLocaleString('en-US')+(million?'M':'k')+match[2];
    }
  }
  if (!projected && compositionChoices.length>1 && model.identity.type?.startsWith('weapon_') &&
      !inventory.unresolved && parts.length<=1024 && selectedEntries.length===parts.length) {
    let n=0;
    const blocks=parts.filter((p,i)=>!selectedEntries[i].definition.inv_comp || n++===0);
    const trial=evaluateItem(decoded.slice(0,decoded.indexOf('{'))+blocks.map(p=>'{'+p.block+'}').join(' ')+'|',{projected:true});
    if (!trial.identity.rarity) return result;
    result.identity.rarity ??= trial.identity.rarity;
    for (const q of trial.properties) {
      const label=q.label;
      const banner=['Fire damage','Shock damage','Radiation damage','Corrosive damage','Cryo efficiency','Elemental chance'].includes(label);
      if (banner && !result.properties.some(p=>p.label===label)) continue;
      if (!banner && !['Name','Damage','DPS','Accuracy','Magazine','Reload','Fire rate','Critical damage','Damage radius'].includes(label)) continue;
      const old=result.properties.find(p=>p.label===label);
      if (old?.display && old.display!=='Unresolved') continue;
      const display=q.display?.replace(/^≈/,'');
      if (!display || display.includes('Unresolved') || display==='-') continue;
      const estimate=label==='Name'?display:q.estimate??q.value??display;
      const assumption=('Uses the first encoded composition for scaling and naming. '+(q.assumption||'')).trim();
      const field={label,display:'≈'+display,full:'≈'+(q.full??display).replace(/^≈/,''),value:null,status:'unresolved',resolution:'estimated',estimate,assumption,projectiles:q.projectiles};
      if (old) Object.assign(old,field); else result.properties.push(field);
    }
  }
  if (repeatB && !arguments[1]?.repeatTrial) {
    const probe=evaluateItem(input,{repeatTrial:true,traceTiming});
    for(const field of result.properties) if(['Fire rate','Damage'].includes(field.label)){
      const next=probe.properties.find(p=>p.label===field.label);
      if(next && next.resolution===field.resolution && next.status===field.status &&
         (field.label!=='Damage' || (field.display.endsWith('× 5') && next.display.endsWith('× 5'))))
          Object.assign(field,next);
      }
    const t=probe.weaponPrimaryCandidate, p=Object.fromEntries(result.properties.map(x=>[x.label,x]));
    const time=t?.inputs?.orderedReload;
    if(time>0 && p.Reload?.value===time && t.displayShotCost===1 && t.magazine===50 && t.inputs.chargeOverhead===0 && t.inputs.burstCount===1 &&
       p.Damage?.estimate>0 && p.Damage.projectiles===5 && p.Damage.estimate===probe.properties.find(x=>x.label==='Damage')?.estimate &&
       t.fireRatePerSecond>0 && p['Fire rate']?.value===t.fireRatePerSecond && p.DPS?.resolution==='estimated'){
      const x=p.Damage.estimate*5*t.magazine/(t.magazine/t.fireRatePerSecond+time);
      if(x>0&&x<99999.5){
        const display='≈'+Math.round(x).toLocaleString('en-US');
        Object.assign(p.DPS,{estimate:x,display,preview:display,assumption:'Assumes one displayed round per shot and the final reload override.'});
      }
    }
    const r=t?.inputs?.rawSplit, shots=t?.displayShotCost===1?t.magazine:null, rate=p['Fire rate']?.value;
    if(p.Damage?.estimate===probe.properties.find(x=>x.label==="Damage")?.estimate && rate===t.fireRatePerSecond && r>0 && shots>0 && rate>0 && t.inputs.chargeOverhead===0 && t.inputs.burstCount===1 &&
       p.Reload?.value===0 && p.Damage?.projectiles===5 && p.Damage.estimate>0 && p.DPS?.resolution==='estimated'){
      const x=p.Damage.estimate*5*shots/(shots/rate+r);
      if(x>=99999.5 && x<999999.5 && level<=70 && shots>1000){
        const display='≈'+Math.round(Math.round(x)/1000).toLocaleString('en-US')+'k';
        Object.assign(p.DPS,{estimate:x,display,preview:display,full:'≈'+Math.round(x).toLocaleString('en-US'),assumption:'Assumes the selected firing mode and split reload scaling before rounding.'});
      }else if(x>0 && x<99999.5) Object.assign(p.DPS,{estimate:x,display:'≈'+Math.round(x).toLocaleString('en-US'),assumption:'Assumes the selected firing mode and split reload scaling before rounding.'});
    }
  }
  return result;
}

const page = fs.readFileSync(path.join(__dirname, 'index.html'));
const inheritance = makeInventoryResolver(groups);
const viewScript = fs.readFileSync(path.join(__dirname, 'card-view.js'));
const resolveAspects = makeAspectResolver([0, 4, 6].map(layer => {
  const file = path.join(balances, `Nexus-Data-Resident${layer}.json`);
  return fs.existsSync(file) ? unwrap(JSON.parse(fs.readFileSync(file, 'utf8'))) : null;
}));
const cookedTables = [0, 4, 6].map(layer => {
  const file = path.join(balances, `Nexus-Data-gbx_ue_data_table${layer}.json`);
  return fs.existsSync(file) ? unwrap(JSON.parse(fs.readFileSync(file, 'utf8'))) : null;
});
const readBaseFormula = makeBaseFormulaReader([...cookedTables, ...[0, 4, 6].map(layer => {
  const file = path.join(balances, `Nexus-Data-attribute${layer}.json`);
  return fs.existsSync(file) ? unwrap(JSON.parse(fs.readFileSync(file, 'utf8'))) : null;
})]);
const readModifiers = makeModifierReader(readBaseFormula.lookupTable);
const resolveBalances = makeBalanceResolver(cookedTables);
const resolveText = makeTextResolver(['inv_name_part', 'ui_stat', 'attribute', 'gbx_ue_data_table', 'firmware'].flatMap(family => [0, 4, 6].map(layer => {
  const file = path.join(balances, `Nexus-Data-${family}${layer}.json`);
  return fs.existsSync(file) ? unwrap(JSON.parse(fs.readFileSync(file, 'utf8'))) : null;
})), readBaseFormula);
if (require.main === module) {
  const balanceIdentity = installedBalanceIdentity();
  const uiRoot = process.env.BL4_UI_ROOT;
  const sharedRoot = process.env.BL4_SHARED_UI_ROOT;
  const corpoRoot = process.env.BL4_CORPO_UI_ROOT;
  const firmwareIcons = new Map();
  const markupIcons = new Map();
  const rogueIcons = new Map();
  const portraitPaths = new Map([
    ['/card-art/dlc/cowbell/uiresources/portrait_icons/player_class_robodealer.png',
      path.join(__dirname, 'installed-evidence/cowbell-portraits/player_class_robodealer.png')],
    ['/card-art/dlc/harmonica/uiresources/corpo_hacker_icons/portrait/player_class_loveless_tooltip.png',
      path.resolve(corpoRoot, '../portrait/player_class_loveless_tooltip.png')],
  ]);
  for (const key of ['frtn', 'roll', 'wfll']) {
    const file = `DLC/Cowbell/uiresources/markup_icons/ico_rd_${key}.png`;
    const source = path.resolve(uiRoot, '..', file);
    if (fs.existsSync(source)) {
      rogueIcons.set('/card-art/' + file, source);
      markupIcons.set(key + '_icon', file);
    }
  }
  const markupTints = new Map();
  const raidBadge = 'DLC/Raid1/uiresources/firmware_icons/Assets/ico_firmware_skillcraft_big.png';
  const raidBadgePath = path.resolve(uiRoot, '..', raidBadge);
  const raidBadgeUrl = '/card-art/' + raidBadge;
  const pearlAssetRoot = 'DLC/Common/uiresources/dlc_rarity_pips/assets/';
  const pearlAssets = new Set(['rarity_pip_06_pearl.png', 'ui_art_pearl_texture_itemcard.png', 'ico_misc_pearl.png']
    .map(file => pearlAssetRoot + file));
  for (const element of ['fire', 'cryo', 'corrosive', 'shock', 'radiation', 'kinetic']) {
    pearlAssets.add(`DLC/Cello/uiresources/pearl_elemental_icons/pearl_elemental_${element}.png`);
  }
  for (const root of [sharedRoot, uiRoot]) {
    const markup = path.join(root, '_Shared/css/oak_markup.css');
    if (fs.existsSync(markup)) {
      const selector = /\.oak-markup\.img_icon\.([\w-]+)\s*\{([^}]*?)\}/gi;
      for (const match of fs.readFileSync(markup, 'utf8').matchAll(selector)) {
        const tag = match[1].toLowerCase();
        const file = match[2].match(/background-image:\s*url\(["']?coui:\/\/uiresources\/(_shared\/assets\/[\w/-]+\.png)["']?\)/i)?.[1];
        if (!file) continue;
        markupIcons.set(tag, file);
        const matrix = match[2].match(/coh-color-matrix\(([^)]+)\)/i)?.[1].split(',').map(Number);
        const diagonal = [0, 6, 12, 18];
        if (matrix?.length === 20 && matrix[18] === 1 && matrix.every((value, index) =>
          diagonal.includes(index) ? Number.isFinite(value) && value >= 0 && value <= 1 : value === 0)) {
          markupTints.set(tag, diagonal.slice(0, 3).map(index => matrix[index] * 255));
        } else {
          markupTints.delete(tag);
        }
      }
    }
    const css = path.join(root, 'components/firmware/css/firmware.css');
    if (!fs.existsSync(css)) continue;
    const selector = /\.icon_bkg\.(fw_[\w-]+)\s*\{[^}]*?url\(["']?coui:\/\/uiresources\/(_shared\/assets\/[\w/-]+\.png)["']?\)/gi;
    for (const match of fs.readFileSync(css, 'utf8').matchAll(selector)) {
      firmwareIcons.set(match[1].toLowerCase(), match[2].toLowerCase());
    }
  }
  const server = http.createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/balance-version') {
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify(balanceIdentity));
      return;
    }
    const requestedArt = request.url.startsWith('/card-art/') ? request.url.slice('/card-art/'.length) : null;
    const relative = requestedArt && [...pearlAssets].find(file => file.toLowerCase() === requestedArt.toLowerCase());
    if (request.method === 'GET' && relative) {
      try {
        const png = await fs.promises.readFile(path.resolve(uiRoot, '..', relative));
        response.writeHead(200, { 'Content-Type': 'image/png' }).end(png);
      } catch {
        response.writeHead(404).end();
      }
      return;
    }
    if (request.method === 'GET' && request.url === raidBadgeUrl) {
      try {
        const png = await fs.promises.readFile(raidBadgePath);
        response.writeHead(200, { 'Content-Type': 'image/png' }).end(png);
      } catch {
        response.writeHead(404).end();
      }
      return;
    }
    const corpoIcon = request.url.match(/^\/card-art\/corpo_hacker_icons\/passives\/(loveless_passive_[a-z]+_\d+\.png)$/);
    const rogueGlyph = rogueIcons.get(request.url) || portraitPaths.get(request.url);
    const corpoGlyph = request.url === '/card-art/corpo_hacker_icons/markup_icons/ico_corpo_symbiosis.png';
    const cashIcon = request.url.match(/^\/card-art\/skill_icons\/passives\/(c4sh_passive_[a-z]+_\d+\.png)$/);
    if (request.method === 'GET' && (corpoIcon || corpoGlyph || cashIcon || rogueGlyph)) {
      try {
        const png = await fs.promises.readFile(rogueGlyph ? rogueGlyph : cashIcon ?
          path.resolve(corpoRoot, '../../skill_icons/passives', cashIcon[1]) : corpoGlyph ?
          path.resolve(corpoRoot, '../markup_icons/ico_corpo_symbiosis.png') : path.join(corpoRoot, corpoIcon[1]));
        response.writeHead(200, { 'Content-Type': 'image/png' }).end(png);
      } catch {
        response.writeHead(404).end();
      }
      return;
    }
    const asset = request.url.match(/^\/card-art\/((?:item_card\/assets|_shared\/assets|components\/rarity_pips\/assets)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.png|_shared\/fonts\/Industry-(?:Bold|Demi|Medium|MediumItalic)\.ttf)$/);
    if (request.method === 'GET' && asset) {
      try {
        const read = root => fs.promises.readFile(path.join(root, asset[1].replace(/^_shared\//, '_Shared/')));
        const bytes = await read(uiRoot).catch(error => {
          if (error.code !== 'ENOENT') throw error;
          return read(sharedRoot);
        });
        response.writeHead(200, { 'Content-Type': asset[1].endsWith('.ttf') ? 'font/ttf' : 'image/png' }).end(bytes);
      } catch {
        response.writeHead(404).end();
      }
      return;
    }
    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
      return;
    }
    if (request.method === 'GET' && request.url === '/card-view.js') {
      response.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' }).end(viewScript);
      return;
    }
    if (request.method !== 'POST' || request.url !== '/decode') {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      let body = '';
      for await (const chunk of request) {
        body += chunk.toString('utf8');
        if (body.length > Math.min(16384,Number(process.env.CARD_BODY_LIMIT)||16384)) {
          response.writeHead(413).end(JSON.stringify({ error: 'Input exceeds 16 KiB.' }));
          return;
        }
      }
      const item = decode(body);
      item.markupIcons = Object.fromEntries(markupIcons);
      item.markupTints = Object.fromEntries(markupTints);
      for (const firmware of item.presentation.firmware) {
        const ident = firmware.ref.match(/^firmware'([^']+)'$/i)?.[1].toLowerCase();
        firmware.icon = firmwareIcons.get(ident) ||
          (ident === 'fw_raid1_skillcraft' && fs.existsSync(raidBadgePath) ? raidBadge : null);
      }
      response.end(JSON.stringify(item));
    } catch (error) {
      response.writeHead(400).end(JSON.stringify({ error: error.message }));
    }
  });
  server.listen(0, '127.0.0.1', () => console.log(`Open http://127.0.0.1:${server.address().port}`));
}
module.exports = { decode, formatLargeField };

const { cardIdentity } = require('./card-identity.cjs');



