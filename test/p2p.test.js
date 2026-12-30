'use strict';
process.env.SPINTONI_DURATION = '20';
process.env.SPINTONI_COUNTDOWN = '0';
process.env.ARENA_COUNTDOWN = '0';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { server } = require('../server');

let base;
before(() => new Promise((r) => server.listen(0, () => { base = `127.0.0.1:${server.address().port}`; r(); })));
after(() => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }));

const SIMS = { arena: require('../public/arena/sim').Sim, spintoni: require('../public/spintoni/sim').Sim };

// generatore ripetibile, con lo stato copiabile
function seeded(seed) {
  const rng = () => { rng.s = (rng.s * 1103515245 + 12345) % 2147483648; return rng.s / 2147483648; };
  rng.s = seed;
  return rng;
}

for (const [game, Sim] of Object.entries(SIMS)) {
  test(`${game}: la partita ripresa da un salvataggio prosegue identica`, () => {
    const chars = Object.keys(game === 'arena' ? require('../public/arena/shared').CHARS : require('../public/spintoni/shared').CHARS);
    const rngA = seeded(7);
    const a = new Sim({ players: chars.slice(0, 4).map((char, i) => ({ id: `b${i}`, name: `B${i}`, char, bot: true })), rng: rngA });
    for (let round = 0; round < 40 && !a.over; round++) {
      for (let i = 0; i < 37; i++) a.step();
      const rngB = seeded(rngA.s);
      const b = Sim.restore(JSON.parse(JSON.stringify(a.dump())), rngB);
      const before = rngA.s;
      for (let i = 0; i < 20; i++) {
        a.step(); b.step();
        assert.deepStrictEqual(b.snapshot('b0'), a.snapshot('b0'));
      }
      assert.ok(rngA.s === rngB.s, `stesse estrazioni da ${before}`);
      assert.deepStrictEqual(b.results(), a.results());
    }
  });
}

async function post(path, body) {
  const res = await fetch(`http://${base}/api/spintoni/rooms${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
}
async function connect(code, p) {
  const ws = new WebSocket(`ws://${base}/api/spintoni/rooms/${code}/ws?playerId=${p.playerId}&token=${p.token}`);
  const c = { ws, got: [], send: (m) => ws.send(JSON.stringify(m)), last: (t) => c.got.filter((m) => m.t === t).pop() };
  ws.onmessage = (e) => c.got.push(JSON.parse(e.data));
  await new Promise((r) => { ws.onopen = r; });
  c.until = async (fn, ms = 5000) => {
    const end = Date.now() + ms;
    while (!fn()) { assert.ok(Date.now() < end, 'tempo scaduto'); await new Promise((r) => setTimeout(r, 10)); }
  };
  return c;
}
async function match() {
  const a = (await post('', { name: 'Anna' })).data;
  const b = (await post(`/${a.code}/join`, { name: 'Bruno' })).data;
  await post(`/${a.code}/start`, a);
  const A = await connect(a.code, a);
  const B = await connect(a.code, b);
  await A.until(() => A.last('peer'));
  return { a, b, A, B };
}
async function taken() {
  const m = await match();
  m.A.send({ t: 'claim', peers: [m.b.playerId] });
  await m.A.until(() => m.A.last('take'));
  return m;
}

test('solo l\'host collegato a tutti può prendere la partita', async () => {
  const { a, b, A, B } = await match();
  B.send({ t: 'claim', peers: [a.playerId] });
  A.send({ t: 'claim', peers: [] });
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!A.last('take') && !B.last('take'));
  A.send({ t: 'claim', peers: [b.playerId] });
  await A.until(() => A.last('take'));
  await B.until(() => B.last('auth'));
  assert.strictEqual(B.last('auth').direct, true);
  // ora il server non simula più: niente stati, gli input arrivati qui vanno all'host
  await new Promise((r) => setTimeout(r, 100));
  const n = B.got.filter((m) => m.t === 's').length;
  B.send({ t: 'in', s: 5, mx: 1 });
  await A.until(() => A.last('fin'));
  assert.strictEqual(A.last('fin').id, b.playerId);
  assert.strictEqual(B.got.filter((m) => m.t === 's').length, n);
  A.ws.close(); B.ws.close();
});

test('se l\'host sparisce il server riparte dall\'ultimo salvataggio', async () => {
  for (const gone of ['chiude', 'tace']) {
    const { A, B } = await taken();
    const { ep, state } = A.last('take');
    const sim = SIMS.spintoni.restore(state);
    for (let i = 0; i < 300; i++) sim.step();
    A.send({ t: 'save', ep, state: sim.dump() });
    await new Promise((r) => setTimeout(r, 100));
    if (gone === 'chiude') A.ws.close();
    await B.until(() => B.last('s') && B.last('s').ep > ep);
    assert.ok(B.got.find((m) => m.t === 's' && m.ep > ep).k > sim.tick, 'prosegue dal salvataggio');
    A.ws.close(); B.ws.close();
  }
});

test('partita finita dall\'host: i risultati li dà il server, con i nomi veri', async () => {
  const { a, A, B } = await taken();
  const { ep, state } = A.last('take');
  state.over = true;
  state.fighters.find((f) => f.id === a.playerId).name = '<b>Finto</b>';
  A.send({ t: 'back', ep, state });
  await B.until(() => B.last('end'));
  assert.deepStrictEqual(B.last('end').results.map((r) => r.name).sort(), ['Anna', 'Bruno']);
  A.ws.close(); B.ws.close();
});

test('stati falsi rifiutati: la partita prosegue da quello del server', async () => {
  const wrong = [
    (s) => { s.fighters[0].kos = '<img>'; },
    (s) => { s.fighters[0].id = 'intruso'; },
    (s) => { s.fighters[0].x = 1e300; },
    (s) => { s.time = null; },
    (s) => { s.fighters = 3; },
    (s) => { s.fighters[0].sts = null; }, // passa i controlli ma fa fallire la simulazione
  ];
  const log = console.error;
  console.error = () => {};
  try {
    await Promise.all(wrong.map(async (spoil) => {
      const { A, B } = await taken();
      const { ep, state } = A.last('take');
      spoil(state);
      A.send({ t: 'back', ep, state });
      await B.until(() => B.last('end') || (B.last('s') && B.last('s').ep > ep));
      A.ws.close(); B.ws.close();
    }));
  } finally { console.error = log; }
  assert.strictEqual((await fetch(`http://${base}/healthz`)).status, 200);
});

test('chi esce durante una partita diretta viene tolto anche dall\'host', async () => {
  const { a, b, A, B } = await taken();
  await post(`/${a.code}/leave`, b);
  await A.until(() => A.last('peers'));
  assert.deepStrictEqual(A.last('peers').peers, []);
  A.ws.close(); B.ws.close();
});
