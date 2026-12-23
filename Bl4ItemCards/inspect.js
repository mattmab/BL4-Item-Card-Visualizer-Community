'use strict'
const $=s=>document.querySelector(s), field=$('#serial'), statusLine=$('output'), canvas=$('canvas')
const buttons=document.querySelectorAll('[data-scale],[data-width],#copy')
let generation=0, current

// Reviewed family counts only. Never infer the legality of the submitted build.
function showRolls(item){
 const panel=$('#rolls'), summary=panel.querySelector('summary'), body=panel.querySelector('div')
 panel.hidden=false
 summary.textContent='Build combinations · Unverified'
 body.textContent='No verified structural count for this composition and data version.'
 const stages=BuildCounts.fromPreview(item)
 if(!stages)return
 const fmt=n=>BigInt(n).toLocaleString()
 summary.textContent='Build combinations · '+fmt(stages.at(-1)[1])+' total'
 if(stages.length===1 && stages[0][0]===70){
  summary.textContent='Build combinations · '+fmt(stages[0][1])+' at stage 70'
  body.textContent='Stage 70 comparison only. Eligible Hyperion gun shields are required. This family count does not certify the submitted roll or its drop odds.'
  return
 }
 const row=Number.isInteger(item.level)&&stages.findLast(([s])=>s<=item.level)
 if(row)summary.textContent+=' · '+fmt(row[1])+' at stage '+item.level
 body.textContent='Structural combinations for this family. Item level is a comparison stage. Source stage, drop eligibility, odds and submitted build legality are unverified. Different rolls can share a card. Seeds and cosmetics are excluded.'
 for(const [stage,count] of stages){
  const line=document.createElement('p')
  line.textContent='From stage '+stage+' · '+fmt(count)
  body.append(line)
 }
}
function clearCard(){
 $('#rolls').hidden=true
 document.querySelector('#resolved-json')?.remove()
 generation++;current=null;$('#parts').replaceChildren();canvas.hidden=true;statusLine.textContent=''
 for(const el of document.querySelectorAll('pre'))el.textContent=''
 for(const b of buttons)b.disabled=true
}
function describeStat(s){
 const decision=s.decision, condition=decision.predicate, test=condition?.effective
 const out=[s.display||s.cookedText||s.partialText||s.template||s.ref,
   [s.visibility==='unresolved'?'Visibility unresolved':s.visibility,s.rule,s.ref].join(' · ')]
 if(s.note)out.push(s.note)
 if(s.sourceParts.length)out.push('Provided by '+s.sourceParts.join(', '))
 const blocked=decision.sources.filter(x=>x.applied).map(x=>x.part)
 if(blocked.length)out.push('Excluded by '+blocked.join(', '))
 if(condition){
  const check=test?[test.attribute,'('+(test.actual??'unknown')+')',test.comparison??'unknown comparison',test.target??'unknown'].join(' '):'Unsupported condition'
  out.push(check+' → '+(condition.result??'unresolved'))
 }
 if(s.missing.length)out.push('Unresolved arguments · '+s.missing.join(', '))
 return out.join('\n')
}
async function inspect(serial){
 clearCard()
 const token=generation
 statusLine.textContent='Resolving…'
 try{
  const res=await fetch('./preview.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({serial})})
  const item=await res.json()
  if(token!==generation)return
  if(!res.ok)throw Error('Invalid or unsupported serial.')
  if(!item.presentation)throw Error('Cannot resolve this item level.')
  item.presentation.stats=item.stats
  const card=Bl4CardView.model(item,{includeParts:true})
  const stats=item.properties.filter(p=>p.element||/elemental|cryo|^(fire|radiation|corrosive|shock) damage/i.test(p.label))
  const banners=stats.map(p=>p.label+(p.element?' ('+p.element+')':'')+'  '+p.display)

  const views=document.querySelectorAll('pre')
  views[0].textContent=item.decoded
  const estimates=item.properties.filter(p=>p.resolution==='estimated').map(p=>p.label+'  '+p.display+' — '+p.assumption)
  const numbers=item.properties.filter(p=>p.displayOverflow||p.nonFinite||/M(?:$|[ /])/.test(p.display)&&typeof (p.value??p.estimate)==='number')
  const raw=numbers.map(p=>p.label+' · '+p.display+' · '+(p.value??p.estimate??p.nonFinite)+(p.displayOverflow?' · Native overflow ('+p.displayOverflow+')':''))
  views[1].textContent=item.tiles.filter(t=>!numbers.some(p=>p.label===t.label)).map(t=>t.label+'  '+(t.full??'Unresolved')).concat(raw,banners,estimates).join('\n')
  views[2].textContent=item.stats.map(describeStat).join('\n\n')
  showParts(item,card)
  showRolls(item)
  statusLine.textContent=[card.title,item.level==null?'Level '+card.level:null,card.nameNote,...card.unresolvedFields.map(f=>f.label+' unresolved')].filter(Boolean).join(' · ')
  current={serial,item,summary:statusLine.textContent}
  await refreshImage()
  return card
 }catch(e){if(token===generation)statusLine.textContent=e.message;throw e}
}
async function requestImage(serial,scale,width){
 const r=await fetch(width?'./api.php?format=webp':'./api.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({serial,scale,width,presentation:mode.value,watermark:watermark.value})})
 if(r.status===413)throw Object.assign(Error('Image exceeds size limits. Use the smaller image or request JSON.'),{limit:true})
 if(!r.ok||!r.headers.get('Content-Type')?.startsWith(width?'image/webp':'image/png'))throw Error('Unable to render card.')
 return r.blob()
}
const mode=$('#mode'),watermark=$('#watermark')
watermark.onchange=refreshImage
mode.onchange=refreshImage
async function refreshImage(){
 if(!current)return
 const token=++generation,{serial,item,summary}=current
 canvas.hidden=true
 current.png=null
 for(const b of buttons)b.disabled=true
 $('#resolved-json')?.remove()
 statusLine.textContent='Rendering…'
 try{
  const png=await requestImage(serial,1)
  const image=await createImageBitmap(png)
  try{
   if(token!==generation)return
   canvas.width=image.width;canvas.height=image.height
   canvas.getContext('2d').drawImage(image,0,0)
  }finally{image.close()}
  current.png=png;canvas.hidden=false;statusLine.textContent=summary
  for(const b of buttons)b.disabled=false
 }catch(e){
  if(token!==generation)return
  statusLine.textContent=e.message
  if(!e.limit)return
  const btn=document.createElement('button')
  btn.id='resolved-json';btn.type='button';btn.textContent='Download item JSON'
  btn.onclick=()=>{
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([JSON.stringify(item)],{type:'application/json'}))
   a.download='bl4-item.json';a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  statusLine.after(btn)
 }
}
for(const b of buttons)b.onclick=async()=>{
 const token=generation,a=document.createElement('a')
 try{
  if(b.id==='copy'){
   await navigator.clipboard.write([new ClipboardItem({'image/png':current.png})])
   if(token===generation)statusLine.textContent='Image copied'
   return
  }
  const width=Number(b.dataset.width)
  const blob=width?await requestImage(current.serial,1,width):b.dataset.scale==='1'?current.png:await requestImage(current.serial,2)
  if(token!==generation)return
  a.href=URL.createObjectURL(blob);a.download=width?'bl4-codes-'+width+'.webp':'bl4-item-card-'+b.dataset.scale+'x.png';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }catch(e){if(token===generation)statusLine.textContent=e.message}
}
field.oninput=clearCard
$('form').onsubmit=e=>{e.preventDefault();inspect(field.value).catch(()=>{})}
$('select').onchange=e=>{field.value=e.target.value;clearCard();if(field.value) $('form').requestSubmit()}
fetch('./samples.json').then(r=>r.json()).then(samples=>{for(const [k,v] of Object.entries(samples))$('select').add(new Option(k,v))})
