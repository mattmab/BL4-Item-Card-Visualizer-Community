'use strict'
// Aggregate counts only. Never infer submitted-roll legality from a family total.
const BuildCounts = (() => {
 const stages = {
  "bor_shield/comp_05_legendary_watts4dinner": [
    [0,"0"],
    [3,"729"],
    [25,"18225"]
  ],
  "ted_sg/comp_05_legendary_eigenburst": [
    [0,"280800"],
    [3,"655200"],
    [5,"1029600"],
    [10,"1216800"],
    [11,"2028000"],
    [20,"156723840"],
    [25,"393461120"]
  ],
  "bor_repair_kit/comp_01_common": [
    [0,"4"],
    [25,"100"]
  ],
  "dad_repair_kit/comp_01_common": [
    [0,"4"],
    [25,"100"]
  ],
  "jak_repair_kit/comp_01_common": [
    [0,"4"],
    [25,"100"]
  ],
  "mal_repair_kit/comp_01_common": [
    [0,"4"],
    [25,"100"]
  ],
  "ord_repair_kit/comp_01_common": [
    [0,"4"],
    [25,"100"]
  ],
  "ted_repair_kit/comp_01_common": [
    [0,"4"],
    [25,"100"]
  ],
  "tor_repair_kit/comp_01_common": [
    [0,"4"],
    [25,"100"]
  ],
  "vla_repair_kit/comp_01_common": [
    [0,"4"],
    [25,"100"]
  ]
}
 const versions = new Set([
  '0071c5c8e5f0efedf559746139e1953979cbf94eb3d45f62e2a66166ec133b6e',
  'ab69fa3616178aa5a78816a028213e08cbc6eb97cf997db81a34143e636c75f9'
 ])
 function lookup(root, composition) {
  return stages[(root+'/'+composition).toLowerCase()] ?? null
 }
 function fromPreview(item) {
  if(!versions.has(item.version))return null
  const root=item.inherited?.filter(p=>p.kind==='Inventory').at(-1)?.candidates[0]?.key
  if(!root||!item.parts?.length||item.parts.some(p=>p.candidates.length!==1))return null
  const comps=item.parts.filter(p=>/^comp_/i.test(p.candidates[0].key))
  if(comps.length!==1||String(comps[0].scope)!==item.decoded.split(',')[0].trim())return null
  return lookup(root,comps[0].candidates[0].key)
 }
 return {lookup,fromPreview}
})()
if(typeof module!=='undefined')module.exports=BuildCounts
