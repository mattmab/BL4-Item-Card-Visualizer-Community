'use strict';
// No game files required. Model a missing body, two explicit parents and
// conflicting layers using the same table layout consumed by the compiler.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {indexSkillPresentation} = require('../../class-mod-passives.cjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-labels-'));
const dir = path.join(root, 'progress-parser', 'output', 'json');
const type = '/Script/OakGame.OakUISkillTooltipDataDef';
const base = {uitooltipdata:'base', type:"Asset'" + type + "'", body:'Parent description'};
const middle = {uitooltipdata:'middle', type, parent:"uitooltipdata'BASE'"};
const leaf = {uitooltipdata:'leaf', header:'Child', parent:"uitooltipdata'middle'"};
const node = {name:'Example', icon:'icon', tooltip:"uitooltipdata'Leaf'"};
function write(table, layer, entries) {
  const file = path.join(dir, 'Nexus-Data-' + table + layer + '.json');
  fs.writeFileSync(file, JSON.stringify({[table]:{records:[{entries:entries.map(value => ({value}))}]}}));
}
function read(child = leaf, parent = middle, ancestor = base, skill = node, duplicates = []) {
  const segment = {progressgraph:"progress_graph'Test'", tiers:[{nodes:[skill]}]};
  write('skilltrees_data', 0, [{skilltrees:[{segments:[segment]}]}]);
  write('uitooltipdata', 0, [child, parent, ancestor]);
  write('uitooltipdata', 4, duplicates);
  return indexSkillPresentation(root).get('test,example');
}
try {
  fs.mkdirSync(dir, {recursive:true});
  assert.deepEqual(read(), {name:'Child', icon:'icon', tooltip:'Leaf', description:'Parent description'});
  for (const body of ['', null, 'Own description']) {
    assert.equal(read({...leaf, body}).description, body);
  }
  for (const args of [
    [{...leaf, parent:'bad'}], [{...leaf, type:'other'}], [leaf, {...middle, type:'other'}],
    [leaf, {...middle, body:''}], [leaf, {...middle, parent:"uitooltipdata'middle'"}],
    [leaf, middle, {...base, type:'other'}], [leaf, middle, {...base, body:' '}],
    [leaf, middle, base, {...node, icon:null}],
    ...[leaf, middle, base].map(row => [leaf, middle, base, node, [row]]),
  ]) assert.equal(read(...args).description, null);
  assert(require('../../baseline.json').runtime.includes('Bl4ItemCards/private/PositionPreview.php'));
  console.log('Skill description and runtime inclusion checks passed');
} finally {
  fs.rmSync(root, {recursive:true, force:true});
}
