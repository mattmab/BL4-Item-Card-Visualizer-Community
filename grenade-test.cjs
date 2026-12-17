'use strict'
// Synthetic inventory only. No game data is required.
const assert = require('node:assert/strict')
const source = require('node:fs').readFileSync(__dirname + '/grenade-name.cjs','utf8')
const out = {}
const data = {inv_name_part:{records:[{entries:['a','b','c','d','title'].map(k=>({[k]:{priority:1,partname:k}}))}]}}
const mock = key => key === 'node:path' ? require(key) : key.endsWith('0.json') ? data : {inv_name_part:{records:[]}}
require('node:vm').runInNewContext(source,{module:out,require:mock,__dirname,process:{env:{}}})
const groups=[{layer:0,records:[{entries:[{sample:{inv:'test',serialindex:{index:1,_scope:'Root'},manufacturer:'test',itembasename:'demo'}}]}]}]
const model={identity:{type:'grenade_gadget'},headerKind:1,parts:[],inventory:{chain:[{layer:0,key:'sample'}]},composition:{candidates:[{}]},aspects:[{unresolved:[],value:{structtype:"Asset'/Script/GbxGame.InventoryNamingAspect'",titlepartlist:["Name'title'"],prefixpartlist:['a','b','c','d'].map(x=>"Name'"+x+"'")}}]}
const name=()=>out.exports(model,groups)
assert.equal(name(),'a d c title')
model.aspects[0].value.prefixpartlist=["Name'a'","Name'a'"]
assert.equal(name(),'a a title')
model.headerKind=2
assert.equal(name(),null)
model.headerKind=1
model.identity.type='weapon_ar'
assert.equal(name(),null)
