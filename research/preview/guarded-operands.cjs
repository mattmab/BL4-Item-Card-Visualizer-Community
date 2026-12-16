'use strict';

// Opt-in reviewer for resolved operands. No game data or default bindings.
// Return null if the caller cannot establish the required input shape.
const f = Math.fround;
const finite = x => Number.isFinite(x) && Number.isFinite(f(x));
const positive = x => finite(x) && f(x) > 0;
const label = x => typeof x === 'string' && x.trim().length > 0;
const dense = (xs, check) => Array.isArray(xs) && Array.from(xs).every(check);

function reverseStart(length) {
  if (!Number.isSafeInteger(length) || length < 0) return null;
  const byte = (length - 1) & 255;
  return byte >= 128 ? byte - 256 : byte;
}

// Use canonical tag keys. Preserve duplicate positions and recompute the
// inner loop start after every removal. Do not mutate the caller's arrays.
function pairSlots(primary, secondary) {
  if (!dense(primary, label) || !dense(secondary, label)) return null;
  const left = primary.slice(), right = secondary.slice(), paired = [];
  for (let i = reverseStart(left.length); i >= 0; --i) {
    for (let j = reverseStart(right.length); j >= 0; --j) {
      if (left[i] !== right[j]) continue;
      paired.push(left[i]);
      left.splice(i, 1);
      right.splice(j, 1);
      break;
    }
  }
  return {primary: left, secondary: right, paired};
}

// Only the unclamped positive branch. The caller resolves limits, mode
// ownership, manufacturer and typed defaults before calling these helpers.
function factor(input, decreasing) {
  const {step, rarity, scalar, points} = input ?? {};
  if (![step, rarity, scalar].every(positive) || !finite(points) || points < 0) return null;
  const delta = f(f(f(f(step) * f(rarity)) * f(scalar)) * f(points));
  const result = f(1 + (decreasing ? -delta : delta));
  return positive(result) ? result : null;
}

function chargeSeconds(base, terms) {
  const multiplier = factor(terms, true);
  if (!positive(base) || multiplier === null) return null;
  const seconds = f(f(base) * multiplier);
  return positive(seconds) ? seconds : null;
}

function sharedCapacity(input) {
  const {pools, base, cost, primary, alternate, terms, prior} = input ?? {};
  if (!dense(pools, x => x?.mask === 3 && x.priority === 'Default') ||
      pools.length !== 1 || cost !== 1 || !positive(base) ||
      !dense(primary, finite) || !dense(alternate, finite) || !alternate.length) return null;
  const sum = values => values.reduce((a, b) => f(a + f(b)), 0);
  function count(points) {
    const scale = factor({...terms, points}, false);
    if (scale === null) return null;
    const n = Math.ceil(f(f(base) * scale));
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  const initial = sum(primary);
  if (!Number.isSafeInteger(prior) || count(initial) !== prior) return null;
  return count(f(initial + sum(alternate)));
}

// Keep both possible point insertion orders. Only a downstream formatter
// can decide whether both branches agree on a displayed numeric value.
function modeTrials(input) {
  const {base, modifiers, terms} = input ?? {};
  const point = factor(terms, false);
  if (!positive(base) || point === null || !dense(modifiers, m =>
    m?.operation === 'ScaleMultiply' && [2, 3].includes(m.mask) && positive(m.value)) ||
    !modifiers.some(m => m.mask === 2) || !modifiers.some(m => m.mask === 3)) return null;
  function trial(mask, first) {
    let product = first ? point : 1;
    for (const m of modifiers) {
      if (m.mask & mask) product = f(product * f(m.value));
    }
    if (!first) product = f(product * point);
    return f(f(base) * product);
  }
  const values = [trial(1, true), trial(1, false), trial(2, true), trial(2, false)];
  if (!values.every(positive)) return null;
  return {primary: values.slice(0, 2), alternate: values.slice(2)};
}

function consensus(trials, format) {
  if (!dense(trials, positive) || trials.length !== 2 || typeof format !== 'function') return null;
  const a = format(trials[0]), b = format(trials[1]);
  return label(a) && a === b ? a : null;
}

// The Text group alone, after insertion order and visibility are resolved.
// Only the small-group branch is covered here. Never sort the full card.
function firstText(rows) {
  if (!dense(rows, row => row?.group === 'Text' && row.visible === true &&
      finite(row.priority)) || !rows.length || rows.length > 8) return null;
  const work = rows.slice();
  for (let end = work.length - 1; end > 0; --end) {
    let max = 0;
    for (let i = 1; i <= end; ++i)
      if (f(work[i].priority) > f(work[max].priority)) max = i;
    [work[max], work[end]] = [work[end], work[max]];
  }
  const row = work[0];
  if (row.resolved !== true) return null;
  return [row.display, row.cookedText].find(label)?.trim() ?? null;
}

module.exports = {reverseStart, pairSlots, chargeSeconds, sharedCapacity, modeTrials, consensus, firstText};
