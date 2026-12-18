'use strict'
const assert = require('node:assert/strict')
const counts = require('../Bl4ItemCards/build-counts.js')
const {countPartCombinations: count} = require('../count-part-combinations.cjs')
const expected = new Map([
 ['ted_sg/comp_05_legendary_eigenburst', [[0,280800],[3,655200],[5,1029600],[10,1216800],[11,2028000],[20,156723840],[25,393461120]]],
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
