'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const C = require('../games/poker/cards');
const E = require('../games/poker/engine');

const cards = (s) => s.split(' ');
const ev = (s) => C.evaluate(cards(s));

test('mazzo: 52 carte tutte diverse', () => {
  assert.strictEqual(new Set(C.shuffledDeck()).size, 52);
});

test('riconosce tutte le mani e le ordina', () => {
  const hands = [
    ['As Kd 9h 7c 5s 3d 2h', 'Carta alta, Asso'],
    ['As Ad 9h 7c 5s 3d 2h', 'Coppia di Assi'],
    ['As Ad 9h 9c 5s 5d 2h', 'Doppia coppia, Assi e Nove'],
    ['Qs Qd Qh 7c 5s 3d 2h', 'Tris di Donne'],
    ['As 2d 3h 4c 5s Kd Kh', 'Scala al Cinque'],
    ['4s 5d 6h 7c 8s 8d 8h', 'Scala all\'Otto'],
    ['Kh 9h 7h 4h 2h As Ad', 'Colore al Re'],
    ['Ts Td Th Jc Js Jd 2h', 'Full di Fanti e Dieci'],
    ['7s 7d 7h 7c As Ad Ah', 'Poker di Sette'],
    ['5h 6h 7h 8h 9h Th 2s', 'Scala colore al Dieci'],
    ['Td Jd Qd Kd Ad As Ah', 'Scala reale'],
  ];
  hands.forEach(([h, name]) => assert.strictEqual(ev(h).name, name));
  for (let i = 1; i < hands.length; i++) {
    assert.ok(C.compare(ev(hands[i][0]).score, ev(hands[i - 1][0]).score) > 0, `${hands[i][1]} batte ${hands[i - 1][1]}`);
  }
});

test('spareggi: conta la carta più alta, non il seme né la sesta carta', () => {
  assert.ok(C.compare(ev('As Ad Kh 7c 5s').score, ev('Ah Ac Qh 7d 5d').score) > 0);
  assert.strictEqual(C.compare(ev('As Ad Kh Kc 9s 9d 2h').score, ev('Ah Ac Ks Kd 9c 3d 4h').score), 0);
  assert.ok(C.compare(ev('2s 3d 4h 5c 6s').score, ev('As 2d 3h 4c 5s').score) > 0);
});

function table(stacks) {
  const t = E.createTable({ startingStack: 1000, smallBlind: 10, bigBlind: 20 }, true);
  Object.entries(stacks).forEach(([id, stack]) => { E.addPlayer(t, id, id); t.seats.find((s) => s.id === id).stack = stack; });
  return t;
}
const stacks = (t) => Object.fromEntries(t.seats.map((s) => [s.id, s.stack]));

test('carte comuni e carte degli altri restano segrete', () => {
  const t = table({ A: 1000, B: 1000 });
  E.startHand(t, cards('As Ad Ks Kd 2h 7c 9d Jh 3s'));
  const v = E.publicView(t, 'A');
  assert.deepStrictEqual(v.hand.mine, ['As', 'Ad']);
  assert.deepStrictEqual(v.hand.board, []);
  assert.strictEqual(v.hand.shown, null);
  assert.strictEqual(E.publicView(t, 'ospite').hand.mine, null);
  for (const secret of ['Ks', 'Kd', '2h', '3s']) assert.ok(!JSON.stringify(v).includes(`"${secret}"`), secret);

  E.act(t, 'A', { type: 'call' });
  E.act(t, 'B', { type: 'check' });
  assert.deepStrictEqual(E.publicView(t, 'A').hand.board, ['2h', '7c', '9d']);
  // chi vince perché gli altri passano non mostra le carte
  E.act(t, 'B', { type: 'fold' });
  assert.strictEqual(t.phase, 'over');
  assert.strictEqual(E.publicView(t, 'B').hand.shown, null);
});

test('showdown automatico: vince la mano migliore', () => {
  const t = table({ A: 1000, B: 1000 });
  E.startHand(t, cards('As Ad Ks Kd Kh 7c 9d Jh 3s'));
  E.act(t, 'A', { type: 'call' });
  E.act(t, 'B', { type: 'check' });
  for (let i = 0; i < 3; i++) { E.act(t, 'B', { type: 'check' }); E.act(t, 'A', { type: 'check' }); }
  assert.strictEqual(t.phase, 'over');
  assert.deepStrictEqual(stacks(t), { A: 980, B: 1020 });
  const v = E.publicView(t, 'A');
  assert.strictEqual(v.hand.shown.B.name, 'Tris di Re');
});

test('all-in con piatti laterali: ogni piatto alla mano migliore tra chi ne ha diritto', () => {
  const t = table({ A: 100, B: 300, C: 1000 });
  // A assi, B re, C donne
  E.startHand(t, cards('As Ad Ks Kd Qs Qd 2h 7c 9d Jh 3s'));
  E.act(t, 'A', { type: 'allin' });
  E.act(t, 'B', { type: 'allin' });
  E.act(t, 'C', { type: 'call' });
  assert.strictEqual(t.phase, 'over');
  assert.strictEqual(t.hand.runout, true);
  assert.strictEqual(E.publicView(t, 'A').hand.board.length, 5);
  assert.deepStrictEqual(stacks(t), { A: 300, B: 400, C: 700 });
});

test('pareggio: il piatto si divide, chi ha passato non mostra', () => {
  const t = table({ A: 1000, B: 1000, C: 1000 });
  E.startHand(t, cards('2s 3d 2c 3h 4s 4d Ts Jd Qh Kc As'));
  E.act(t, 'A', { type: 'allin' });
  E.act(t, 'B', { type: 'fold' });
  E.act(t, 'C', { type: 'call' });
  assert.deepStrictEqual(stacks(t), { A: 1005, B: 990, C: 1005 });
  assert.deepStrictEqual(Object.keys(E.publicView(t, 'B').hand.shown).sort(), ['A', 'C']);
});

test('partite a caso: le fiches totali non cambiano mai', () => {
  for (let g = 0; g < 200; g++) {
    const t = table({ A: 1000, B: 500, C: 150, D: 40 });
    for (let hand = 0; hand < 10 && t.seats.filter((s) => s.stack > 0).length > 1; hand++) {
      E.startHand(t);
      for (let i = 0; t.phase === 'betting'; i++) {
        assert.ok(i < 200, 'la mano deve finire');
        const av = E.available(t);
        const r = Math.random();
        if (r < 0.15 && !av.canCheck) E.act(t, av.playerId, { type: 'fold' });
        else if (r < 0.3 && av.canRaise) E.act(t, av.playerId, { type: 'raise', amount: av.minTo });
        else if (r < 0.38 && av.canRaise) E.act(t, av.playerId, { type: 'allin' });
        else E.act(t, av.playerId, { type: av.canCheck ? 'check' : 'call' });
      }
      assert.strictEqual(t.phase, 'over');
      assert.strictEqual(t.seats.reduce((s, x) => s + x.stack, 0), 1690);
    }
  }
});
