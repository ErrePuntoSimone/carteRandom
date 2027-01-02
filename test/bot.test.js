'use strict';
process.env.BOT_MS = '5';
process.env.BRISCOLA_TRICK_MS = '5';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { server } = require('../server');
const B = require('../games/briscola/engine');
const { chooseCard } = require('../games/briscola/bot');
const E = require('../games/poker/engine');
const { decide } = require('../games/poker/bot');
const poker = require('../games/poker/server');
const briscola = require('../games/briscola/server');

let base;
before(() => new Promise((r) => server.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
after(() => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }));

const post = async (path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};
const until = async (fn) => {
  const end = Date.now() + 10000;
  while (!fn()) { assert.ok(Date.now() < end, 'tempo scaduto'); await new Promise((r) => setTimeout(r, 5)); }
};

test('briscola: il bot batte nettamente chi gioca a caso', () => {
  for (const mode of [2, 4]) {
    let won = 0, lost = 0;
    for (let i = 0; i < 300; i++) {
      const g = B.createGame(mode);
      for (let p = 0; p < mode; p++) B.addPlayer(g, `p${p}`, `P${p}`);
      g.dealerIdx = i; // si alterna chi inizia
      B.start(g);
      while (g.phase !== 'over') {
        if (g.phase === 'trick') { B.collect(g); continue; }
        const { id } = g.players[g.turnIdx];
        const hand = g.hands[id];
        const card = g.turnIdx % 2 === 0 ? chooseCard(g, id) : hand[Math.floor(Math.random() * hand.length)];
        B.play(g, id, card.id);
      }
      if (g.result.winner === 0) won += 1; else if (g.result.winner === 1) lost += 1;
    }
    assert.ok(won > lost * 1.8, `in ${mode}: ${won} vinte, ${lost} perse`);
  }
});

test('poker: mosse sempre valide, e i bot battono chi chiama sempre', () => {
  let bot = 0, caller = 0;
  for (let m = 0; m < 60; m++) {
    const t = E.createTable({}, true);
    E.addPlayer(t, 'bot', 'bot'); E.addPlayer(t, 'c', 'c');
    for (let hand = 0; hand < 40 && t.seats.every((s) => s.stack > 0); hand++) {
      E.startHand(t);
      while (t.phase === 'betting') {
        const av = E.available(t);
        E.act(t, av.playerId, av.playerId === 'bot' ? decide(t) : { type: av.canCheck ? 'check' : 'call' });
      }
    }
    bot += t.seats[0].stack; caller += t.seats[1].stack;
  }
  assert.ok(bot > caller * 1.3, `bot ${bot}, chi chiama sempre ${caller}`);
});

test('briscola da soli contro un bot: la partita arriva in fondo', async () => {
  const a = (await post('/api/briscola/rooms', { name: 'Anna', mode: 2 })).data;
  const path = `/api/briscola/rooms/${a.code}`;
  assert.strictEqual((await post(`${path}/addBot`, a)).status, 200);
  assert.strictEqual((await post(`${path}/addBot`, a)).status, 400, 'tavolo pieno');
  assert.strictEqual((await post(`${path}/join`, { name: 'Bruno' })).status, 400);
  assert.strictEqual((await post(`${path}/start`, a)).status, 200);
  const g = briscola.rooms.get(a.code).game;
  while (g.phase !== 'over') {
    await until(() => g.phase === 'over' || (g.phase === 'playing' && g.players[g.turnIdx].id === a.playerId));
    if (g.phase !== 'over') assert.strictEqual((await post(`${path}/play`, { ...a, cardId: g.hands[a.playerId][0].id })).status, 200);
  }
  assert.strictEqual(g.result.points[0] + g.result.points[1], 120);
});

test('poker da soli contro i bot: più mani di fila, e si possono togliere', async () => {
  const a = (await post('/api/poker/rooms', { name: 'Anna', cards: true })).data;
  const path = `/api/poker/rooms/${a.code}`;
  for (let i = 0; i < 3; i++) assert.strictEqual((await post(`${path}/addBot`, a)).status, 200);
  const t = poker.rooms.get(a.code).game;
  for (let hand = 0; hand < 6; hand++) {
    assert.strictEqual((await post(`${path}/start`, a)).status, 200);
    while (t.phase === 'betting') {
      await until(() => t.phase !== 'betting' || t.hand.toAct === a.playerId);
      if (t.phase === 'betting') await post(`${path}/act`, { ...a, type: E.available(t).canCheck ? 'check' : 'fold' });
    }
    assert.strictEqual(t.phase, 'over');
  }
  const bot = t.seats.find((s) => s.bot).id;
  assert.strictEqual((await post(`${path}/removeBot`, { ...a, botId: a.playerId })).status, 400);
  assert.strictEqual((await post(`${path}/removeBot`, { ...a, botId: bot })).status, 200);
  assert.strictEqual(t.seats.length, 3);
  const real = (await post('/api/poker/rooms', { name: 'Anna' })).data;
  assert.strictEqual((await post(`/api/poker/rooms/${real.code}/addBot`, real)).status, 400);
});
