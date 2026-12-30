'use strict';
// Controllo statistico dei mazzi: ogni carta deve finire in ogni posizione con la stessa frequenza.
const { test } = require('node:test');
const assert = require('node:assert');
const poker = require('../games/poker/cards');
const briscola = require('../games/briscola/engine');
const carte = require('../games/carte/server');
const { buildDeck } = require('../games/carte/decks');

const ROUNDS = 20000;

// Quante deviazioni standard il chi quadro si allontana dal valore atteso.
function bias(size, shuffled) {
  const counts = Array.from({ length: size }, () => new Uint32Array(size));
  for (let r = 0; r < ROUNDS; r++) shuffled().forEach((card, pos) => { counts[pos][card] += 1; });
  const expected = ROUNDS / size;
  let chi = 0;
  for (const row of counts) for (const x of row) chi += (x - expected) ** 2 / expected;
  const df = (size - 1) ** 2;
  return (chi - df) / Math.sqrt(2 * df);
}
// Con un mazzo equo superare 8 è praticamente impossibile: il test non fallisce per sfortuna.
const LIMIT = 8;
const range = (n) => Array.from({ length: n }, (_, i) => i);

test('poker: mescolamento equo', () => {
  const index = new Map(poker.shuffledDeck().sort().map((c, i) => [c, i]));
  assert.ok(bias(52, () => poker.shuffledDeck().map((c) => index.get(c))) < LIMIT);
});

test('briscola: mescolamento equo', () => {
  const deck = range(briscola.fullDeck().length);
  assert.ok(bias(deck.length, () => briscola.shuffle(deck, briscola.defaultRng)) < LIMIT);
});

test('carte random: mescolamento equo', () => {
  const deck = range(buildDeck('francesi').length);
  assert.ok(bias(deck.length, () => carte.shuffle(deck)) < LIMIT);
});

test('il controllo riconosce un mescolamento sbagliato', () => {
  // errore classico: scambiare ogni carta con una posizione qualsiasi del mazzo
  const wrong = () => {
    const a = range(52);
    for (let i = 0; i < 52; i++) { const j = Math.floor(Math.random() * 52); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  assert.ok(bias(52, wrong) > LIMIT);
});
