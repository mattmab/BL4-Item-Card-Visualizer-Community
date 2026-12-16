(function (scope) {
  const symbiosisGlyph = 'corpo_hacker_icons/markup_icons/ico_corpo_symbiosis.png';
  function plainText(text) {
    return text.replace(/\[newline\]/gi, '\n').replace(/\[\/?[a-z_0-9]+\]/gi, '');
  }

  function readableRef(value) {
    return String(value || 'Unknown').replace(/^[^']+'([^']+)'$/, '$1').replaceAll('_', ' ');
  }

  // Ordinary six-digit DPS rounds. Heavy ordnance uses compactCardNumber. Other
  // magnitudes and capacity labels have separate formatting evidence.
  // Display only. Unit transitions follow the provisional magazine bands.
  function compactCardNumber(text) {
    if (text?.startsWith('≈')) return '≈' + compactCardNumber(text.slice(1));
    const m = /^([0-9,]+)( [×x] [0-9,]+)?$/.exec(text);
    if (!m) return text;
    const n = Number(m[1].replaceAll(',', ''));
    if (n < 100000 || !Number.isFinite(n)) return text;
    const million = n >= 10000000;
    return number.format(Math.floor(n / (million ? 1000000 : 1000))) +
      (million ? 'M' : 'k') + (m[2] || '');
  }

  function compactDps(value) {
    // Ordinary headline only. Native observations support rounding in these bands.
    if (value >= 1000000 && Number.isFinite(value)) {
      const millions = value >= 10000000;
      return number.format(Math.round(value / (millions ? 1000000 : 1000))) + (millions ? 'M' : 'k');
    }
    return Number.isFinite(value) && value >= 100000 && value < 1000000
      ? number.format(Math.round(value / 1000)) + 'k' : null;
  }

  function compactMagazine(value) {
    // Capture evidence brackets these thresholds; the exact native cutoffs are unknown.
    if (value >= 10_000_000) return number.format(Math.round(value / 1_000_000)) + 'M';
    if (value >= 100_000) return number.format(Math.round(value / 1_000)) + 'k';
    return null;
  }

  // Capacity captures show whole thousands at six digits. The cutoff
  // between 81,036 and 124,762 is provisional. Keep raw values in the model.
  function compactCapacity(value) {
    return Number.isFinite(value) && value >= 100_000 && value < 1_000_000
      ? number.format(Math.round(value / 1000)) + 'k' : null;
  }

  const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 8 });
  const signed = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 8, signDisplay: 'exceptZero' });
  const attributeLabels = {
    weapon_damage: 'Damage', weapon_fire_rate: 'Fire rate', weapon_reload_time: 'Reload time',
    weapon_magazine_size: 'Magazine capacity', weapon_ammo_per_shot: 'Ammo per shot',
  };

  function modifierRow(input) {
    const address = input.proposed;
    const label = readableRef(input.attribute);
    const evidence = input.operationEvidence;
    const value = evidence?.value ?? input.cookedValue ?? input.baseFormula?.candidate;
    const mode = { 1: 'Primary', 2: 'Alternate', 3: 'Primary and alternate' }[input.useModeMask];
    const operation = evidence?.operation || {
      OverrideBaseValue: 'Base value', ScaleMultiply: 'Multiplier',
      PreAdd: 'Add before scaling', PostAdd: 'Add after scaling',
    }[input.operation] || input.operation || 'Implicit operation';
    const resolved = Number.isFinite(value) || evidence?.operation === 'Paired augment';
    let text = input.sourceAttribute ? 'From ' + readableRef(input.sourceAttribute) : 'Unresolved';
    if (resolved) {
      if (evidence?.operation === 'Paired augment') text = 'Counted once';
      else if (evidence) text = signed.format(value * 100) + '%';
      else if (input.operation === 'ScaleMultiply') text = '×' + number.format(value);
      else if (input.operation === 'PreAdd' || input.operation === 'PostAdd') text = signed.format(value);
      else text = number.format(value);
    }
    return {
      label: attributeLabels[label.toLowerCase().replaceAll(' ', '_')] || label,
      text,
      context: [operation, mode, !evidence && input.cookedValue == null && resolved ? 'Formula candidate' : '']
        .filter(Boolean).join(' · '),
      detail: [address && [address.datatable, address.rowname, address.columnname].filter(Boolean).join(' / '),
        !resolved && input.tableCell && 'Table cell ' + input.tableCell, evidence?.detail,
        ...input.reasons.filter(reason => !evidence || reason !== 'Default operation requires runtime verification')]
        .filter(Boolean).join('\n'),
    };
  }

  function partKind(key) {
    const match = key.match(/(?:^|[_.:/-])(body|barrel|magazine|mag|grip|stock|sight|scope|foregrip|element|receiver|accessory|firmware|material)(?=$|[_.:/\d-])/i);
    const name = match?.[1].toLowerCase();
    if (!name) return '';
    return name === 'mag' ? 'Magazine' : name[0].toUpperCase() + name.slice(1);
  }

  function partBreakdown(item) {
    const modifiers = new Map(), aspects = new Map(), descriptions = new Map();
    function append(index, key, value) {
      const rows = index.get(key) || [];
      rows.push(value);
      index.set(key, rows);
    }
    for (const input of item.modifierInputs) append(modifiers, input.origin ?? input.part, input);
    for (const aspect of item.aspects) append(aspects, aspect.origin ?? aspect.part, aspect);
    for (const stat of item.presentation.stats) {
      const text = stat.display || stat.cookedText || stat.template;
      if (!text) continue;
      for (const part of stat.sourceParts || []) append(descriptions, part, {
        text: plainText(text), state: stat.note || (stat.visibility === 'hidden' ? 'Hidden by condition' :
          stat.visibility === 'unresolved' ? 'Visibility unresolved' :
            !stat.display && !stat.cookedText ? 'Contains unresolved values' : ''),
      });
    }
    const occurrences = new Map();
    return [...item.parts, ...(item.inherited || [])].map(part => {
      const candidate = part.candidates.length === 1 ? part.candidates[0] : null;
      if (!candidate) return { label: part.block, detail: part.candidates.length ?
        'Ambiguous: ' + part.candidates.map(row => row.key).join(', ') : 'Unresolved part', rows: [] };
      const { key } = candidate;
      const prior = occurrences.get(key) || 0;
      occurrences.set(key, prior + 1);
      const origin = part.origin ?? key;
      const rows = (modifiers.get(origin) || []).map(modifierRow);
      for (const { value, unresolved } of aspects.get(origin) || []) {
        for (const point of value.statmodifiers || []) {
          rows.push({ label: readableRef(point.stattagname) + ' stat points',
            text: point.modifiervalue?.constant ?? 'Contextual value',
            detail: point.modifiervalue?.datatablevalue?.datatable });
        }
        if (value.behavior?.structtype) {
          rows.push({ label: 'Behavior', text: readableRef(value.behavior.structtype).split('.').at(-1),
            detail: value.usemodetag });
        }
        for (const reason of unresolved) rows.push({ label: 'Aspect inheritance', text: reason });
      }
      for (const description of descriptions.get(key) || []) {
        rows.push({ label: 'Description', text: description.text, detail: description.state });
      }
      return { label: key, kind: part.kind || partKind(key), detail: part.kind ? [part.kind, candidate.layer != null && 'NCS layer ' + candidate.layer].filter(Boolean).join(' · ') : `Serial block ${part.block} · NCS layer ${candidate.layer}`,
        rows: prior && part.origin == null ? [] : rows, repeated: prior > 0 };
    });
  }

  function isCardEffect(item, row) {
    const group = row.group?.toLowerCase();
    return row.visibility !== 'hidden' &&
      (group === "ui_stat_group'secondary'" ||
        item.identity?.type === 'enhancement' && group === "ui_stat_group'primary'" ||
        item.identity?.type === 'classmod' && group === "ui_stat_group'text'") &&
      Boolean(row.display || row.cookedText || row.template);
  }

  function model(item, { includeParts = true } = {}) {
    const resolvedName = item.properties.find(field => field.label === 'Name' &&
      field.display && field.display !== 'Unresolved')?.display;
    const titles = [...new Set((item.presentation.titles || []).map(entry => entry.text).filter(Boolean))];
    const partialTitle = item.presentation.partialTitle || (titles.length === 1 ? titles[0] : null);
    let title = resolvedName || partialTitle || item.identity?.typeLabel || 'Unknown item';
    // Keep long repeated estimates available verbatim in the inspector.
    if (resolvedName && [...title.replace(/^≈/, '')].length>512 &&
        item.properties.some(p=>p.label==='Name' && p.resolution==='estimated')) {
      title=title.replace(/^≈/,'').replace(/(\S+)(?: \1(?= |$)){2,}/gu,
        (run,word)=>word+' ×'+run.split(' ').length);
      title='≈'+title;
    }
    const nameNote = item.properties.some(p => p.label === 'Name' && p.resolution === 'estimated') ?
      'Estimated name' : resolvedName ? '' : partialTitle ? 'Full name unresolved' : 'Item name unresolved';
    const level = item.level ?? `Unresolved for header kind ${item.headerKind}`;
    const visible = item.presentation.stats.filter(row => isCardEffect(item, row));
    // Observed licensed ammo switcher / charge magazine ties. Exchange only
    // these positions without moving unrelated rows or changing visibility.
    const magazine = visible.findIndex(row => /^ui_stat'uistat_lp_bor_mag'$/i.test(row.ref));
    // A manufacturer row beyond the native display window does not
    // participate in the switcher tie. Retain every row for rendering.
    const secondaryCount = visible.filter(r => /^ui_stat_group'secondary'$/i.test(r.group)).length;
    if (magazine >= 0 && (secondaryCount > 4 || !visible.some(row => row.group === visible[magazine].group &&
        row.priority > visible[magazine].priority && !row.sourceParts?.length))) {
      const mag = visible[magazine];
      const switcher = visible.findIndex(row => (/^ui_stat'uistat_lp_dad_(ps|sg)'$/i.test(row.ref) || (secondaryCount===3 && /^ui_stat'uistat_lp_dad_smg'$/i.test(row.ref))) &&
        row.group === mag.group && row.priority === mag.priority && row.slotOrder === mag.slotOrder);
      if (switcher > magazine) [visible[magazine], visible[switcher]] = [visible[switcher], mag];
    }
    // Native tied licensed rows put sticky, then its adjacent Atlas dart
    // (when present), ahead of the shield. Preserve other ties and duplicates.
    const sticky = visible.findIndex(row => /^ui_stat'uistat_lp_tor_sticky'$/i.test(row.ref));
    if (sticky > 0 && /^ui_stat'uistat_lp_hyp_shield_/i.test(visible[sticky - 1].ref)) {
      const shield = visible[sticky - 1];
      const tied = row => row && row.priority === shield.priority &&
        row.group === shield.group && row.slotOrder === shield.slotOrder;
      const dart = visible[sticky + 1];
      const count = tied(dart) && /^ui_stat'uistat_lp_atlas_dart_desc'$/i.test(dart.ref) ? 2 : 1;
      if (tied(visible[sticky])) {
        visible.splice(sticky - 1, 1);
        visible.splice(sticky - 1 + count, 0, shield);
      }
    }
    // Two tied augments display in reverse encounter order, even when the
    // secondary repair-kit part occurs first. Preserve larger selections.
    const pairRef = item.identity?.type === 'repair_kit' ? /^ui_stat'uistat_repkit_aug_/i :
      item.identity?.type === 'heavy_weapon_gadget' ? /^ui_stat'uistat_hw_\w+_barrel_/i : null;
    if (pairRef) {
      const pair = visible.filter(row => pairRef.test(row.ref));
      const isolated = item.identity.type !== 'repair_kit' ||
        visible.filter(row => row.group === pair[0]?.group).length === 2;
      if (isolated && pair.length === 2 && pair.every(row => row.sourceParts?.length === 1) &&
          pair[0].priority === pair[1].priority && pair[0].group === pair[1].group &&
          pair[0].slotOrder === pair[1].slotOrder) {
        const [a, b] = pair.map(row => visible.indexOf(row));
        [visible[a], visible[b]] = [pair[1], pair[0]];
      }
    }
    // Native small-array selection moves the first maximum to the tail on
    // each pass. A stable priority sort alone loses the resulting tie order.
    const bonuses = visible.filter(row => /^ui_stat'uistat_classmod_stat_/i.test(row.ref));
    if (item.identity?.type === 'classmod' && bonuses.length > 1 && bonuses.length <= 8 &&
        bonuses.every(row => row.group === bonuses[0].group && Number.isFinite(row.priority))) {
      const positions = bonuses.map(row => visible.indexOf(row));
      for (let end = bonuses.length - 1; end > 0; end--) {
        let max = 0;
        for (let i = 1; i <= end; i++) {
          if (bonuses[i].priority > bonuses[max].priority) max = i;
        }
        [bonuses[max], bonuses[end]] = [bonuses[end], bonuses[max]];
      }
      positions.forEach((position, i) => { visible[position] = bonuses[i]; });
    }
    // Tied Torgue magazine, underbarrel and licensed barrel rows in
    // single-source groups. Manufacturer rows can change the native tie order.
    const tieSlots = new Map();
    const secondary = visible.filter(r => /^ui_stat_group'secondary'$/i.test(r.group));
    const tiedRows = secondary.filter(r => r.priority === 0);
    // For an isolated two-row magazine/underbarrel tie the native
    // pair is reversed. A third secondary row changes the ordering.
    if (secondary.length === 2 && tiedRows.length === 2 &&
        tiedRows[0].slotOrder === -2 && tiedRows[1].slotOrder === -1 &&
        tiedRows.every(r => r.sourceParts?.length === 1) &&
        /^part_underbarrel_/i.test(tiedRows[1].sourceParts[0])) {
      tieSlots.set(tiedRows[1], -3);
    }
    if (tiedRows.length === 2 && tiedRows.every(r => r.sourceParts?.length === 1 && r.slotOrder === 0)) {
      const under = tiedRows.find(r => /^part_underbarrel_/i.test(r.sourceParts[0]));
      const barrel = tiedRows.find(r => /^part_barrel_licensed_/i.test(r.sourceParts[0]));
      if (under && barrel) tieSlots.set(under,-1);
    }
    if (tiedRows.length === 3 && secondary.every(r => r.priority <= 0) &&
        tiedRows.every(r => r.sourceParts?.length === 1)) {
      const slots = [/^part_mag_torgue_(normal|sticky)(?:_|$)/i, /^part_underbarrel_/i, /^part_barrel_licensed_/i]
        .map(pattern => tiedRows.find(r => pattern.test(r.sourceParts[0])));
      if (slots.every(Boolean)) {
        // When two higher-priority effects consume the first two slots,
        // the underbarrel leads the remaining magazine pair.
        if (secondary.length === 5 && secondary.filter(r => r.priority < 0).length === 2)
          [slots[0],slots[1]] = [slots[1],slots[0]];
        slots.forEach((row,i) => tieSlots.set(row,i-2));
      }
    }
    // Native observations with three pairs of priorities retain the
    // leading pair in source order and reverse the next tied pair.
    // Leave the two additional descriptions in their existing order.
    const sourceRanks = new Map();
    // AI items with a repeated legendary source after a tied pearl group
    // surface the tail first. Keep every source for the extended card.
    if (item.identity?.type === 'weapon_ai_custombase') {
      const tied = secondary.filter(row => row.priority === -1);
      const tail = tied.at(-1);
      // The native four-slot selection rotates an all-pearl tie.
      if (tied.length > 4 && tied.every(r => /^ui_stat'uistat_pearl_/i.test(r.ref)))
        tied.forEach((row,i) => sourceRanks.set(row,i === 0 ? 3 : i < 4 ? i-1 : i));
      if (tied.length > 4 && tail?.sourceParts?.length === 1 &&
          (item.parts || []).filter(p => p.candidates?.length === 1 &&
            p.candidates[0].key.toLowerCase() === tail.sourceParts[0].toLowerCase()).length > 1 &&
          !/^ui_stat'uistat_pearl_/i.test(tail.ref) &&
          tied.slice(-4,-1).every(row => /^ui_stat'uistat_pearl_/i.test(row.ref)))
        tied.forEach((row,index) => sourceRanks.set(row,-index));
    }
    if (item.identity?.type?.startsWith('weapon_') &&
        secondary.every(r => r.sourceParts?.length === 1)) {
      const [a,b,c,d,e,f] = secondary;
      if (secondary.length === 6 && a.priority === f.priority &&
          b.priority === c.priority && d.priority === e.priority &&
          a.priority < b.priority && b.priority < d.priority) {
        [a,f,c,b].forEach((r,i) => sourceRanks.set(r,i));
      }
      // Scope to a normal-priority middle row. Switcher ties already moved above.
      if (secondary.length === 3 && b.priority === 0 && a.priority < b.priority &&
          (c.priority === a.priority || c.priority === b.priority)) {
        sourceRanks.set(c,-1);
        sourceRanks.set(c.priority === a.priority ? a : b,0);
      }
    }
    // Charge manufacturer descriptions preserve encounter order among
    // normal-priority parts in short groups. Switchers have separate ties.
    const chargeTail = secondary.at(-1);
    if (secondary.length <= 4 && tiedRows.length > 1 &&
        chargeTail?.priority === 10 && /^ui_stat'uistat_manu_(ord|bor_mag)'$/i.test(chargeTail.ref) &&
        tiedRows.every(r => r.sourceParts?.length === 1)) {
      tiedRows.forEach((row,index) => sourceRanks.set(row,index));
    }
    // Tediore alternatives share a source and priority. A selected second
    // variant precedes a tied source in the observed four-variant groups.
    if (tiedRows.length === 2 && tiedRows.every(r => r.sourceParts?.length === 1)) {
      const selected = tiedRows.find(r => /^ui_stat'uistat_manu_ted_/i.test(r.ref));
      if (selected) {
        const variants = item.presentation.stats.filter(r => r.group === selected.group &&
          r.priority === selected.priority && r.sourceParts?.length === 1 &&
          r.sourceParts[0] === selected.sourceParts[0] && /^ui_stat'uistat_manu_ted_/i.test(r.ref));
        if (variants.length === 4 && variants[1] === selected &&
            variants.every(r => r.visibility === (r === selected ? 'visible' : 'hidden'))) {
          sourceRanks.set(selected,-1);
        }
      }
    }
    if (item.identity?.type === 'enhancement') {
      const cores = visible.filter(r => /^ui_stat'uistat_enh_core_/i.test(r.ref));
      if (cores.length >= 2 && cores.every(r => r.sourceParts?.length === 1 &&
          r.group === cores[0].group && r.priority === cores[0].priority && r.slotOrder === cores[0].slotOrder) &&
          !(cores.length === 2 && /_trackerantenna'$/i.test(cores[0].ref) && /_sureshot'$/i.test(cores[1].ref)))
      {
        if (cores.length <= 8) cores.forEach((r,i) => sourceRanks.set(r,i || cores.length));
        else if (cores.length > 16) {
          const mid = Math.floor(cores.length / 2);
          cores.forEach((r,i) => sourceRanks.set(r,i === 0 ? mid : i === mid ? 0 : i));
        }
      }
    }
    // Native small groups move the first maximum to the end before truncation.
    const original = item.presentation.stats.filter(row => secondary.includes(row));
    // Partition in encounter order. Equal rows between the scans stay in place.
    const group=item.presentation.stats.filter(s=>s.group?.toLowerCase()==="ui_stat_group'secondary'");
    const clean=group.length===original.length && original.every(s=>s.visibility==='visible');
    const pr=original.map(s=>s.priority), count=x=>pr.filter(p=>p===x).length;
    const pearls=original.filter(s=>/^ui_stat'uistat_pearl_/i.test(s.ref)).length;
    const family=item.identity?.type;
    // The suppressed manufacturer participates in the pivot but consumes no slot.
    const elementBeforePower=()=>{
      for(const part of item.parts||[]){
        const key=part.candidates?.length===1?part.candidates[0].key:'';
        if(/elemental_power/i.test(key))return false;
        if(/^part_(fire|shock|radiation|cryo|corrosive|normal)$/i.test(key))return true;
      }
      return false;
    };
    const latentManufacturer=family==='grenade_gadget' && group.length===original.length+1 &&
      group.length<=128 && original.length>17 && group[0].visibility==='hidden' &&
      /^ui_stat'uistat_grenade_manu_/i.test(group[0].ref) && group[0].priority===0.4 &&
      pearls===6 && elementBeforePower() && group.slice(-6).every(s=>s.priority===-1 && /^ui_stat'uistat_pearl_/i.test(s.ref));
    const extra=latentManufacturer || original.length<=128 && (family==='energy_shield' ||
      (clean && family?.startsWith('weapon_') && pr[0]===-1 &&
        ((count(-1)>=0.75*pr.length && count(10)>=2) || (count(-1)===2 && count(0.1)>0 && count(0.4)>0))) ||
      (family==='repair_kit' && Math.min(...pr)===-1 && (clean||pr.at(-1)===0)) ||
      (clean && family==='classmod' && (count(-1000)>=6 || (count(-1000)===5 && original.length>16)) && Math.max(...pr)<=10 && pr[0]!==-1000) ||
      (clean && pearls===6 && (family==='grenade_gadget' || (family?.startsWith('weapon_') && count(-1)>=8 && pr.filter(v=>v>=10).length>=2))));
    if (original.length>8 && original.length<=128 &&
        (extra || ['enhancement','heavy_weapon_gadget'].includes(item.identity?.type) ||
         (item.identity?.type==='classmod' && original.filter(row=>row.priority===-1000).length<=4) ||
         (['energy_shield','armor_shield'].includes(item.identity?.type) && original.length<=17) ||
         
         (item.identity?.type==='grenade_gadget' && original.length<=17)) &&
        original.every(row=>Number.isFinite(row.priority))) {
      const split=clean && family==='classmod' && pr[0]===1 && pr.at(-1)===-1000 && count(-1000)>=5 &&
        pr.every(v=>[1,2,-1000].includes(v)) && pr.filter((v,i)=>v===-1000 && pr[i-1]!==-1000).length===2;
      const stable=clean && family==='grenade_gadget' && pearls===6 && Math.min(...pr)>=-1 &&
        count(0.3)>=pearls && pr.slice(-6).every(v=>v===-1);
      const sortGroup = rows => {
        if(stable && rows.length<=8)return rows.sort((a,b)=>a.priority-b.priority);
        if (rows.length<=8) {
          for (let j=rows.length-1;j>0;j--) {
            let k=0;
            for(let i=1;i<=j;i++) if(rows[i].priority>rows[k].priority) k=i;
            [rows[j],rows[k]]=[rows[k],rows[j]];
          }
          return rows;
        }
        const mid=Math.floor(rows.length/2);
        [rows[0],rows[mid]]=[rows[mid],rows[0]];
        let l=1,h=rows.length-1;
        while(l<=h){
          while(l<rows.length && rows[l].priority<=rows[0].priority) l++;
          while((split?h>=l:h>0) && rows[h].priority>=rows[0].priority) h--;
          if(l<h) [rows[l],rows[h]]=[rows[h],rows[l]];
        }
        [rows[0],rows[h]]=[rows[h],rows[0]];
        return [...sortGroup(rows.slice(0,h)),...rows.slice(h,l),...sortGroup(rows.slice(l))];
      };
      sortGroup(latentManufacturer ? group : original).filter(row=>row.visibility!=='hidden').forEach((row,i)=>sourceRanks.set(row,i));
    }
    const topCount = original.filter(row=>row.priority===-1).length;
    const limitedGroup = original.every(row=>row.priority>=-1 && row.priority<=1);
    const smallWeapon = (clean && ((original.length>=7 && topCount===3) || count(0.4)>=3)) || limitedGroup && ((original.length===5 && topCount>0 && topCount<=2 || original.length===5 && topCount===3 && count(1)===1 && count(0)===1 && group.length>original.length) ||
      (original.length===6 && topCount===4 && original.some(row=>row.priority===1) && original.some(row=>row.priority===0)));
    if ((original.length >= 5 || (clean && family==="heavy_weapon_gadget" && original.length===4 && count(0.4)===3)) && original.length <= 8 && item.identity?.type &&
        (!item.identity.type.startsWith('weapon_') || smallWeapon) && original.every(row => Number.isFinite(row.priority)) &&
        !original.some(row => /^ui_stat'uistat_classmod_stat_/i.test(row.ref) && item.identity.type.endsWith('_shield'))) {
      for (let j=original.length-1;j>0;j--) {
        let k=0;
        for (let i=1;i<=j;i++) if (original[i].priority>original[k].priority) k=i;
        [original[j],original[k]]=[original[k],original[j]];
      }
      original.forEach((row,i)=>sourceRanks.set(row,i));
    }
    const counts = new Map(), ids = new Map(), ambiguous = new Set();
    for (const p of item.parts || []) {
      for (const c of p.candidates || []) {
        const k = c.key.toLowerCase(), id = p.scope + ':' + String(p.block).split(':').at(-1);
        if (p.candidates.length !== 1 || (ids.has(k) && ids.get(k) !== id)) ambiguous.add(k);
        ids.set(k,id);
        counts.set(k,(counts.get(k) || 0) + 1);
      }
    }
    let explained = false;
    const effects = visible.sort((a, b) => Number(a.group?.toLowerCase() === "ui_stat_group'text'") -
        Number(b.group?.toLowerCase() === "ui_stat_group'text'") ||
        (a.priority || 0) - (b.priority || 0) ||
        ((sourceRanks.get(a) ?? 0) - (sourceRanks.get(b) ?? 0)) ||
        Number(!/^ui_stat'uistat_pearl_/i.test(a.ref)) - Number(!/^ui_stat'uistat_pearl_/i.test(b.ref)) ||
        (tieSlots.get(a) ?? a.slotOrder ?? 0) - (tieSlots.get(b) ?? b.slotOrder ?? 0))
      .map(row => {
        let richText = row.display || row.cookedText ||
          (row.partialText || row.template)
            .replace(/(?:\{[^{}]+\}|\$VALUE\$)(s\b|%|cm\b)/g, '?$1')
            .replace(/\{[^{}]+\}|\$VALUE\$/g, 'Unknown')
            .replace(/UnknownxUnknown/g, 'Unknown × Unknown');
        const copies = [...new Set((row.sourceParts || []).map(k => k.toLowerCase()))]
          .filter(k => !ambiguous.has(k) && counts.get(k) > 1).map(k => '×' + counts.get(k));
        const explain = copies.length && !explained;
        if (copies.length) {
          richText += '  ' + (copies.length > 1 && new Set(copies).size === 1
            ? copies[0] + ' each (' + copies.length + ' parts)' : copies.join(' / '));
          explained = true;
        }
        return {
        ref: row.ref,
        nativeVisible:row.visibility==='visible',
        nativeRich:row.display || row.cookedText || richText.split('  ×')[0],
        group: row.group,
        icon: row.icon,
        textState: row.textState,
        resolved: row.visibility === 'visible' && Boolean(row.display || row.cookedText),
        text: plainText(richText).replace(/\s+/g, ' ').trim(),
        richText,
        missingArguments: Object.entries(row.arguments || {}).filter(([,arg])=>arg.reason)
          .map(([key,arg]) => ({key, attribute:arg.attribute, reason:arg.reason})),
        note: [row.visibility === 'unresolved' ? 'Visibility unresolved.' : '',
          !row.display && !row.cookedText ? 'Effect contains unresolved values.' : '',
          explain ? '× counts stacked copies per part. Bonuses may not stack.' : ''].filter(Boolean).join(' '),
        };
      });
    const hiddenEffects = item.presentation.stats.filter(row =>
      row.group?.toLowerCase() === "ui_stat_group'secondary'" &&
      row.visibility === 'hidden' && row.decision?.rule === 'explicit-exclusion' &&
      row.decision.sources.some(s => s.applied) && (row.display || row.cookedText))
      .map(row => ({ref:row.ref, icon:row.icon, decision:row.decision, sourceParts:row.sourceParts,
        arguments:row.arguments, richText:row.display || row.cookedText,
        text:plainText(row.display || row.cookedText), note:"BL4 intentionally hides this stat. The effect is likely disabled for this build, but gameplay is unverified."}));
    const resolvedEffects = new Set(effects.filter(effect => effect.resolved).map(effect => effect.ref.toLowerCase()));
    const passiveEffects = (item.classModPassives?.bonuses || []).filter(b => !b.emptyCoordinate).map(bonus => {
      const name = bonus.presentation?.name || 'Unresolved skill';
      const cap = bonus.maxRank ?? bonus.skillNode?.maxProgressPoints;
      const rank = (bonus.points >= 0 ? '+' : '') + bonus.points + (Number.isSafeInteger(cap) && cap > 0 ? '/' + cap : '');
      const label = rank + ' ' + name;
      const asset = bonus.presentation?.icon;
      const sharedIcon = asset?.match(/\/Game\/uiresources\/(_shared\/assets\/[\w/-]+)\./i)?.[1];
      const corpoIcon = asset?.match(/\/Game\/DLC\/Harmonica\/uiresources\/corpo_hacker_icons\/passives\/(loveless_passive_[a-z]+_\d+)\./i)?.[1];
      const cashIcon = asset?.match(/\/Game\/DLC\/Cowbell\/uiresources\/(skill_icons\/passives\/c4sh_passive_[a-z]+_\d+)\./i)?.[1];
      const icon = sharedIcon || cashIcon || (corpoIcon ? 'corpo_hacker_icons/passives/' + corpoIcon : null);
      return { ref: null, passiveKey: bonus.key, group: "ui_stat_group'Primary'",
        points: bonus.points, rank, resolved: Boolean(bonus.presentation?.name), text: label,
        richText: label, icon: icon ? icon.toLowerCase() + '.png' : null,
        note: bonus.presentation?.name ? '' : 'Skill name is unavailable.' };
    });
    effects.unshift(...passiveEffects);
    const summaryEffects = {
      Amp: "ui_stat'uistat_shieldaug_eng_amp'",
      Siphon: "ui_stat'uistat_shieldaug_eng_siphon'",
      'Overshield booster chance': "ui_stat'uistat_watts4dinner_desc'",
      'Shock damage bonus': "ui_stat'uistat_watts4dinner_desc'",
      'Damage taken increase': "ui_stat'uistat_grenade_payload_damage_amp'",
      'Damage amp duration': "ui_stat'uistat_grenade_payload_damage_amp'",
    };
    const fields = item.properties.filter(field => !['Name', 'Red text', 'Value', 'Price'].includes(field.label));
    const redText = item.properties.find(field => field.label === 'Red text');
    const typeLines = item.presentation.stats.filter(row =>
      row.visibility === 'visible' && row.group?.toLowerCase() === "ui_stat_group'typeline'");
    const classLine = item.identity?.type === 'classmod' && typeLines.length === 1 ? typeLines[0] : null;
    // The native mixed-item header takes the first visible type line.
    const importedType = ['armor_shield','energy_shield','enhancement'].includes(item.identity?.type) &&
      /^ui_stat'uistat_grenade_typeline_/i.test(typeLines[0]?.ref || '');
    const headerLine = importedType || (item.identity?.type?.startsWith('weapon_') && typeLines.length > 1) ? typeLines[0] : classLine;
    const typeIcons = [...new Set(typeLines.filter(row => row.icon &&
      (row === classLine || row.icon.startsWith('_shared/assets/ico_ui_art_item_card_type/'))).map(row => row.icon))];
    const projected = fields.find(p => p.label === 'Rarity' && p.resolution === 'estimated');
    const identity = headerLine?.display ? { ...item.identity, typeLabel:headerLine.display } : item.identity;
    return {
      title, nameNote, level, effects, hiddenEffects,
      // Only intact manufacturer runs after licensed accessories support the tie rule.
      orderedCoreBlock: (family?.startsWith('weapon_') || ['energy_shield','armor_shield'].includes(family)) && (()=>{
        const seen=new Set(); let last='',ended=false;
        for(const p of item.parts||[]){
          const k=p.candidates?.length===1?p.candidates[0].key.toLowerCase():'';
          const manufacturer=k.match(/^part_core_([^_]+)_/)?.[1];
          if(!manufacturer && family.endsWith('_shield') && k.startsWith('part_unique_'))continue;
          if(!manufacturer){if(last){ended=true;if(k.includes('licensed'))return false;}continue;}
          if(ended || (manufacturer!==last && seen.has(manufacturer)))return false;
          last=manufacturer;seen.add(last);
        }
        return !!last;
      })(),
      nativeCores: (family?.startsWith('weapon_') || ['heavy_weapon_gadget','energy_shield','armor_shield'].includes(family)) ?
        item.presentation.stats.filter(s=>s.visibility==='visible' && s.sourceParts?.length && s.group?.toLowerCase()==="ui_stat_group'primary'" &&
          /^ui_stat'uistat_enh_core_/i.test(s.ref) && (s.display || s.cookedText)).map(s=>({
           ref:s.ref,group:s.group,icon:s.icon,richText:s.display||s.cookedText,text:plainText(s.display||s.cookedText),resolved:true,note:''})) : [],
      nativeGrants:(item.classModPassives?.bonuses || []).map(b=>({key:b.key,points:b.points,empty:b.emptyCoordinate || !b.presentation?.icon,cap:b.maxRank ?? b.skillNode?.maxProgressPoints})),
      nativeText: (() => {
        const rows=item.presentation.stats.filter(s=>s.group?.toLowerCase()==="ui_stat_group'text'" && s.visibility==='visible');
        const n=rows.length;
        if(!n || n>128 || new Set(rows.map(s=>s.ref)).size!==n ||
          !rows.every(s=>s.priority===-1000 && s.textState==='resolved' && /^ui_stat'uistat_cm_/i.test(s.ref))) return null;
        const legend=item.presentation.classLegendary;
        const s=legend?.status==='resolved'?rows.find(r=>r.ref===legend.headline):rows[n===1?0:n<=8?1:Math.floor(n/2)];
        const richText=s?.display || s?.cookedText;
        return richText?{ref:s.ref,group:s.group,icon:s.icon,resolved:true,richText,text:plainText(richText),note:''}:null;
      })(),
      parts: includeParts ? partBreakdown(item) : [], identity:
        projected ? { ...identity, rarity:projected.estimate, typeLabel:projected.display+' · '+identity.typeLabel } : identity,
      typeIcon: typeIcons.length === 1 ? typeIcons[0] : null,
      firmware: item.presentation.firmware?.length === 1 ? item.presentation.firmware[0] : (() => {
        const choice = item.properties.find(p => p.label === 'Firmware' && p.resolution === 'estimated');
        const row = choice && item.presentation.firmware?.find(f => f.ref === choice.source);
        return row ? { ...row, name:choice.display } : null;
      })(),
      subtitle: [item.identity?.rarity, item.identity?.typeLabel, item.identity?.manufacturer].filter(Boolean).join(' · '),
      fields,
      unresolvedFields: [
        ...(!resolvedName ? [{ label: 'Name', reasons: [nameNote] }] : []),
        ...effects.filter(e => e.missingArguments?.length).map(e => ({
          label: e.text.split(' - ')[0],
          reasons: e.missingArguments.map(a=>a.key + ' — ' + a.reason),
        })),
        ...[...fields, ...(redText ? [redText] : [])]
          .filter(field => field.display === 'Unresolved' || (field.status === 'unresolved' && field.resolution !== 'estimated'))
          .map(field => ({ label: field.label, reasons: field.unresolved || [] })),
      ],
      cardFields: fields.filter(field => !resolvedEffects.has(summaryEffects[field.label])),
      inlineIcons: { ...item.markupIcons, symb_icon: symbiosisGlyph },
      inlineTints: item.markupTints || {},
      redText: redText?.display?.replace(/^≈/, 'Estimated - '),
      note: 'Item stats use local game data. Firmware shows the contribution from this item.',
    };
  }

  function wrap(ctx, value, width) {
    const lines = [];
    let line = '';
    for (const word of value.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > width) {
        lines.push(line);
        line = word;
      } else line = candidate;
      while (ctx.measureText(line).width > width && line.length > 1) {
        let length = 1;
        while (length < line.length && ctx.measureText(line.slice(0, length + 1)).width <= width) length++;
        lines.push(line.slice(0, length));
        line = line.slice(length);
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function wrapEffect(ctx, text, width, inlineIcons, rogue) {
    const palette = { rarity_pearl: '#95ffe3', secondary: '#33aed6', rarity_legendary: '#ffe041', shock: '#5180ff',
      corrosive: '#c5ff36', fire: '#ff944b', cryo: '#92edff', radiation: '#f8dc5c' };
    const colors = ['#bacbd0'];
    if (rogue) Object.assign(palette, { primary: '#ff8500', rd_color: '#30c7a3' });
    const lines = [[]];
    let lineWidth = 0;
    let gap = false;
    let unbrokenThrough = -1;
    const tokens = text.match(/\[\/?[a-z_0-9]+\]|[^\s\[]+|\s+|\[/gi) || [];
    const glyphFor = token => Object.hasOwn(inlineIcons, token.slice(1, -1).toLowerCase()) &&
      token.startsWith('[') && token.endsWith(']') ? inlineIcons[token.slice(1, -1).toLowerCase()] : null;
    const widthOf = token => glyphFor(token) ? 23 : ctx.measureText(token).width;
    const spaceWidth = ctx.measureText(' ').width;
    for (const [index, token] of tokens.entries()) {
      const tag = token.match(/^\[(\/?)([a-z_0-9]+)\]$/i);
      const glyph = glyphFor(token);
      if (tag && !glyph) {
        const name = tag[2].toLowerCase();
        if (!tag[1] && name === 'newline') {
          lines.push([]);
          lineWidth = 0;
          gap = false;
          unbrokenThrough = -1;
        }
        if (!tag[1] && name === 'nowrap' && index > unbrokenThrough) {
          const end = tokens.findIndex((value, position) =>
            position > index && /^\[\/(?:nowrap)\]$/i.test(value));
          if (end !== -1) {
            const words = tokens.slice(index + 1, end).filter(value =>
              glyphFor(value) || !/^\[\/?[a-z_0-9]+\]$/i.test(value));
            while (words.length && !words[0].trim()) words.shift();
            while (words.length && !words.at(-1).trim()) words.pop();
            const required = words.reduce((sum, value) => sum + (value.trim() ? widthOf(value) : spaceWidth), 0);
            if (required <= width) {
              unbrokenThrough = end;
              if (lineWidth && lineWidth + (gap ? spaceWidth : 0) + required > width) {
                lines.push([]);
                lineWidth = 0;
                gap = false;
              }
            }
          }
        }
        if (Object.hasOwn(palette, tag[2])) {
          if (tag[1] && colors.length > 1) colors.pop();
          else if (!tag[1]) colors.push(palette[tag[2]]);
        }
        continue;
      }
      if (!token.trim()) {
        gap = true;
        continue;
      }
      const space = gap && lineWidth ? spaceWidth : 0;
      const tokenWidth = widthOf(token);
      let next = index + 1;
      while (/^\[\/[a-z_0-9]+\]$/i.test(tokens[next] || '')) next++;
      const trailingPunctuation = tokens[next]?.match(/^[,.;:!?]+/)?.[0] || '';
      if (index > unbrokenThrough && lineWidth &&
          lineWidth + space + tokenWidth + ctx.measureText(trailingPunctuation).width > width &&
          !/^[,.;:!?]/.test(token)) {
        lines.push([]);
        lineWidth = 0;
      } else {
        lineWidth += space;
      }
      lines.at(-1).push({ text: token, glyph, offset: lineWidth, color: colors.at(-1) });
      lineWidth += tokenWidth;
      gap = false;
    }
    return lines;
  }

  // Ascending UI-stat priorities .5, .6, .7 in the native tertiary row.
  function tertiaryStats(fields) {
    return ['Critical damage', 'Damage radius', 'Ammo per shot']
      .map(label => fields.find(field => field.label === label)).filter(Boolean);
  }

  // Keep the subtitle and right edge fixed when the partner wordmark is wider.
  function signature(ctx, right, middle, watermark = 'mattmab') {
    const partner = watermark === 'funk';
    const brand = partner ? 'MATTMAB X FUNK' : 'MATTMAB';
    const letters = {
      F:'M0 0H20L18 5H6V9H17L16 14H6V22H0Z',
      U:'M0 0H6V17H14V0H20V18L16 22H4L0 18Z',
      N:'M0 0H6L14 12V0H20V22H14L6 10V22H0Z',
      X:'M0 0H7L10 6L13 0H20L14 11L20 22H13L10 16L7 22H0L6 11Z',
      K:'M0 0H6V8L13 0H20L11 10L20 22H13L6 13V22H0Z',
      M:'M0 22V0H6L10 10L14 0H20V22H15V10L11 19H9L5 10V22Z',
      A:'M0 22L5 0H15L20 22H14L13 18H7L6 22ZM8 13H12L10 4Z',
      T:'M0 0H20L18 5H12V22H6V5H0Z',
      B:'M0 0H16L19 3V9L16 11L20 14V19L17 22H0ZM6 4V9H13V4ZM6 13V18H14V13Z'
    };
    ctx.save();
    ctx.translate(right - 147, middle - 17);
    ctx.save();
    const pitch = partner ? 17.5 : 21.5 * .93;
    const offset = partner ? 7 * 21.5 * .93 - (brand.length - 2) * pitch - 18 : 0;
    ctx.translate(4 + offset, 0);
    for (const ch of brand) {
      if (ch === ' ') {
        ctx.translate(9, 0);
        continue;
      }
      ctx.save();
      ctx.fillStyle = ch === 'X' ? '#69c7ce' : '#b4cdd3';
      ctx.transform(partner ? .78 : .93, 0, -.18, 1, 0, 0);
      ctx.fill(new Path2D(letters[ch]), 'evenodd');
      ctx.restore();
      ctx.translate(pitch, 0);
    }
    ctx.restore();
    ctx.fillStyle = '#a6bec9';
    ctx.font = '600 11px Industry, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const line = 'ITEM CARD VISUALIZER';
    ctx.translate(1,35);
    ctx.scale(144 / ctx.measureText(line).width,1);
    ctx.fillText(line,0,0);
    ctx.restore();
  }

  const icons = {
    Damage: 'wpn_dmg', Accuracy: 'wpn_prmry_accuracy', Reload: 'wpn_prmry_reload_time',
    'Fire rate': 'wpn_prmry_fire_rate', Magazine: 'wpn_prmry_mag_size',
    'Critical damage': 'wpn_scndry_crit_hit_dmg',
    'Shots to overheat': 'wpn_prmry_shots_to_break',
    'Damage radius': 'wpn_scndry_dmg_radius',
    'Ammo per shot': 'wpn_scndry_ammo_per_shot',
    Capacity: 'shield_capacity', 'Recharge rate': 'shield_recharge_rate',
    'Recharge delay': 'shield_recharge_delay',
    'Armor segments': 'shield_armor_segments', 'Damage reduction': 'shield_dmg_reduction',
    Cooldown: 'item_cooldown', 'Grenade damage': 'gdgt_grenade_damage',
    'Instant Heal': 'repkit_prmry_health_burst', 'Heal Over Time': 'repkit_prmry_health_over_time',
    Radius: 'gdgt_grenade_radius', Charges: 'gdgt_grenade_charges',
  };
  function statLayout(card) {
    const primary = card.fields.filter(field => icons[field.label] || field.label === 'Shots to overheat');
    const dps = card.fields.find(field => field.label === 'DPS');
    const healing = card.fields.find(field => field.label === 'Healing' && field.display !== 'Unresolved');
    const headline = dps || healing;
    const wideTiles = tertiaryStats(primary);
    const mainTiles = primary.filter(field => !wideTiles.includes(field));
    if (card.identity?.typeLabel === 'Heavy Ordnance') {
      const index = mainTiles.findIndex(field => field.label === 'Cooldown');
      if (index > 0) mainTiles.unshift(...mainTiles.splice(index, 1));
    }
    return { primary, dps, healing, headline, wideTiles, mainTiles };
  }

  function nativeEffectText(text,ref,timed) {
    // Preserve raw amounts in the inspector. Native damage prose rounds thousands.
    if(/^ui_stat'uistat_(?:ub_tor_sg_01|rocketreload_desc|firewall_desc)'$/i.test(ref))
      text=text.replace(/\b(\d{1,3}(?:,\d{3})+)(?= Damage\b)/g,(s,n)=>{
        const amount=Number(n.replaceAll(',',''));
        return amount>=1e5 && amount<1e7 ? number.format(Math.round(amount/1000))+'k' : s;
      });
    if(timed && /^ui_stat'uistat_repkit_aug_(?:uni_shinywarpaint|u_alldmg|o_firerate)'$/i.test(ref))
      text=text.replace('?s','≈'+timed+'s');
    return text;
  }

  function nativeView(card) {
    const timed=card.fields.find(f=>f.label==='Heal Over Time' && f.resolution==='estimated')?.display?.match(/ over (\d+)s$/)?.[1];
    let secondary=0;
    const effects=[...(card.nativeCores||[])];
    const weapon=card.identity?.type?.startsWith('weapon_');
    if(weapon || ['energy_shield','armor_shield'].includes(card.identity?.type)){
      if(weapon && effects.length<=4) effects.reverse();
      // Empirical tied Primary permutations reproduced across multiple weapon families
      // and source reversals. Leave unsupported sizes in encounter order.
      const n=effects.length, span=(a,b)=>Array.from({length:b-a},(_,i)=>a+i);
      let order=null;
      if(weapon){
        if(n===6)order=[3,5,4,2,1,0];
        if(n===7)order=[4,6,5,3,2,0,1];
        if(n===8)order=[0,1,7,6,3,5,2,4];
        if(n===9)order=[0,1,2,8,7,6,5,4,3];
        if(n===10)order=[1,2,9,8,6,0,7,5,3,4];
        if(n===11)order=[1,2,3,0,10,9,8,5,7,6,4];
        if(n===12)order=[2,3,11,10,8,0,1,9,7,4,5,6];
        // Larger ties split into two contiguous runs around the numeric primary slots.
        if(n!==14 && n>=13 && n<=44 && (!(n%2)||n<=19)){
          const m=Math.floor(n/2)-4;
          order=n%2 ? [m,m+1,m+2,m-1,n-1,n-2,n-3,...span(0,m-1),n-6,n-4,n-5,...span(m+3,n-6)]
            : [m,m+1,n-1,n-2,n-3,n-4,...span(0,m),n-6,n-5,...span(m+2,n-6)];
        }
      }else if((n===11 || n===43) && n%2){
        const m=(n-5)/2;
        order=[m+1,m,...span(0,m),n-2,n-1,...span(m+2,n-2)];
      }
      if(order && card.orderedCoreBlock && new Set(effects.map(e=>e.ref)).size===effects.length)
        effects.splice(0,effects.length,...order.map(i=>effects[i]));
    }
    for(const e of card.effects){
      if(e.nativeVisible===false || (card.nativeText && e.group?.toLowerCase()==="ui_stat_group'text'")) continue;
      if(e.group?.toLowerCase()==="ui_stat_group'secondary'" && ++secondary>4) continue;
      const richText=e.nativeRich && nativeEffectText(e.nativeRich,e.ref,timed);
      const estimated=richText && richText!==e.nativeRich && richText.includes('≈');
      effects.push(richText?{...e,richText,text:plainText(richText),note:e.resolved?'':estimated?'Estimated duration from mixed Repkit modifiers.':e.note}:e);
    }
    if(card.nativeText)effects.push(card.nativeText);
    const replacements=new Map();
    const emptyShield=card.fields.some(f=>f.label==='Capacity' && f.display==='-');
    for(const f of card.fields){
      if(['Recharge rate','Healing','Instant Heal','Heal Over Time'].includes(f.label)){
        const display=f.display.replace(/^(≈?)([0-9,]+)(?=\/s$| over |$)/,(s,p,t)=>{
          const n=Number(t.replaceAll(',',''));
          if(f.label==='Recharge rate')return n>=1e5 && n<1e7?p+number.format(Math.round(n/1000))+'k':s;
          return n>=1e7 && Number.isSafeInteger(n)?p+number.format(Math.round(Math.fround(Math.fround(n)/1e6)))+'M':s;
        });
        if(display!==f.display)replacements.set(f,{...f,display});
      }
      if(emptyShield && f.label==='Armor segments' && f.estimate===0)replacements.set(f,{...f,display:'≈-'});
      if(f.label==='Secondary elemental damage')replacements.set(f,{...f,display:f.display.replace(/^(≈?)([0-9,]+)(?= DMG\/s$)/,(s,p,t)=>{
        const v=Number(t.replaceAll(',',''));
        return v>=1e5 && v<1e7?p+number.format(Math.round(v/1000))+'k':s;
      })});
    }
    const project=f=>replacements.get(f)||f;
    return {...card,fields:card.fields.map(project),cardFields:card.cardFields?.map(project),effects,hiddenEffects:[]};
  }

  // Mirror GdCard::TREE_COLORS for the twelve Loveless graphs. The glyph
  // filename can name a different color from the skill's tree.
  const lovelessTints = {
    assimilation: [[170,57,39], [219,131,78]],
    hackandslash: [[46,110,164], [60,175,174]],
    virology: [[46,118,95], [125,205,117]],
  };
  function lovelessTree(skill) {
    if (!skill.icon?.startsWith('corpo_hacker_icons/passives/')) return;
    const graph = skill.passiveKey?.split(',')[0].toLowerCase();
    const match = graph?.match(/^progress_corpohacker_(?:trunk_(assimilation|hackandslash|virology)|branch_(assimilation|hackandslash|virology)_0[123])$/);
    return match && (match[1] || match[2]);
  }

  async function draw(target, card, {scale = 1, presentation = 'extended', watermark = 'mattmab'} = {}) {
    const native = presentation === 'native';
    if(native) card=nativeView(card);
    const allEffects = [...card.effects, ...(card.hiddenEffects || [])];
    if (![1, 1.5, 2, 3].includes(scale)) throw new RangeError('Unsupported render scale');
    const canvas = { width: 850, height: 0 };
    const ctx = target.getContext('2d');
    const width = canvas.width - 64;
    const art = 'item_card/assets/UI_Art_Assets/';
    const separator = art + 'separator_separator_9slice.png';
    const firmwareStripe = '_shared/assets/ui_art_misc_assets/large_diagonal_lines.png';
    const gradientArt = art + 'item_card_header_background_2.png';
    // Diagonal RGB coefficients from _Shared/css/color_tint_filters.css.
    const dimTint = {
      Common: [146, 144, 168], Uncommon: [26, 137, 44], Rare: [35, 97, 176],
      Epic: [138, 26, 179], Legendary: [191, 116, 12],
    }[card.identity?.rarity];
    const rarity = { Legendary: '#ffcc4b', Epic: '#d990ff', Pearlescent: '#95ffe3',
      Rare: '#67b9ff', Uncommon: '#99db73' }[card.identity?.rarity] || '#dae8ee';
    const statIcon = name => `_shared/assets/ico_ui_art_item_stats/ico_ui_art_${name}.png`;
    const manufacturer = card.identity?.manufacturer?.toLowerCase();
    const logo = manufacturer && `_shared/assets/ui_art_manufacturer_logos/ui_art_manu_itemcard_logotype_${manufacturer}.png`;
    const mark = manufacturer && `_shared/assets/ui_art_manufacturer_logos/ui_art_manu_itemcard_logomark_${manufacturer}.png`;
    const rarityNumber = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'].indexOf(card.identity?.rarity) + 1;
    const pearl = card.identity?.rarity === 'Pearlescent';
    const pearlArt = 'DLC/Common/uiresources/dlc_rarity_pips/assets/';
    const pearlHeader = pearl ? pearlArt + 'ui_art_pearl_texture_itemcard.png' : null;
    const pips = pearl ? pearlArt + 'rarity_pip_06_pearl.png' :
      rarityNumber && `components/rarity_pips/assets/ui_art_asset/rarity_pip_0${rarityNumber}_${card.identity.rarity.toLowerCase()}.png`;
    const itemType = card.identity?.type;
    const classIconName = {
      energy_shield: 'energy_shield', armor_shield: 'armor_shield', repair_kit: 'rep_kit', weapon_sg: 'weap_shotgun',
      enhancement: 'enhancement',
      weapon_sm: 'weap_smg', weapon_ar: 'weap_assault', weapon_sr: 'weap_sniper', weapon_ps: 'weap_pistol',
    }[itemType] || (itemType === 'grenade_gadget' && manufacturer &&
      `grenade_${manufacturer === 'ripper' ? 'borg' : manufacturer}`);
    const classIcon = card.typeIcon || (classIconName &&
      `_shared/assets/ico_ui_art_item_card_type/ico_art_item_card_${classIconName}.png`);
    const classBadge = itemType === 'classmod' &&
      '_shared/assets/ico_ui_art_item_card_type/ico_art_item_card_class_mod.png';
    const resistance = card.fields.find(field => field.label === 'Elemental resistance');
    const damage = card.fields.find(field => /^(Corrosive|Cryo|Fire|Radiation|Shock) damage$/.test(field.label));
    const chance = card.fields.find(field => field.label === 'Elemental chance');
    const cryo = card.fields.find(field => field.label === 'Cryo efficiency');
    const element = (resistance?.element || (cryo ? 'cryo' : damage?.label.split(' ')[0]))?.toLowerCase();
    const elementColors = { corrosive: '#c5ff36', cryo: '#92edff', fire: '#ff944b',
      radiation: '#f8dc5c', shock: '#739aff' };
    const elementArt = Object.hasOwn(elementColors, element) && art + `item_card_element_backing_${element}.png`;
    const elementText = elementArt && (resistance?.display || cryo?.display || (damage && chance &&
      `${native ? damage.display.replace(/^≈?[\d,]+(?= DMG\/s$)/, compactCardNumber) : damage.display} | ${chance.display} Chance`));
    const elementIcon = elementText && `_shared/assets/ico_ui_art_elemental_damage/ico_ui_art_elemental_${element}.png`;
    const secondaryCryo = card.fields.find(field => field.label === 'Secondary Cryo efficiency');
    const banners = elementText ? [{ text: elementText, backing: elementArt, icon: elementIcon, element }] : [];
    if (secondaryCryo) banners.push({
      text: native ? secondaryCryo.display : `Alt fire · ${secondaryCryo.display}`,
      backing: art + 'item_card_element_backing_cryo.png',
      icon: '_shared/assets/ico_ui_art_elemental_damage/ico_ui_art_elemental_cryo.png',
      element: 'cryo',
    });
    const secondaryChance = card.fields.find(field => field.label === 'Secondary elemental chance');
    const secondaryDamage = card.fields.find(field => field.label === 'Secondary elemental damage');
    if (secondaryChance && Object.hasOwn(elementColors, secondaryChance.element)) {
      const { element, display, status } = secondaryChance;
      banners.push({
        text: `${native?'':'Alt fire · '}${secondaryDamage?.status === 'calculated' || (native && secondaryDamage?.resolution==='estimated') ? secondaryDamage.display : 'DPS unresolved'} | ${status === 'calculated' || (native && secondaryChance.resolution==='estimated') ? display + ' Chance' : 'Chance unresolved'}`,
        backing: art + `item_card_element_backing_${element}.png`,
        icon: `_shared/assets/ico_ui_art_elemental_damage/ico_ui_art_elemental_${element}.png`,
        element,
      });
    }
    // item_card.css .item_card_secondary_icon and its centered augment child.
    const tileArt = art + 'item_card_secondary_stat_background.png';
    const rem = canvas.width / 54.6;
    const tileSize = Math.round(5 * rem), iconSize = Math.round(4 * rem);
    const tileGap = Math.round(rem), tileEdge = 1.6 * rem;
    const badge = card.effects.some(lovelessTree) && art + 'item_card_passive_icon_container.png';
    const files = [art + 'item_card_background.png', art + 'item_card_header_FUI.png',
      art + 'item_card_primary_stat_background.png', art + 'item_card_dps_backing.png',
      tileArt, art + 'hash_lines_pattern_white.png', badge,
      logo, mark, pips, pearlHeader, classIcon, classBadge, separator, gradientArt, ...banners.flatMap(banner => [banner.backing, banner.icon]),
      card.firmware?.icon, card.firmware && firmwareStripe, ...allEffects.map(effect => effect.icon),
      ...new Set(allEffects.flatMap(effect => [...effect.richText.matchAll(/\[([a-z_0-9]+)\]/gi)]
        .map(match => card.inlineIcons[match[1].toLowerCase()]).filter(Boolean))),
      art + 'stat_divider.png', ...Object.values(icons).map(statIcon)].filter(Boolean);
    await Promise.all(['23px Industry', '600 30px Industry', 'italic 23px Industry']
      .map(font => document.fonts.load(font).catch(() => [])));
    const assets = new Map(await Promise.all(files.map(file => new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve([file, image]);
      image.onerror = () => resolve([file, null]);
      image.src = '/card-art/' + file;
    }))));
    function image(file, x, y, w, h) {
      const asset = assets.get(file);
      if (asset) ctx.drawImage(asset, x, y, w, h);
    }
    // This export carries premultiplied color. Canvas expects straight RGBA
    // on putImageData and applies alpha when compositing the border image.
    for (const texture of [tileArt, files[2], files[3]]) {
    const tileTexture = assets.get(texture);
    if (tileTexture) {
      const tile = document.createElement('canvas');
      tile.width = tileTexture.width;
      tile.height = tileTexture.height;
      const surface = tile.getContext('2d');
      surface.drawImage(tileTexture, 0, 0);
      const pixels = surface.getImageData(0, 0, tile.width, tile.height);
      const rgba = pixels.data;
      for (let i = 0; i < rgba.length; i += 4) {
        const alpha = rgba[i + 3];
        if (!alpha) continue;
        for (let c = i; c < i + 3; c++) rgba[c] *= 255 / alpha;
        // Retain the opacity ramp without amplifying low-alpha RGB quantization.
        if (texture === files[2]) rgba.set([20, 112, 136], i);

      }
      surface.putImageData(pixels, 0, 0);
      tile.dataset.artSource = texture;
      assets.set(texture, tile);
    }
    }
    function divider(y) {
      const asset = assets.get(separator);
      if (!asset) return;
      const slice = Math.floor(asset.width * 0.49);
      const edge = 22;
      const width = canvas.width - 56;
      ctx.drawImage(asset, 0, 0, slice, asset.height, 28, y, edge, 4);
      ctx.drawImage(asset, slice, 0, asset.width - slice * 2, asset.height,
        28 + edge, y, width - edge * 2, 4);
      ctx.drawImage(asset, asset.width - slice, 0, slice, asset.height,
        28 + width - edge, y, edge, 4);
    }
    function multiplyTint(file, rgb, target = file) {
      const asset = assets.get(file);
      if (!asset) return;
      const tinted = document.createElement('canvas');
      tinted.width = asset.width;
      tinted.height = asset.height;
      const surface = tinted.getContext('2d');
      surface.drawImage(asset, 0, 0);
      const pixels = surface.getImageData(0, 0, tinted.width, tinted.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        pixels.data[i] *= rgb[0] / 255;
        pixels.data[i + 1] *= rgb[1] / 255;
        pixels.data[i + 2] *= rgb[2] / 255;
      }
      surface.putImageData(pixels, 0, 0);
      tinted.dataset.artSource = file;
      assets.set(target, tinted);
    }
    for (const [tag, rgb] of Object.entries(card.inlineTints)) {
      const file = card.inlineIcons[tag];
      if (assets.has(file)) multiplyTint(file, rgb, `inline:${tag}`);
    }
    function nineSlice(file, x, y, width, height, edgeX, edgeY, sliceY = 0.49, rightEdge = edgeX, leftSlice = 0.49) {
      const asset = assets.get(file);
      if (!asset) return;
      const sx = Math.floor(asset.width * 0.49);
      const sy = Math.floor(asset.height * sliceY);
      const sourceX = [0, Math.floor(asset.width * leftSlice), asset.width - sx, asset.width];
      const sourceY = [0, sy, asset.height - sy, asset.height];
      const targetX = [x, x + edgeX, x + width - rightEdge, x + width];
      const targetY = [y, y + edgeY, y + height - edgeY, y + height];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          if (targetX[col] === targetX[col + 1]) continue;
          ctx.drawImage(asset, sourceX[col], sourceY[row], sourceX[col + 1] - sourceX[col],
            sourceY[row + 1] - sourceY[row], targetX[col], targetY[row],
            targetX[col + 1] - targetX[col], targetY[row + 1] - targetY[row]);
        }
      }
    }
    const title = [pearl ? '600 35px Industry, system-ui' : '600 30px Industry, system-ui', pearl ? '#e3dbd4' : '#ffffff', 40];
    const base = pearl ? ['26px Industry, system-ui', '#fff', 36] : ['23px Industry, system-ui', '#e8edf1', 32];
    const bodyStyle = native ? [pearl ? '35px Industry, system-ui' : '31px Industry, system-ui',
      base[1], pearl ? 49 : 44] : base;
    const statFont = native ? (pearl ? '29px Industry, system-ui' : '26px Industry, system-ui') : base[0];
    const note = ['18px Industry, system-ui', '#a9c4ca', 26];
    const { primary, dps, healing, headline, wideTiles, mainTiles } = statLayout(card);
    const firmware = card.firmware?.name ? card.firmware : null;
    const sections = card.cardFields.filter(field => !primary.includes(field) && field !== dps && field !== healing &&
      field !== secondaryCryo && field !== secondaryChance && field !== secondaryDamage &&
      !(firmware && field.label === 'Firmware') &&
      field.label !== 'Value' && !(elementText && (resistance ? field === resistance :
        cryo ? field === cryo : field === damage || field === chance)))
      .map(field => [`${field.label}  ${field.display}`, bodyStyle]);
    let skills = card.effects.filter(e => e.passiveKey && e.resolved && assets.get(e.icon))
      .sort((a,b) => b.points - a.points);
    if(native && card.nativeGrants){
      const byKey=new Map(skills.map(s=>[s.passiveKey,s]));
      skills=card.nativeGrants.map(b=>b.empty?{rank:(b.points>=0?'+':'')+b.points+(Number.isSafeInteger(b.cap)&&b.cap>0?'/'+b.cap:''),icon:''}:byKey.get(b.key)).filter(Boolean);
    }
    const placeholders=new Set(native ? card.nativeGrants?.filter(b=>b.empty).map(b=>b.key) : []);
    const bodyEffects = card.effects.filter(e => !skills.includes(e) && !placeholders.has(e.passiveKey));
    if (itemType === 'classmod') bodyEffects.sort((a,b) =>
      Number(b.group === "ui_stat_group'Text'") - Number(a.group === "ui_stat_group'Text'"));
    if(!native && card.nativeCores?.length){
      bodyEffects.push(...card.nativeCores.map((e,i)=>i?e:{...e,note:'Mixed item. These extra descriptions do not confirm that the effects activate.'}));
    }
    const denseCores=bodyEffects.filter(e=>/^ui_stat'uistat_enh_core_/i.test(e.ref)).length>=24;
    for (const effect of bodyEffects) {
      const core = itemType === 'enhancement' && /^ui_stat'uistat_enh_core_/i.test(effect.ref);
      const denseCore=denseCores && /^ui_stat'uistat_enh_core_/i.test(effect.ref);
      sections.push([effect.richText, denseCore ? [native?'22px Industry, system-ui':'20px Industry, system-ui',base[1],native?30:27] : bodyStyle, true, core ? classIcon : effect.icon, false, core]);
      if (effect.note) sections.push([effect.note, note]);
    }
    for (const effect of card.hiddenEffects || []) {
      sections.push(['HIDDEN   ' + effect.richText, ['21px Industry, system-ui','#aab7bc',29], true, effect.icon, true]);
      sections.push([effect.note, ['18px Industry, system-ui','#9aabb1',25]]);
    }
    const redText = card.redText && (card.redText === 'Unresolved' ? 'Red text unresolved' : card.redText);
    const redStyle = [`italic ${2 * rem}px Industry, system-ui`, '#f33a47', Math.ceil(2.4 * rem)];
    const layout = sections.map(([value, style, rich, icon, muted, core]) => {
      ctx.font = style[0];
      const gutter = core ? 56 : assets.get(icon) ? tileSize + tileGap : 0;
      const lines = rich ? wrapEffect(ctx, value, width - gutter - (core ? 12 : 0), card.inlineIcons,
        card.identity?.typeLabel === 'Rogue Class Mod') : wrap(ctx, value, width);
      return { lines, style, rich, icon, gutter, muted, core,
        rowHeight: Math.max(lines.length * style[2], gutter ? tileSize : 0) + (gutter ? tileGap : 12) };
    });
    ctx.font = redStyle[0];
    const redLines = redText ? wrap(ctx, redText, width - 12 * rem) : [];
    ctx.font = title[0];
    const nameLines = wrap(ctx, card.title, width - (pearl ? 310 : 165));
    const headerHeight = 98 + nameLines.length * 40 + (card.nameNote ? 24 : 0) + (headline ? 42 : 0);
    const tertiaryHeight = Math.round(4 * rem);
    const statsHeight = (mainTiles.length ? 106 : 0) +
      (wideTiles.length ? tertiaryHeight + Math.round(0.5 * rem) : 0);
    const thumbnailWidth = 794;
    const bodyTop = headerHeight + statsHeight + Math.ceil(skills.length / 4) * 106 + 20;
    canvas.height = bodyTop + banners.length * 60 + (firmware ? 82 : 0) + 84 +
      (redLines.length ? redLines.length * redStyle[2] + tileGap : 0) +
      layout.reduce((height, row) => height + row.rowHeight, 0);
    target.width = canvas.width * scale;
    target.height = Math.ceil(canvas.height * scale);
    ctx.scale(scale,scale);
    ctx.fillStyle = '#142530';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    image(files[0], 0, 0, canvas.width, canvas.height);
    if (pearl) {
      const body = ctx.createLinearGradient(0, headerHeight, 0, canvas.height);
      body.addColorStop(0, '#0f1e28fa');
      body.addColorStop(0.34, '#0d1a23f5');
      body.addColorStop(1, '#0e1b24f5');
      ctx.fillStyle = body;
      ctx.fillRect(8, headerHeight, canvas.width - 16, canvas.height - headerHeight - 8);
    }
    const pearlHeaderColor = ctx.createLinearGradient(18, 18, 650, headerHeight);
    pearlHeaderColor.addColorStop(0, '#126062');
    pearlHeaderColor.addColorStop(0.45, '#0e3d43');
    pearlHeaderColor.addColorStop(1, '#0e2e36');
    ctx.fillStyle = pearl ? pearlHeaderColor : '#192c36';
    ctx.fillRect(18, 18, canvas.width - 36, headerHeight - 18);
    if (dimTint) multiplyTint(gradientArt, dimTint);
    const brightTint = rarity.slice(1).match(/../g).map(channel => parseInt(channel, 16));
    multiplyTint(files[1], brightTint);
    multiplyTint(pips, brightTint);
    for (const banner of banners) multiplyTint(banner.icon, elementColors[banner.element].slice(1).match(/../g)
      .map(channel => parseInt(channel, 16)));
    ctx.save();
    ctx.globalAlpha = 0.7;
    const headerWidth = canvas.width - 36;
    if (!pearl) nineSlice(gradientArt, 18, 21, headerWidth, headerHeight - 27, headerWidth * 0.49, 39, 0.30);
    ctx.restore();
    const pearlTexture = assets.get(pearlHeader);
    if (pearlTexture) {
      const width = Math.min(46.15, 6.1 * pearlTexture.width / pearlTexture.height) * canvas.width / 54.6;
      const height = width * pearlTexture.height / pearlTexture.width;
      const x = (canvas.width - width) / 2;
      const y = headerHeight - 12 - height;
      ctx.save();
      const glow = ctx.createLinearGradient(0, y, 0, y + height);
      glow.addColorStop(0, '#d453bc00');
      glow.addColorStop(1, '#d453bc12');
      ctx.fillStyle = glow;
      ctx.fillRect(18, y, headerWidth, height);
      image(pearlHeader, x, y, width, height);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.75;
      image(pearlHeader, x, y, width, height);
      ctx.restore();
    }
    ctx.save();
    if (pearl) {
      const bleed = Math.round(0.65 * rem);
      ctx.filter = 'brightness(1.7)';
      for (let pass = 0; pass < 3; pass++)
        nineSlice(files[1], 18 - bleed, 18, canvas.width - 36 + 2 * bleed, headerHeight - 18,
          Math.round(3.15 * rem), Math.round(4.2 * rem));
    } else nineSlice(files[1], 18, 18, canvas.width - 36, headerHeight - 18, 44, 48);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = pearl ? 0.52 : 0.25;

    image(mark, canvas.width - 180, 56, 145, headerHeight - 68);
    ctx.restore();
    const thumbnail = assets.get(classIcon);
    ctx.save();

    if (thumbnail) {
      const scale = Math.min(220 / thumbnail.width, 69 / thumbnail.height);
      const w = thumbnail.width * scale;
      const h = thumbnail.height * scale;
      if (classBadge) {
        const unit = 14, x = canvas.width - 18 - 15.5 * unit, y = 24;
        image(classIcon, x, y, 6.5 * unit, 6.5 * unit);
        image(classBadge, x + 4.9 * unit, y + 3.9 * unit, 3.6 * unit, 2.85 * unit);
      } else if (pearl && dps) {
        const zoom = Math.min(272 / w, 77 / h);
        image(classIcon, canvas.width - 205 - w * zoom / 2, headerHeight - 84 - h * zoom / 2, w * zoom, h * zoom);
      } else image(classIcon, canvas.width - 183 - w / 2, 91 - h / 2, w, h);
    }
    ctx.restore();
    function drawLabel(text, x, y, ...limit) {
      if (pearl) {
        ctx.save();
        ctx.strokeStyle = '#0a2033';
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round';
        ctx.strokeText(text, x, y, ...limit);
        ctx.restore();
      }
      ctx.fillText(text, x, y, ...limit);
    }
    ctx.textBaseline = 'top';
    ctx.font = title[0];
    ctx.fillStyle = title[1];
    nameLines.forEach((line, i) => drawLabel(line, 32, 32 + i * 40));
    if (card.nameNote) {
      ctx.font = note[0];
      ctx.fillStyle = note[1];
      drawLabel(card.nameNote, 32, 32 + nameLines.length * 40);
    }
    ctx.textAlign = 'right';
    ctx.font = title[0];
    ctx.fillStyle = title[1];
    drawLabel(typeof card.level==='number' ? 'Lvl '+card.level : 'Lvl ?', canvas.width - 32, 32);
    ctx.textAlign = 'left';
    ctx.font = base[0];
    ctx.fillStyle = rarity;
    const typeY = headerHeight - (headline ? (pearl && dps ? 108 : 86) : 45);
    if (assets.get(pips)) image(pips, 32, typeY + 5, 67, 14);
    drawLabel(assets.get(pips) ? card.identity?.typeLabel || '' :
      [card.identity?.rarity, card.identity?.typeLabel].filter(Boolean).join(' · '),
    assets.get(pips) ? 106 : 32, typeY);
    if (headline) {
      const estimatedDps = dps?.resolution==='estimated' && Number.isFinite(dps.estimate) ? dps.estimate : null;
      const headlineText = healing && !dps ? compactCardNumber(headline.display) : headline.display?.includes("M") ? headline.display : estimatedDps>=100000 && estimatedDps<1e7 && itemType!=='heavy_weapon_gadget' ?
        '≈'+number.format(Math.round(estimatedDps/(estimatedDps>=1e7?1e6:1000)))+(estimatedDps>=1e7?'M':'k') :
        dps && itemType === 'heavy_weapon_gadget' ? compactCardNumber(headline.display) : (dps && compactDps(dps.value)) ?? headline.display;
      const label = `${headlineText} ${headline.label}`;
      const split = pearl && dps;
      const unitWidth = ctx.measureText(headline.label).width;
      if (split) ctx.font = '600 38px Industry, system-ui';
      const valueWidth = Math.min(375,ctx.measureText(headlineText).width);
      const backingWidth = Math.min(504,Math.ceil(split ? valueWidth + unitWidth + 50 : ctx.measureText(label).width + 28));
      const backingHeight = split ? 55 : 43;
      const top = headerHeight - backingHeight - (split ? 14 : 6);
      const edge = Math.round(1.7 * rem * 43 / (3.25 * rem));
      ctx.save();
      ctx.beginPath();
      ctx.rect(28, top, backingWidth, backingHeight);
      ctx.clip();
      nineSlice(files[3], 28, top, backingWidth, backingHeight, edge, 21, 0.49, edge, 0.5);
      ctx.restore();
      ctx.fillStyle = pearl ? '#e3dbd4' : '#fff';
      if (split) {
        drawLabel(headlineText, 50, top + 8,375);
        ctx.font = base[0];
        ctx.fillStyle = '#a1b2b5';
        drawLabel(headline.label, 58 + valueWidth, top + 19);
      } else drawLabel(label, 40, headerHeight - 40,476);
    }
    [...mainTiles, ...wideTiles].forEach((field, index) => {
      const tertiary = index >= mainTiles.length;
      const columns = tertiary ? wideTiles.length : mainTiles.length;
      const step = thumbnailWidth / columns;
      const tileWidth = step - (columns === 1 ? 0 : 5);
      const x = 28 + (tertiary ? index - mainTiles.length : index) * step;
      const row = tertiary ? Number(mainTiles.length > 0) : 0;
      const y = headerHeight + 14 + row * 106;
      const center = x + tileWidth / 2;
      const height = tertiary ? tertiaryHeight : 95;
      const pearlTile = ctx.createLinearGradient(0, y, 0, y + height);
      pearlTile.addColorStop(0, '#0d1a23');
      pearlTile.addColorStop(1, '#0e2934');
      const edge = Math.round(1.05 * height / 8.2);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tileWidth, y);
      ctx.lineTo(x + tileWidth, y + height - edge);
      ctx.lineTo(x + tileWidth - edge, y + height);
      ctx.lineTo(x + edge, y + height);
      ctx.lineTo(x, y + height - edge);
      ctx.clip();
      ctx.fillStyle = pearl ? pearlTile : '#10232f';
      ctx.fillRect(x, y, tileWidth, height);
      nineSlice(files[2], x, y, tileWidth, height, edge, Math.floor(height / 2));
      ctx.restore();
      if ((tertiary ? index - mainTiles.length : index) < columns - 1) {
        const divider = art + 'stat_divider.png';
        const asset = assets.get(divider);
        if (asset) {
          const scale = Math.min(0.6 * rem / asset.width, 2 * rem / asset.height);
          const w = asset.width * scale, h = asset.height * scale;
          image(divider, x + (tileWidth + step - w) / 2,
            y + (tertiary ? (height - h) / 2 : height - rem - h), w, h);
        }
      }
      const icon = icons[field.label];
      if (tertiary) {
        ctx.font = statFont;
        const size = 3 * rem, advance = size + 0.5 * rem;
        const metrics = ctx.measureText(field.display);
        const available = tileWidth - advance - 8;
        const left = center - (advance + Math.min(available, metrics.width)) / 2;
        image(statIcon(icon), left, y + (height - size) / 2, size, size);
        ctx.fillStyle = pearl ? '#e3dbd4' : '#fff';
        ctx.textAlign = "left";
        drawLabel(field.display, left + advance,
          y + (height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2, available);
        return;
      }
      if (icon) image(statIcon(icon), center - 25, y + 8, 50, 50);
      ctx.textAlign = 'center';
      ctx.font = statFont;
      ctx.fillStyle = pearl ? '#e3dbd4' : '#fff';
      const grenade=native && field.label==='Grenade damage' && /^(≈?)([0-9,]+)$/.exec(field.display);
      const amount=grenade ? Number(grenade[2].replaceAll(',','')) : 0;
      const display = amount>=100000 && amount<10000000 ? grenade[1]+number.format(Math.round(amount/1000))+'k' :
        field.label === 'Damage' ? compactCardNumber(field.display) :
        field.label === 'Capacity' ? compactCapacity(field.value) ?? field.display :
        field.label === 'Magazine' ? compactMagazine(field.value) ?? field.display :
        field.label === 'Radius' ? field.display.replace(/\s+cm$/, 'cm') :
        field.label === 'Recharge delay' ? field.display.replace(/s$/, '') :
        itemType === 'grenade_gadget' && field.label === 'Charges' && /^≈?\d+$/.test(field.display) ?
          `${field.display} ${/^≈?1$/.test(field.display) ? 'Charge' : 'Charges'}` : field.display;
      drawLabel(display,
        center, y + 65, tileWidth - 8);
    });
    ctx.textAlign = 'left';
    skills.forEach((skill, index) => {
      const row = Math.floor(index / 4);
      const w = thumbnailWidth / Math.min(4, skills.length - row * 4);
      const x = 28 + index % 4 * w;
      const top = headerHeight + 14 + statsHeight + row * 106;
      ctx.fillStyle = '#133341';
      ctx.fillRect(x, top, w - 4, 95);
      image(files[2], x, top, w - 4, 95);

      ctx.font = '600 30px Industry, system-ui';
      ctx.fillStyle = skill.icon.includes('_green_') ? '#87d879' :
        skill.icon.includes('_blue_') ? '#43c3c8' : '#e8edf1';
      const left = x + (w - 4 - 86 - ctx.measureText(skill.rank).width) / 2;
      const tree = lovelessTree(skill);
      if (tree && assets.get(badge)) {
        const [back, ink] = lovelessTints[tree];
        const frame = badge + ':' + tree;
        const glyph = skill.icon + ':' + tree;
        if (!assets.has(frame)) multiplyTint(badge, back, frame);
        if (!assets.has(glyph)) multiplyTint(skill.icon, ink, glyph);
        image(frame, left, top + 8, 78, 78);
        image(glyph, left + 78 * .15, top + 8 + 78 * .15, 78 * .70, 78 * .70);
        ctx.fillStyle = 'rgb(' + ink.join(',') + ')';
      } else if(skill.icon) image(skill.icon, left, top + 8, 78, 78);
      else drawLabel('?',left+32,top+31);
      drawLabel(skill.rank, left + 86, top + 31);
    });
    let y = bodyTop;
    for (const banner of banners) {
      nineSlice(banner.backing, 28, y, canvas.width - 56, 48, 16, 9);
      ctx.font = base[0];
      ctx.fillStyle = elementColors[banner.element];
      ctx.textAlign = 'center';
      const hasIcon = assets.get(banner.icon);
      const metrics = ctx.measureText(banner.text);
      const mid = y + 24;
      const iconSize = 33;
      const gap = hasIcon ? iconSize + rem : 0;
      if (hasIcon) image(banner.icon, (canvas.width - metrics.width - gap) / 2,
        mid - iconSize / 2, iconSize, iconSize);
      drawLabel(banner.text, (canvas.width + gap) / 2,
        Math.round(mid + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2));
      ctx.textAlign = 'left';
      y += 60;
    }
    for (const { lines, style: [font, color, height], rich, icon, gutter, rowHeight, muted, core } of layout) {
      if (muted) { ctx.save(); ctx.filter = 'grayscale(1)'; }
      if (core) {
        const panel = rowHeight - tileGap;
        nineSlice(files[2], 28, y, 794, panel, 12, Math.floor(panel / 2));
        if (assets.get(icon)) image(icon, 42, y + (panel - 32) / 2, 32, 32);
      } else if (gutter) {
        const inset = (tileSize - iconSize) / 2;
        nineSlice(tileArt, 32, y, tileSize, tileSize, tileEdge, tileEdge, 0.49, 0);
        const sprite = assets.get(icon);
        const scale = Math.min(iconSize / sprite.width, iconSize / sprite.height);
        const w = sprite.width * scale, h = sprite.height * scale;
        ctx.save();

        image(icon, 32 + inset + (iconSize - w) / 2, y + inset + (iconSize - h) / 2, w, h);
        ctx.restore();
      }
      // .temp_itemcard_augment_value centers the complete text block in a 5rem minimum.
      const textInset = gutter ? Math.max(0, (tileSize - lines.length * height) / 2) : 0;
      ctx.font = font;
      const metrics = gutter && ctx.measureText('Hg');
      const leading = gutter ? (height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2 : 0;
      let baseline = y + textInset + Math.round(leading);
      ctx.fillStyle = color;
      for (const line of lines) {
        if (rich) {
          for (const run of line) {
            ctx.fillStyle = muted ? color : run.color;
            const x = 32 + gutter + run.offset;
            const tint = run.glyph && `inline:${run.text.slice(1, -1).toLowerCase()}`;
            if (run.glyph) image(assets.has(tint) ? tint : run.glyph, x, baseline + (gutter ? Math.round((height - 21) / 2) - Math.round(leading) : 2), 21, 21);
            else drawLabel(run.text, x, baseline);
          }
        } else {
          drawLabel(line, 32, baseline);
        }
        baseline += height;
      }
      if (muted) ctx.restore();
      y += rowHeight;
    }
    if (firmware) {
      divider(y);
      const hasBadge = assets.get(firmware.icon);
      const labelX = hasBadge ? 109 : 32;
      if (hasBadge) image(firmware.icon, 31, y + 9, 65, 57);
      ctx.font = native ? '27px Industry, system-ui' : base[0];
      ctx.fillStyle = '#57d5fa';
      drawLabel(firmware.name, labelX, y + 10, ...(native ? [665 - labelX] : []));
      ctx.textAlign = 'right';
      ctx.font = native ? '21px Industry, system-ui' : note[0];
      const maxTiers = 3;
      const contribution = 1;
      drawLabel(`+${contribution} toward ${maxTiers}`, canvas.width - 32, y + 12);
      ctx.textAlign = 'left';
      multiplyTint(firmwareStripe, [159, 173, 176]);
      const stripe = assets.get(firmwareStripe) || assets.get(art + 'hash_lines_pattern_white.png');
      const stripePattern = stripe && ctx.createPattern(stripe, 'repeat');
      if (stripePattern) {
        const scale = 12 / stripe.height;
        stripePattern.setTransform(new DOMMatrix().scale(scale));
      }
      for (let tier = 0; tier < maxTiers; tier++) {
        const step = (canvas.width - 32 - labelX) / maxTiers;
        const x = labelX + tier * step;
        ctx.fillStyle = tier < contribution ? '#57d5fa' : '#294450';
        ctx.fillRect(x, y + 43, step - 6, 12);
        if (stripePattern) {
          ctx.save();
          ctx.globalAlpha = 0.3;
          ctx.fillStyle = stripePattern;
          ctx.fillRect(x, y + 43, step - 6, 12);
          ctx.restore();
        }
      }
      y += 82;
    }
    if (redLines.length) {
      divider(y - 8);
      ctx.font = redStyle[0];
      ctx.fillStyle = redStyle[1];
      ctx.textAlign = 'center';
      const first = ctx.measureText(redLines[0]);
      const last = ctx.measureText(redLines.at(-1));
      const center = (y - 8 + canvas.height - 70) / 2;
      const top = center - ((redLines.length - 1) * redStyle[2] +
        last.actualBoundingBoxDescent - first.actualBoundingBoxAscent) / 2;
      redLines.forEach((line, i) => drawLabel(line, canvas.width / 2, Math.round(top + i * redStyle[2])));
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = pearl ? '#123441' : '#244456';
    ctx.fillRect(18, canvas.height - 70, canvas.width - 36, 52);
    if (assets.get(logo)) image(logo, 28, canvas.height - 67, 245, 45);
    else {
      ctx.font = title[0];
      ctx.fillStyle = '#e8edf1';
      drawLabel(card.identity?.manufacturer || '', 32, canvas.height - 61);
    }
    signature(ctx, canvas.width - 32, canvas.height - 44, watermark);
  }

  const api = { model, nativeView, nativeEffectText, draw, signature, compactCardNumber, compactDps, compactMagazine, compactCapacity, isCardEffect, tertiaryStats, statLayout };
  if (typeof module !== 'undefined') module.exports = api;
  else scope.Bl4CardView = api;
})(globalThis);

