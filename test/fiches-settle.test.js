'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { settle } = require('../public/fiches/settle');

const people = (...vs) => vs.map((v, i) => ({ name: `G${i}`, v }));

function checkBalanced(ps, tx) {
  const left = Object.fromEntries(ps.map((p) => [p.name, p.v]));
  for (const t of tx) { assert.ok(t.amt > 0); left[t.from] += t.amt; left[t.to] -= t.amt; }
  assert.ok(Object.values(left).every((v) => v === 0));
}

// minimo per forza bruta: il primo in sospeso salda con ognuno di segno opposto
function brute(vs) {
  const [x, ...r] = vs.filter((v) => v !== 0);
  if (x === undefined) return 0;
  let best = Infinity;
  r.forEach((y, i) => {
    if (x * y < 0) best = Math.min(best, 1 + brute(r.map((v, k) => (k === i ? v + x : v))));
  });
  return best;
}

test('il caso in cui il greedy da solo sbaglia: 3 pagamenti e non 4', () => {
  const ps = people(-500, -300, -300, 600, 500);
  const tx = settle(ps);
  assert.strictEqual(tx.length, 3);
  checkBalanced(ps, tx);
});

test('sempre in pari e sempre il minimo, confrontato con la forza bruta', () => {
  let s = 7;
  const rnd = (n) => { s = (s * 16807) % 2147483647; return s % n; };
  for (let k = 0; k < 400; k++) {
    const vs = Array.from({ length: 1 + rnd(6) }, () => rnd(13) - 6);
    vs.push(-vs.reduce((a, b) => a + b, 0));
    const ps = people(...vs);
    const tx = settle(ps);
    checkBalanced(ps, tx);
    assert.strictEqual(tx.length, brute(vs), vs.join(','));
  }
});

test('nessun pagamento se sono tutti in pari', () => {
  assert.deepStrictEqual(settle([]), []);
  assert.deepStrictEqual(settle(people(0, 0)), []);
});

test('conti che non tornano: nessuno paga o riceve più del dovuto', () => {
  assert.deepStrictEqual(settle(people(-500, 300)), [{ from: 'G0', to: 'G1', amt: 300 }]);
});

test('tavolate grandi: 16 esatti in fretta, oltre resta in pari', () => {
  for (const n of [16, 30]) {
    const vs = Array.from({ length: n - 1 }, (_, i) => (i % 2 ? 1 : -1) * (100 + i * 37));
    vs.push(-vs.reduce((a, b) => a + b, 0));
    const tx = settle(people(...vs));
    checkBalanced(people(...vs), tx);
    assert.ok(tx.length < n);
  }
});
