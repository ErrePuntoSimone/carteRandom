'use strict';
// Conta fiches: chi paga chi, col minimo numero di pagamenti.
(function (root) {
  const MAX_EXACT = 16; // oltre, 2^n combinazioni sarebbero troppe: si usa solo il greedy

  // Chi ha perso di più paga chi ha vinto di più: al massimo (persone - 1) pagamenti.
  function greedy(people) {
    const losers = people.filter((p) => p.v < 0).map((p) => ({ name: p.name, v: -p.v })).sort((a, b) => b.v - a.v);
    const winners = people.filter((p) => p.v > 0).map((p) => ({ ...p })).sort((a, b) => b.v - a.v);
    const out = [];
    let i = 0, j = 0;
    while (i < losers.length && j < winners.length) {
      const amt = Math.min(losers[i].v, winners[j].v);
      out.push({ from: losers[i].name, to: winners[j].name, amt });
      losers[i].v -= amt; winners[j].v -= amt;
      if (losers[i].v === 0) i++;
      if (winners[j].v === 0) j++;
    }
    return out;
  }

  // Divide le persone nel maggior numero possibile di gruppi a somma zero.
  // Ogni gruppo in pari fa risparmiare un pagamento. Se i conti non tornano, l'ultimo gruppo resta scoperto.
  function split(people) {
    const n = people.length;
    const size = 1 << n;
    const sum = new Array(size).fill(0);
    const best = new Uint8Array(size); // gruppi in pari ottenibili aggiungendo le persone una alla volta
    const last = new Uint8Array(size); // ultima persona aggiunta
    for (let mask = 1; mask < size; mask++) {
      const low = 31 - Math.clz32(mask & -mask);
      sum[mask] = sum[mask & (mask - 1)] + people[low].v;
      let top = -1;
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i) && best[mask ^ (1 << i)] > top) { top = best[mask ^ (1 << i)]; last[mask] = i; }
      }
      best[mask] = top + (sum[mask] === 0 ? 1 : 0);
    }
    const groups = [];
    let group = [];
    for (let mask = size - 1; mask; mask ^= 1 << last[mask]) {
      if (sum[mask] === 0 && group.length) { groups.push(group); group = []; }
      group.push(people[last[mask]]);
    }
    if (group.length) groups.push(group);
    return groups;
  }

  // people: [{ name, v }] con v = saldo in centesimi interi. Restituisce [{ from, to, amt }] in centesimi.
  function settle(people) {
    const rest = people.filter((p) => p.v !== 0);
    const groups = rest.length <= MAX_EXACT ? split(rest) : [rest];
    return groups.flatMap(greedy).sort((a, b) => b.amt - a.amt);
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { settle };
  else root.FichesSettle = { settle };
})(typeof self !== 'undefined' ? self : this);
