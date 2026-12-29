'use strict';
// Mazzo e valutazione delle mani per il Texas Hold'em con le carte nell'app.
// Una carta è una stringa valore+seme: 'As' asso di picche, 'Td' dieci di quadri (semi: s h d c).
const crypto = require('crypto');

const RANKS = '23456789TJQKA';
const value = (card) => RANKS.indexOf(card[0]) + 2; // 2..14

function shuffledDeck() {
  const deck = [];
  for (const s of 'shdc') for (const r of RANKS) deck.push(r + s);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Punteggio di al massimo 5 carte: [categoria, valori in ordine di importanza].
// Categorie: 0 carta alta, 1 coppia, 2 doppia, 3 tris, 4 scala, 5 colore, 6 full, 7 poker, 8 scala colore.
function score(cards) {
  const count = new Map();
  for (const c of cards) count.set(value(c), (count.get(value(c)) || 0) + 1);
  const groups = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const vals = groups.map((g) => g[0]);
  const [first, second] = groups.map((g) => g[1]);

  const flush = cards.length === 5 && cards.every((c) => c[1] === cards[0][1]);
  let straight = 0; // carta più alta della scala
  if (vals.length === 5) {
    if (vals[0] - vals[4] === 4) straight = vals[0];
    else if (vals[0] === 14 && vals[1] === 5) straight = 5; // A-2-3-4-5
  }
  if (flush && straight) return [8, straight];
  if (first === 4) return [7, ...vals];
  if (first === 3 && second === 2) return [6, ...vals];
  if (flush) return [5, ...vals];
  if (straight) return [4, straight];
  if (first === 3) return [3, ...vals];
  if (first === 2 && second === 2) return [2, ...vals];
  if (first === 2) return [1, ...vals];
  return [0, ...vals];
}

function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

function combinations(cards, k) {
  if (k === 0) return [[]];
  if (cards.length < k) return [];
  const [head, ...rest] = cards;
  return [...combinations(rest, k - 1).map((c) => [head, ...c]), ...combinations(rest, k)];
}

const PLURAL = { 11: 'Fanti', 12: 'Donne', 13: 'Re', 14: 'Assi' };
const SINGLE = { 2: 'Due', 3: 'Tre', 4: 'Quattro', 5: 'Cinque', 6: 'Sei', 7: 'Sette', 8: 'Otto', 9: 'Nove', 10: 'Dieci', 11: 'Fante', 12: 'Donna', 13: 'Re', 14: 'Asso' };
const many = (v) => PLURAL[v] || SINGLE[v];
const upTo = (v) => (v === 14 || v === 8 ? `all'${SINGLE[v]}` : v === 12 ? 'alla Donna' : `al ${SINGLE[v]}`);

function describe([cat, a, b]) {
  switch (cat) {
    case 8: return a === 14 ? 'Scala reale' : `Scala colore ${upTo(a)}`;
    case 7: return `Poker di ${many(a)}`;
    case 6: return `Full di ${many(a)} e ${many(b)}`;
    case 5: return `Colore ${upTo(a)}`;
    case 4: return `Scala ${upTo(a)}`;
    case 3: return `Tris di ${many(a)}`;
    case 2: return `Doppia coppia, ${many(a)} e ${many(b)}`;
    case 1: return `Coppia di ${many(a)}`;
    default: return `Carta alta, ${SINGLE[a]}`;
  }
}

// La mano migliore tra le carte date (da 2 a 7).
function evaluate(cards) {
  let best = null;
  for (const five of combinations(cards, Math.min(5, cards.length))) {
    const s = score(five);
    if (!best || compare(s, best.score) > 0) best = { score: s, cards: five };
  }
  return { ...best, name: describe(best.score) };
}

module.exports = { shuffledDeck, evaluate, compare };
