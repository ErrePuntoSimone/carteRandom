'use strict';
// Il bot del poker: stima le probabilità di vincere dalle sue carte e da quelle comuni
// (non guarda le carte degli altri) e le confronta con quanto costa restare in gioco.
const E = require('./engine');
const { winChance } = require('../../public/poker/odds');

const BOARD_SIZE = [0, 3, 4, 5];

function decide(t, rng = Math.random) {
  const h = t.hand;
  const av = E.available(t);
  const id = av.playerId;
  const rivals = h.order.filter((x) => x !== id && !h.players[x].folded).length;
  const p = winChance(h.hole[id], h.fullBoard.slice(0, BOARD_SIZE[h.street]), rivals, 1000);
  const strength = p * (rivals + 1); // 1 = mano nella media
  const need = av.toCall / (av.pot + av.toCall || 1);
  const stack = t.seats.find((s) => s.id === id).stack;
  const r = rng();

  // rilancia con le mani forti, ogni tanto per bluff
  const strong = strength > 1.5 && (av.toCall <= av.pot / 2 || p > 0.75);
  if (av.canRaise && ((strong && r < 0.7) || (av.canCheck && r > 0.93))) {
    const size = Math.round(h.currentBet + (av.pot + av.toCall) * (0.4 + rng() * 0.6));
    const amount = Math.max(av.minTo, Math.min(av.maxTo, size));
    return amount >= av.maxTo ? { type: 'allin' } : { type: 'raise', amount };
  }
  if (av.canCheck) return { type: 'check' };
  // per una grossa parte delle proprie fiches serve una mano davvero buona
  if (av.toCall > stack * 0.35) return { type: strength > 1.5 && p > need ? 'call' : 'fold' };
  // chiamate piccole: si guarda anche qualche mano mediocre
  const cheap = av.toCall <= h.bb * 2 && strength > 0.8 + r * 0.3;
  return { type: p > need || cheap ? 'call' : 'fold' };
}

module.exports = { decide };
