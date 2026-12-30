'use strict';
// Probabilità di vincere una mano di Texas Hold'em contro avversari con carte sconosciute:
// si completano molte mani a caso e si contano le vittorie (un pareggio vale la sua quota di piatto).
// Usato dal browser e, nei test, da Node.
(function (root) {
  const RANKS = '23456789TJQKA', SUITS = 'shdc';
  const toInt = (c) => RANKS.indexOf(c[0]) * 4 + SUITS.indexOf(c[1]);

  // carta più alta di una scala tra i valori presenti (bit 0 = due, bit 12 = asso), -1 se non c'è
  function straightHigh(mask) {
    for (let hi = 12; hi >= 4; hi--) if (((mask >> (hi - 4)) & 31) === 31) return hi;
    return (mask & 0x100f) === 0x100f ? 3 : -1;
  }
  // forza di 7 carte (interi 0..51) come numero unico: più alto = mano migliore.
  // Versione veloce di games/poker/cards.js, che resta quella che decide chi vince (i test le confrontano).
  const count = new Int8Array(13), suitCount = new Int8Array(4), suitMask = new Int16Array(4);
  function strength(cards) {
    count.fill(0); suitCount.fill(0); suitMask.fill(0);
    let mask = 0;
    for (let i = 0; i < 7; i++) {
      const r = cards[i] >> 2, s = cards[i] & 3;
      count[r]++; suitCount[s]++; suitMask[s] |= 1 << r; mask |= 1 << r;
    }
    // categoria seguita dai valori che contano, sempre 5 cifre in base 13
    const pack = (cat, a, b, kickMask, kicks) => {
      let v = cat, digits = 0;
      if (a >= 0) { v = v * 13 + a; digits++; }
      if (b >= 0) { v = v * 13 + b; digits++; }
      for (let r = 12; r >= 0 && kicks > 0; r--) if ((kickMask >> r) & 1) { v = v * 13 + r; digits++; kicks--; }
      for (; digits < 5; digits++) v *= 13;
      return v;
    };
    let flush = -1;
    for (let s = 0; s < 4; s++) if (suitCount[s] >= 5) flush = s;
    if (flush >= 0) {
      const hi = straightHigh(suitMask[flush]);
      if (hi >= 0) return pack(8, hi, -1, 0, 0);
    }
    let four = -1, three = -1, pair = -1, pair2 = -1; // un secondo tris vale come coppia
    for (let r = 12; r >= 0; r--) {
      if (count[r] === 4) four = r;
      else if (count[r] === 3 && three < 0) three = r;
      else if (count[r] >= 2) { if (pair < 0) pair = r; else if (pair2 < 0) pair2 = r; }
    }
    if (four >= 0) return pack(7, four, -1, mask & ~(1 << four), 1);
    if (three >= 0 && pair >= 0) return pack(6, three, pair, 0, 0);
    if (flush >= 0) return pack(5, -1, -1, suitMask[flush], 5);
    const hi = straightHigh(mask);
    if (hi >= 0) return pack(4, hi, -1, 0, 0);
    if (three >= 0) return pack(3, three, -1, mask & ~(1 << three), 2);
    if (pair2 >= 0) return pack(2, pair, pair2, mask & ~(1 << pair) & ~(1 << pair2), 1);
    if (pair >= 0) return pack(1, pair, -1, mask & ~(1 << pair), 3);
    return pack(0, -1, -1, mask, 5);
  }

  /** Probabilità (0..1) di vincere con `mine` e le carte comuni `board` contro `opponents` avversari. */
  function winChance(mine, board, opponents, rounds = 5000) {
    const known = [...mine, ...board].map(toInt);
    const deck = [];
    for (let c = 0; c < 52; c++) if (!known.includes(c)) deck.push(c);
    const missing = 5 - board.length, need = missing + opponents * 2;
    const hand = new Array(7), other = new Array(7);
    for (let i = 0; i < known.length; i++) hand[i] = known[i];
    for (let i = 0; i < board.length; i++) other[i + 2] = known[i + 2];
    let won = 0;
    for (let k = 0; k < rounds; k++) {
      for (let i = 0; i < need; i++) {
        const j = i + Math.floor(Math.random() * (deck.length - i));
        const c = deck[i]; deck[i] = deck[j]; deck[j] = c;
      }
      for (let i = 0; i < missing; i++) hand[2 + board.length + i] = other[2 + board.length + i] = deck[i];
      const me = strength(hand);
      let tied = 1;
      for (let o = 0; o < opponents && tied; o++) {
        other[0] = deck[missing + o * 2]; other[1] = deck[missing + o * 2 + 1];
        const s = strength(other);
        if (s > me) tied = 0; else if (s === me) tied++;
      }
      if (tied) won += 1 / tied;
    }
    return won / rounds;
  }

  const api = { strength, winChance, toInt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PokerOdds = api;
})(typeof self !== 'undefined' ? self : this);
