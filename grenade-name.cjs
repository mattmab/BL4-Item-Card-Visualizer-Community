'use strict'
// Grenade naming from installed slots and ranking research by FunkYouSHiFT.
const load=k=>unwrap(require('./installed-evidence/Nexus-Data-'+k+'.json'))
const names=[0,4,6].flatMap(n=>load('inv_name_part'+n).inv_name_part.records.flatMap(r=>r.entries))
const index=new Map()
for(const d of names)for(const [k,v] of Object.entries(d))if(v?.partname)index.set(k,index.has(k)?null:v)
const key=ref=>ref?.split("'")[1]?.toLowerCase()
const loc=s=>s?.replace(/^[^,]+,\s*[a-f\d]{32},\s*/i,'')
const read=m=>m.aspects.filter(a=>a.value.structtype==="Asset'/Script/GbxGame.InventoryNamingAspect'").flatMap(({part,value:v})=>[...(v.titlepartlist??[]),...(v.prefixpartlist??[])].map(ref=>{let d=index.get(key(ref));return {kind:v.titlepartlist?.includes(ref)?'T':'P',part,word:loc(d?.partname),a:v.selectionpriority,rank:d?.priority,manu:d?.requiredmanufacturer,excluded:d?.excludedbasetags?.flatMap(Object.keys),ref:key(ref)}}))

const scopes=new Map(),leaves=new Map()
function initialize(groups){
for(const {layer:n,records} of groups)for(const rec of records)for(const entry of rec.entries){
 for(const [k,val]of Object.entries(entry)){
  const v=val??leaves.get(n+':'+k)
  if(!v?.inv||!v.serialindex?.index)continue
  const scope=String(v.serialindex.index)
  if(v.serialindex._scope==='Root')leaves.set(n+':'+k,v)
  for(const dep of entry.__dep_entries??[])for(const [name,p]of Object.entries(dep)){
   if(!p?.serialindex)continue
   const addr=[scope,p.serialindex.index,name.toLowerCase(),n].join(':')
   scopes.set(addr,scopes.has(addr)?null:p)
  }
 }
}
}
const priorities={Default:0,Low:1,Medium:2,High:3,Ultra:4,Legendary:5}
function project(m){
 if(m.identity?.type!=='grenade_gadget'||m.headerKind!==1||m.inventory.unresolved||m.composition.unresolved||m.composition.candidates.length!==1||m.parts.some(x=>x.candidates.length!==1)||m.aspects.some(x=>x.unresolved.length))return null
 const last=m.inventory.chain.at(-1),leaf=leaves.get(last.layer+':'+last.key.toLowerCase())
 if(!leaf?.itembasename||!leaf.manufacturer)return null
 const gathered=read(m)
 if(!gathered.length&&(!loc(leaf.itembasename)||/[{}]/.test(leaf.itembasename)))return null
 const disabled=m.aspects.some(x=>[true,'true'].includes(x.value.bdisableprefixes))
 const tags=new Set()
 if(gathered.some(x=>x.excluded?.length))for(const p of m.parts){
  const candidate=p.candidates[0],addr=[p.scope,p.block.split(':').at(-1),candidate.key.toLowerCase(),candidate.layer].join(':')
  const def=scopes.get(addr)
  if(!def)return null
  for(const tag of (def.addtags??[]).flatMap(Object.keys))tags.add(tag.toLowerCase())
 }
 const titles=[],pool=[]
 for(const source of gathered){
  const x={...source,rank:Number(source.rank),priority:priorities[source.a??'Default']}
  if(!x.word||!Number.isFinite(x.rank)||!Number.isInteger(x.priority)||/[{}]/.test(x.word))return null
  if(x.manu&&x.manu.toLowerCase()!=="manufacturer'none'"&&x.manu.toLowerCase()!==leaf.manufacturer.toLowerCase())continue
  if(x.excluded?.some(k=>tags.has(k.toLowerCase()))){
   // excluded low-rank slots still affect tail removal.
   if(x.kind==='P'&&x.rank===1)pool.push({...x,rank:0,skip:true})
   else return null
   continue
  }
  ;(x.kind==='T'?titles:pool).push(x)
 }
 const best=a=>a.reduce((j,x,i)=>a[j].rank<x.rank||a[j].rank===x.rank&&a[j].priority<x.priority?i:j,0)
 if(!titles.length){
  return gathered.length?null:{title:loc(leaf.itembasename),base:leaf.inv,prefix:[]}
 }
 if(disabled||titles.length!==1||pool.length<2||pool.length>5)return null
 const winner=titles[best(titles)],chosen=[]
 if(!disabled)while(pool.length&&chosen.length<3){
  const pos=best(pool)
  if(!pool[pos].skip)chosen.push(pool[pos])
  pool[pos]=pool.at(-1)
  pool.pop()
 }
 const title=[...chosen,winner].map(x=>x.word).join(' ')
 return {title,source:winner.ref,rank:winner.rank,prefix:chosen.map(x=>x.ref),disabled}
}

let initialized=false
module.exports=(m,groups)=>{
 if(!initialized){initialize(groups);initialized=true}
 const r=project(m);return r?.source?r.title:null}
function unwrap(node) {
  if (Array.isArray(node)) return node.map(unwrap);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.__type === 'string' && Object.hasOwn(node, 'value')) return unwrap(node.value);
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, unwrap(value)]));
}
