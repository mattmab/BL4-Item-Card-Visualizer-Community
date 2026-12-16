'use strict';
const assert = require('node:assert/strict');
const {reverseStart, pairSlots, chargeSeconds, sharedCapacity, modeTrials,
  consensus, firstText} = require('./guarded-operands.cjs');

assert.deepEqual([0, 1, 128, 129, 160, 256, 257].map(reverseStart),
  [-1, 0, 127, -128, -97, -1, 0]);
const repeated = Object.freeze(['a', 'b', 'a']);
assert.deepEqual(pairSlots(repeated, ['a', 'a', 'b']),
  {primary: [], secondary: [], paired: ['a', 'b', 'a']});
assert.equal(pairSlots(['x'], Array(129).fill('x')).paired.length, 0);
assert.equal(pairSlots(Array(257).fill('x'), ['x', 'x']).paired.length, 1);
assert.equal(pairSlots(Array(1), []), null);

const terms = {step: 0.125, rarity: 1, scalar: 1, points: 2};
assert.equal(chargeSeconds(2, terms), 1.5);
assert.equal(chargeSeconds(2, {...terms, points: 8}), null);
assert.equal(chargeSeconds(2, {...terms, step: NaN}), null);
const shared = {pools: [{mask: 3, priority: 'Default'}],
  base: 8, cost: 1, primary: [1, 1], alternate: [1, 1, 1], terms, prior: 10};
assert.equal(sharedCapacity(shared), 13);
assert.equal(sharedCapacity({...shared, pools: [...shared.pools, {mask: 2, priority: 'Medium'}]}), null);
assert.equal(sharedCapacity({...shared, prior: 11}), null);
assert.equal(sharedCapacity({...shared, cost: 2}), null);

const mod = (mask, value) => ({mask, value, operation: 'ScaleMultiply'});
const trial = {base: 16, terms, modifiers: [mod(3, 2), mod(2, 0.5), mod(3, 2)]};
assert.deepEqual(modeTrials(trial), {primary: [80, 80], alternate: [40, 40]});
assert.equal(modeTrials({...trial, modifiers: [mod(3, 2), mod(1, 3)]}), null);
assert.equal(modeTrials({...trial, modifiers: [mod(3, 2), mod(2, null)]}), null);
assert.equal(consensus([2.01, 2.02], x => x.toFixed(1)), '2.0');
assert.equal(consensus([2.01, 2.02], String), null);
const row = {group: 'Text', visible: true, resolved: true, priority: 1, display: 'A'};
const other = {...row, display: undefined, cookedText: 'B'};
assert.equal(firstText([row, other]), 'B');
assert.equal(firstText([row, {...other, resolved: false}]), null);
assert.equal(firstText([row, {...other, group: 'RedText'}]), null);
assert.equal(firstText(Array(9).fill(row)), null);
console.log('Guarded operand checks passed');
