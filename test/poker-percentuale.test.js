'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const O = require('../public/poker/odds');
const C = require('../games/poker/cards');
const E = require('../games/poker/engine');

test('la valutazione veloce ordina le mani come quella che decide chi vince', () => {
  for (let i = 0; i < 20000; i++) {
    // stesse 5 carte comuni, come in una partita vera: così capitano anche i pareggi
    const d = C.shuffledDeck();
    const a = [...d.slice(0, 5), d[5], d[6]], b = [...d.slice(0, 5), d[7], d[8]];
    const slow = Math.sign(C.compare(C.evaluate(a).score, C.evaluate(b).score));
    const fast = Math.sign(O.strength(a.map(O.toInt)) - O.strength(b.map(O.toInt)));
    assert.strictEqual(fast, slow, `${a} / ${b}`);
  }
});

test('percentuali note del Texas Hold\'em', () => {
  const near = (hand, board, rivals, expected) => {
    const p = O.winChance(hand.split(' '), board ? board.split(' ') : [], rivals, 40000) * 100;
    assert.ok(Math.abs(p - expected) < 2, `${hand} contro ${rivals}: ${p.toFixed(1)}% invece di ${expected}%`);
  };
  near('As Ad', '', 1, 85.2);
  near('As Ad', '', 8, 34.9);
  near('As Ks', '', 1, 67.0);
  near('7s 2d', '', 1, 34.6);
  near('2s 3d', 'Ts Js Qs Ks As', 1, 50);  // scala reale in tavola: sempre pareggio
  near('As Ks', 'Ts Js Qs 2d 3h', 1, 100); // scala reale in mano
});

test('si attiva solo con le carte nell\'app e tra una mano e l\'altra', () => {
  const t = E.createTable({}, true);
  E.addPlayer(t, 'A', 'A'); E.addPlayer(t, 'B', 'B');
  assert.strictEqual(E.publicView(t, 'A').odds, false);
  E.setOdds(t, true);
  assert.strictEqual(E.publicView(t, 'B').odds, true);
  E.startHand(t);
  assert.throws(() => E.setOdds(t, false), /tra una mano/);
  assert.throws(() => E.setOdds(E.createTable(), true), /carte nell'app/);
});
