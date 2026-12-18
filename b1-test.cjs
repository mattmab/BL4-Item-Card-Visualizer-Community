const assert=require('node:assert/strict')
const api=require('./server.cjs')
const [burst,repeat]=['20, 0, 1, 42| 2, 311|| {70} {62} {59} {17} {2:58} {67}|','9, 0, 1, 42| 2, 311|| {91} {8:52} {14:76} {90} {289:24} {94} {18:[14 14 14]} {20:66} {20:67} {20:67}|']
const values=s=>api.decode(s).properties.slice(0,6).map(p=>p.display)
assert.deepEqual(values(burst),['1,500','525','71%','1.8s','4.3/s','48'])
assert.deepEqual(values(repeat),['≈1,767','≈143 × 5','67%','3.4s','3.6/s','50'])
assert.deepEqual(values(burst.replace('{67}','{67} {67}')),['2,011','647','71%','3.3s','7.0/s','48'])
assert.deepEqual(values(repeat.replace('14 14 14','14 14')),['≈1,767','≈165 × 5','67%','3.4s','2.5/s','50'])
console.log('B1 passed')
