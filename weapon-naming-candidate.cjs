const strategies = new Map();
const { inv_name_strategy: table } = require('./installed-evidence/naming-strategy-installed/Nexus-Data-inv_name_strategy4.json');
for (const group of table.records) {
  for (const entry of group.entries || []) {
    for (const { inv_name_strategy: name, namingstrategy: strategy } of Object.values(entry)) {
      if (name && strategy?.namingattributethresholds) strategies.set(name.toLowerCase(), strategy);
    }
  }
}

function resolveStatPrefixCandidate(strategyRef, ratios, trace, strict=false) {
  const strategy = strategies.get(strategyRef?.match(/^inv_name_strategy'([^']+)'$/i)?.[1].toLowerCase());
  if (!strategy || !ratios) return null;
  const tiers = new Map(strategy.namingattributethresholds.map(row => {
    const input = ratios[row.attributename];
    const tier = ratio => {
    const passes = threshold => Number(threshold) < 1 ? ratio <= Number(threshold) : (strict&&((row.attributename==='FireRate'&&Number(threshold)===1.15))?Math.fround(ratio)>=Number(threshold):ratio>=Number(threshold));
    // Native critical bonus controls at exact second-tier equality retain tier one.
    const second = row.attributename === 'CritDamage' && Number(row.secondthreshold) > 1 ?
      ratio > Number(row.secondthreshold) : passes(row.secondthreshold);
    return !Number.isFinite(ratio) ? null : second ? 2 : passes(row.firstthreshold) ? 1 : 0;
    };
    const levels = (input?.ratio == null && input?.modeRatios ? input.modeRatios : [input?.ratio]).map(tier);
    return [row.attributename, new Set(levels).size === 1 ? levels[0] : null];
  }));
  const candidates = [];
  for (const { firstattributename: first, secondattributename: second, namepart } of [
    ...strategy.singlenames || [], ...strategy.doublenames || [], ...strategy.combinationnames || [],
  ]) {
    const required = first === second ? [[first, 2]] : second ? [[first, 1], [second, 1]] : [[first, 1]];
    const checks = required.map(([stat, tier]) => tiers.get(stat) == null ? null : tiers.get(stat) >= tier);
    if (checks.includes(false)) continue;
    const priority = Number(namepart?.priority);
    const text = namepart?.partname?.split(', ').slice(2).join(', ');
    if (!Number.isFinite(priority) || !text) return null;
    candidates.push({ first, second, priority, text, confirmed: !checks.includes(null) });
  }
  candidates.sort((a, b) => b.priority - a.priority);
  if (!candidates.length) {
    // Unknown thresholds keep a possible candidate in the list. Reaching
    // zero after checking actual rows proves no stat prefix is eligible.
    if (trace && [strategy.singlenames, strategy.doublenames, strategy.combinationnames]
      .some(rows => rows?.length)) trace.noEligiblePrefix = true;
    return null;
  }
  const highest = candidates[0].priority;
  const leaders = candidates.filter(candidate => candidate.priority === highest);
  // When both thresholds pass at identical priority, the repeated stat
  // supersedes its own single. Do not break ties between different stats.
  const repeated = leaders.find(c => c.confirmed && c.first === c.second);
  if (repeated && leaders.every(c => c.confirmed && c.first === repeated.first &&
      (!c.second || (c.second === repeated.first && c.text === repeated.text)))) {
    if (trace) Object.assign(trace,{leadingCandidates:leaders, winnerRule:'same-stat second threshold'});
    return repeated;
  }
  const winner = leaders.find(candidate => candidate.confirmed);
  if (trace) {
    trace.leadingCandidates = leaders;
    trace.missingLeadingRatios = [...new Set(leaders.flatMap(({ first, second }) =>
      [first, second].filter(stat => stat && tiers.get(stat) == null)))];
  }
  return winner && leaders.every(candidate => candidate.text === winner.text) ? winner : null;
}

module.exports = { resolveStatPrefixCandidate };
