'use strict';
// Il bot della Briscola: sceglie guardando solo la propria mano, la presa in corso e la briscola.
const B = require('./engine');

function chooseCard(g, id) {
  const hand = g.hands[id];
  const trump = g.briscola.suit;
  // quanto costa buttare via una carta: i punti, e un po' di più se è una briscola
  const cost = (c) => c.points + (c.suit === trump ? 5 : 0) + B.STRENGTH[c.rank] / 20;
  const cheapest = (cards) => cards.slice().sort((a, b) => cost(a) - cost(b))[0];
  if (!g.trick.length) return cheapest(hand);

  let best = g.trick[0];
  for (const t of g.trick.slice(1)) if (B.beats(t.card, best.card, trump)) best = t;
  const seatOf = (pid) => g.players.findIndex((p) => p.id === pid);
  const last = g.trick.length === g.mode - 1;
  const mateWins = g.mode === 4 && seatOf(best.playerId) % 2 === seatOf(id) % 2;
  if (mateWins) {
    // il compagno prende: se la presa è al sicuro gli si "carica" sopra
    const safe = last || best.card.suit === trump;
    const load = hand.filter((c) => c.suit !== trump && c.points >= 10);
    return safe && load.length ? load[0] : cheapest(hand);
  }

  const points = g.trick.reduce((s, t) => s + t.card.points, 0);
  const winners = hand.filter((c) => B.beats(c, best.card, trump));
  // senza briscola si prende con la carta che vale di più
  const plain = winners.filter((c) => c.suit !== trump).sort((a, b) => b.points - a.points);
  if (plain.length) return plain[0];
  const trumps = winners.sort((a, b) => cost(a) - cost(b));
  // la briscola si spende solo per una presa che vale; quelle grosse (Asso e Tre) solo per un carico
  if (trumps.length && points >= (trumps[0].points >= 10 ? 10 : 3)) return trumps[0];
  return cheapest(hand);
}

module.exports = { chooseCard };
