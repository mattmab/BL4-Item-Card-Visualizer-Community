'use strict'
const assert = require('node:assert/strict')
const counts = require('../Bl4ItemCards/build-counts.js')
const {countPartCombinations: count} = require('../count-part-combinations.cjs')
const expected = new Map([
 ['ted_sg/comp_05_legendary_eigenburst', [[0,280800],[3,655200],[5,1029600],[10,1216800],[11,2028000],[20,156723840],[25,360439040]]],
 ['bor_shield/comp_05_legendary_watts4dinner', [[0,0],[3,729],[25,18225]]],
 ...'bor dad jak mal ord ted tor vla'.split(' ').map(m=>[m+'_repair_kit/comp_01_common',[[0,4],[25,100]]])
])
for(const [key,rows] of expected){
 const [root,comp]=key.split('/')
 const steps=counts.lookup(root,comp)
 assert.deepEqual(steps,rows.map(([s,n])=>[s,String(n)]))
 const preview={inherited:[{kind:'Inventory',candidates:[{key:root.toUpperCase()}]}],
  parts:[{scope:'1',candidates:[{key:comp}]}],decoded:'1,',version:'0071c5c8e5f0efedf559746139e1953979cbf94eb3d45f62e2a66166ec133b6e'}
 assert.deepEqual(counts.fromPreview(preview),steps)
 for(const patch of [{version:'unknown'},{decoded:'2,'},{parts:[]},{parts:[...preview.parts,...preview.parts]},{parts:[...preview.parts,{candidates:[]}]}])
  assert.equal(counts.fromPreview({...preview,...patch}),null)
}
assert.equal(counts.lookup('ted_sg','unknown'),null)
const opts={ordered:true,conditionalSlotMinimums:[{slot:'aux',tag:'requires_aux',min:1}]}
const slots=[{id:'body',min:1,max:1,parts:[{id:'plain'},{id:'special',tags:['requires_aux']}]},
 {id:'aux',min:0,max:1,parts:[{id:'extra',requires:['requires_aux']}]}]
assert.equal(count(slots,opts).count,'2')
assert.equal(count(slots,{...opts,selectedParts:['special']}).selectedLegal,false)
assert.equal(count(slots,{...opts,selectedParts:['plain','extra']}).selectedLegal,false)
assert.equal(count(slots,{...opts,selectedParts:['special','extra']}).selectedLegal,true)
assert.equal(count(slots,{...opts,stateLimit:1}).count,null)

for(const [root,comp,n] of [
 ['ord_ar','comp_05_legendary_testament',14040],
 ['vla_ar','comp_05_legendary_lasercutter',446550],
 ['bor_sr','comp_05_legendary_vamoose',840840],
 ['jak_sr','comp_05_legendary_burrow',260],
 ['ted_sg','comp_06_pearl_sharkbait',886704000]
]) assert.deepEqual(counts.lookup(root,comp),[[70,String(n)]])

// A low-level item must never inherit the comparison as its own stage count.
{
 const inspect = require('node:fs').readFileSync(require.resolve('../Bl4ItemCards/inspect.js'),'utf8')
 const show = inspect.match(/function showRolls\(item\)\{[\s\S]*?\n\}/)[0]
 const summary={},body={},panel={querySelector:s=>s==='summary'?summary:body}
 const render=require('node:vm').runInNewContext('('+show+')',{$:()=>panel,BuildCounts:counts})
 const preview={level:12,decoded:'15,',version:'0071c5c8e5f0efedf559746139e1953979cbf94eb3d45f62e2a66166ec133b6e',
  inherited:[{kind:'Inventory',candidates:[{key:'ord_ar'}]}],
  parts:[{scope:'15',candidates:[{key:'comp_05_legendary_testament'}]}]}
 render(preview)
 assert.match(summary.textContent,/at stage 70$/)
 assert.doesNotMatch(summary.textContent,/stage 12|total/)
 render({...preview,version:'unknown'})
 assert.match(summary.textContent,/Unverified/)
 assert.doesNotMatch(body.textContent,/stage 70/)
}
