const assert=require('node:assert/strict')
const api=require('./server.cjs')
const header='2, 0, 1, 38| 2, 234|| {80} {2} {79} {17} '
const fields=parts=>Object.fromEntries(api.decode(header+parts+'|').properties.map(p=>[p.label,p.display]))
const local=fields('{58} {20:67}'), borrowed=fields('{20:67} {58}')
assert.equal(local['Fire rate'],'5.1/s')
assert.equal(borrowed['Fire rate'],'10.0/s')
for(const k of ['Reload','Damage','Magazine','DPS'])assert.equal(local[k],borrowed[k])
console.log('FR1 passed')
