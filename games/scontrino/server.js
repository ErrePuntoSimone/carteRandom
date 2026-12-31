'use strict';
// "Scontrino": si fotografa il conto, ognuno tocca quello che ha preso, l'app fa le quote.
// La foto viene letta sul telefono: al server arrivano solo voci e prezzi (in centesimi).
const { createRoomManager } = require('../../lib/rooms');
const { httpError } = require('../../lib/http');

const MAX_ITEMS = 200;

function cleanItem(raw) {
  const name = String(raw?.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const price = raw?.price;
  if (!name) throw httpError(400, 'Scrivi il nome della voce.');
  if (!Number.isInteger(price) || Math.abs(price) > 10_000_000) throw httpError(400, 'Prezzo non valido.');
  return { name, price };
}
const newItem = (game, raw) => ({ ...cleanItem(raw), id: ++game.lastId, by: new Set(), all: false });

function findItem(game, id) {
  const item = game.items.find((i) => i.id === id);
  if (!item) throw httpError(404, 'Voce non trovata.');
  return item;
}

// Ogni voce si divide in parti uguali; i centesimi che avanzano ruotano, così non pagano sempre gli stessi.
function split(items, ids) {
  const due = Object.fromEntries(ids.map((id) => [id, 0]));
  let unassigned = 0;
  items.forEach((item, n) => {
    const who = item.all ? ids : ids.filter((id) => item.by.has(id));
    if (!who.length) { unassigned += item.price; return; }
    const base = Math.trunc(item.price / who.length);
    const rest = item.price - base * who.length;
    who.forEach((id, i) => {
      due[id] += base + ((i - n % who.length + who.length) % who.length < Math.abs(rest) ? Math.sign(rest) : 0);
    });
  });
  return { due, unassigned };
}

const manager = createRoomManager({
  createGame: () => ({ items: [], total: null, lastId: 0 }),
  onLeave: (room, player) => { for (const item of room.game.items) item.by.delete(player.id); },
  view: (room) => ({
    items: room.game.items.map((i) => ({ id: i.id, name: i.name, price: i.price, all: i.all, by: [...i.by] })),
    total: room.game.total,
    ...split(room.game.items, [...room.players.keys()]),
  }),
  actions: {
    // nuovo scontrino letto: sostituisce le voci
    load(room, player, body, { requireHost }) {
      requireHost(room, player);
      if (!Array.isArray(body.items) || body.items.length > MAX_ITEMS) throw httpError(400, 'Elenco non valido.');
      const total = body.total ?? null;
      if (total !== null && !Number.isInteger(total)) throw httpError(400, 'Totale non valido.');
      room.game.items = body.items.map((i) => newItem(room.game, i));
      room.game.total = total;
    },
    add(room, player, body, { requireHost }) {
      requireHost(room, player);
      if (room.game.items.length >= MAX_ITEMS) throw httpError(400, 'Troppe voci.');
      room.game.items.push(newItem(room.game, body));
    },
    edit(room, player, body, { requireHost }) {
      requireHost(room, player);
      Object.assign(findItem(room.game, body.itemId), cleanItem(body));
    },
    remove(room, player, body, { requireHost }) {
      requireHost(room, player);
      const item = findItem(room.game, body.itemId);
      room.game.items.splice(room.game.items.indexOf(item), 1);
    },
    all(room, player, body, { requireHost }) {
      requireHost(room, player);
      findItem(room.game, body.itemId).all = !!body.all;
    },
    claim(room, player, body) {
      const item = findItem(room.game, body.itemId);
      if (body.mine) item.by.add(player.id);
      else item.by.delete(player.id);
    },
  },
});

module.exports = { rooms: manager.rooms, handleApi: manager.handleApi, split };
