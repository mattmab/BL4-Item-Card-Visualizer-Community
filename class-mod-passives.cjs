const fs = require('node:fs');
const path = require('node:path');

function indexSkillPresentation(root) {
  const directory = path.join(root, 'progress-parser', 'output', 'json');
  function rows(table) {
    return [0, 4, 6].flatMap(layer => {
      const file = path.join(directory, `Nexus-Data-${table}${layer}.json`);
      if (!fs.existsSync(file)) return [];
      return JSON.parse(fs.readFileSync(file, 'utf8'))[table].records
        .flatMap(record => record.entries || []).flatMap(entry => Object.values(entry)).filter(Boolean);
    });
  }
  const tooltips = new Map(), unique = new Map();
  for (const row of rows('uitooltipdata')) {
    if (!row.uitooltipdata) continue;
    const key = row.uitooltipdata.toLowerCase();
    if (row.header) tooltips.set(key, row);
    unique.set(key, unique.has(key) ? null : row);
  }
  // Only fill an omitted body through two explicit, unambiguous skill
  // parents. An authored blank or a conflicting layer must stay untouched.
  const parent = row => unique.get(row.parent?.match(/^uitooltipdata'([^']+)'$/i)?.[1].toLowerCase());
  const skillType = row => row?.type === '/Script/OakGame.OakUISkillTooltipDataDef' ||
    row?.type === "Asset'/Script/OakGame.OakUISkillTooltipDataDef'";
  function body(row, node) {
    if (Object.hasOwn(row, 'body') || !node.icon || Object.hasOwn(row, 'type') ||
        unique.get(row.uitooltipdata.toLowerCase()) !== row) return row.body;
    const middle = parent(row);
    if (!skillType(middle) || Object.hasOwn(middle, 'body')) return;
    const base = parent(middle);
    if (skillType(base) && typeof base.body === 'string' && base.body.trim()) return base.body;
  }
  const text = value => value?.match(/^[^,]+,\s*[\da-f]{32},\s*([\s\S]*)$/i)?.[1] ?? value ?? null;
  const result = new Map();
  const empty = new Map();
  for (const tree of rows('skilltrees_data')) {
    for (const segment of (tree.skilltrees || []).flatMap(skilltree => skilltree.segments || [])) {
      const graph = segment.progressgraph?.match(/^progress_graph'([^']+)'$/i)?.[1];
      if (!graph) continue;
      for (const node of (segment.tiers || []).flatMap(tier => tier.nodes || [])) {
        if (node.name) {
          const key = (graph + ',' + node.name).toLowerCase();
          empty.set(key, empty.get(key) !== false && node.nodetype === 'None' && !node.icon && !node.tooltip);
        }
        const ref = node.tooltip?.match(/^uitooltipdata'([^']+)'$/i)?.[1];
        const tooltip = ref && tooltips.get(ref.toLowerCase());
        if (!node.name || !tooltip) continue;
        result.set(`${graph},${node.name}`.toLowerCase(), {
          name: text(tooltip.header), description: text(body(tooltip, node)), icon: node.icon ?? null, tooltip: ref,
        });
      }
    }
  }
  result.emptySlots = new Set([...empty].filter(([,v]) => v).map(([k]) => k));
  return result;
}

function indexSkillNodes(root) {
  const directory = path.join(root, 'progress-parser', 'output', 'json');
  const graphs = [0, 4, 6].flatMap(layer => {
    const file = path.join(directory, `Nexus-Data-progress_graph${layer}.json`);
    if (!fs.existsSync(file)) return [];
    return JSON.parse(fs.readFileSync(file, 'utf8')).progress_graph.records
      .flatMap(record => record.entries || []).flatMap(entry => Object.values(entry));
  });
  const pairKeys = new Map();
  for (const graph of graphs) {
    for (const [id, pair] of Object.entries(graph.nodes?.pairs || {})) {
      if (!pair.key) continue;
      const keys = pairKeys.get(id) || new Set();
      keys.add(pair.key.toLowerCase());
      pairKeys.set(id, keys);
    }
  }
  const nodes = new Map();
  const graphIndex = new Map();
  for (const graph of graphs) {
    if (!graph.progress_graph) continue;
    const name = graph.progress_graph.toLowerCase();
    graphIndex.set(name, graphIndex.has(name) ? null : graph);
  }
  function inheritedCap(graph, id) {
    const visited = new Set();
    while (graph && !visited.has(graph)) {
      visited.add(graph);
      const raw = graph.nodes?.pairs?.[id]?.value?.maxprogresspoints;
      if (raw != null) return Number.isSafeInteger(Number(raw)) && Number(raw)>0 ? Number(raw) : null;
      const parent = graph.parent?.match(/^progress_graph'([^']+)'$/i)?.[1];
      graph = parent && graphIndex.get(parent.toLowerCase());
    }
    return null;
  }
  for (const graph of graphs) {
    if (!graph.progress_graph) continue;
    for (const [id, pair] of Object.entries(graph.nodes?.pairs || {})) {
      const keys = pairKeys.get(id);
      const name = pair.key?.toLowerCase() || (keys?.size === 1 ? [...keys][0] : null);
      if (!name || !pair.value?.itemdata?.skill || !pair.value.alias) continue;
      const key = `${graph.progress_graph.toLowerCase()},${name}`;
      const candidate = { alias: pair.value.alias, skill: pair.value.itemdata.skill, pair: id,
        maxProgressPoints: inheritedCap(graph, id) };
      const candidates = nodes.get(key) || new Map();
      candidates.set(JSON.stringify(candidate), candidate);
      nodes.set(key, candidates);
    }
  }
  return new Map([...nodes].filter(([, candidates]) => candidates.size === 1)
    .map(([key, candidates]) => [key, [...candidates.values()][0]]));
}

function resolveClassModPassives(aspects, nodes, presentation) {
  const bonuses = new Map();
  const unresolved = [];
  for (const { part, value, unresolved: inheritance } of aspects) {
    if (value.structtype?.toLowerCase() !== "asset'/script/oakgame.classmodpassivesaspect'") continue;
    const points = Number(value.points);
    if (inheritance.length || value.passives?.length !== 1 ||
        value.points == null || !Number.isSafeInteger(points)) {
      unresolved.push({ part, reason: 'Passive point value or target selection unresolved' });
      continue;
    }
    const target = value.passives[0];
    const graph = target.progressgraph?.match(/^progress_graph'([^']+)'$/i)?.[1];
    if (!graph || !target.nodename) {
      unresolved.push({ part, reason: 'Passive progress graph or node missing' });
      continue;
    }
    const key = [graph, target.nodename].join(',').toLowerCase();
    const bonus = bonuses.get(key) || { key, graph, node: target.nodename, points: 0,
      skillNode: nodes.get(key) ?? null, presentation: presentation.get(key) ?? null, sourceParts: [] };
    if (presentation.emptySlots?.has(key) && !bonus.presentation) {
      bonus.emptyCoordinate = true;
      bonus.nodeType = 'None';
    }
    bonus.points += points;
    bonus.sourceParts.push(part);
    bonuses.set(key, bonus);
  }
  return { bonuses: [...bonuses.values()], unresolved };
}

module.exports = { indexSkillNodes, indexSkillPresentation, resolveClassModPassives };
