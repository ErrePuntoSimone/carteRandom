'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { server } = require('../server');
const { split } = require('../games/scontrino/server');
const { parseReceipt } = require('../public/scontrino/parse');

let base;
before(() => new Promise((r) => server.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
after(() => new Promise((r) => server.close(r)));
const post = async (path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};

test('lettura delle righe dello scontrino', () => {
  const r = parseReceipt([
    'TRATTORIA DA MARIO', 'VIA ROMA 12', 'DESCRIZIONE  IVA  Prezzo(€)',
    'COPERTO 10% 6,00', '2 X 4,50', 'BIRRA MEDIA 10% 9,00', '2x Caffè 2,40',
    'PIZZA 4 FORMAGGI ...... 9.50 €', 'Sconto fedeltà -2,00', 'SUBTOTALE 24,90',
    'TOTALE COMPLESSIVO 24,90', 'di cui IVA 2,26', 'Pagamento contante 30,00', 'Resto 5,10',
  ].join('\n'));
  assert.strictEqual(r.total, 2490);
  assert.deepStrictEqual(r.items.map((i) => [i.name, i.price]), [
    ['COPERTO', 600], ['BIRRA MEDIA', 450], ['BIRRA MEDIA', 450], ['Caffè', 120], ['Caffè', 120],
    ['PIZZA 4 FORMAGGI', 950], ['Sconto fedeltà', -200],
  ]);
});

test('le quote sommano sempre al totale, al centesimo', () => {
  const item = (price, by = [], all = false) => ({ price, by: new Set(by), all });
  const { due, unassigned } = split([item(1000, [], true), item(1000, [], true), item(-100, [], true), item(500, ['b']), item(300)], ['a', 'b', 'c']);
  assert.strictEqual(unassigned, 300);
  assert.strictEqual(due.a + due.b + due.c, 2400);
  assert.ok(Math.abs(due.a - due.c) <= 2); // arrotondamenti di più voci
});

test('stanza: solo l\'host modifica le voci, ognuno sceglie le sue', async () => {
  const host = (await post('/api/scontrino/rooms', { name: 'Anna' })).data;
  const room = `/api/scontrino/rooms/${host.code}`;
  const guest = (await post(`${room}/join`, { name: 'Bruno' })).data;
  const items = [{ name: 'Pizza', price: 800 }];
  assert.strictEqual((await post(`${room}/load`, { ...guest, items })).status, 403);
  assert.strictEqual((await post(`${room}/load`, { ...host, items: [{ name: 'x', price: 1.5 }] })).status, 400);
  assert.strictEqual((await post(`${room}/load`, { ...host, items, total: 800 })).status, 200);
  assert.strictEqual((await post(`${room}/claim`, { ...guest, itemId: 1, mine: true })).status, 200);
  assert.strictEqual((await post(`${room}/remove`, { ...guest, itemId: 1 })).status, 403);
});
