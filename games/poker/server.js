'use strict';
// Minigioco "Poker": stanze multiplayer che gestiscono turni, dealer, bui, puntate e fiches.
// Le carte sono quelle vere sul tavolo oppure, se il tavolo è creato con `cards: true`, le dà l'app.
const E = require('./engine');
const { decide } = require('./bot');
const { createRoomManager } = require('../../lib/rooms');
const { httpError } = require('../../lib/http');

// Chi può gestire il tavolo (avviare mani, assegnare piatti, agire per altri):
// l'host della stanza e il dealer della mano.
const MAX_SEATS = 12;
const BOT_NAMES = ['Nino', 'Carmela', 'Pasquale', 'Rosaria', 'Ciro', 'Nunzia', 'Salvo', 'Mimmo', 'Tina', 'Rocco', 'Lina'];
const botDelay = () => Number(process.env.BOT_MS) || 1100;

// Se tocca a un bot, gioca dopo un attimo (e così via finché tocca a una persona).
function advance(room) {
  const t = room.game;
  const botTurn = () => t.phase === 'betting' && (t.seats.find((s) => s.id === t.hand.toAct) || {}).bot;
  if (t.timer || !botTurn()) return;
  t.timer = setTimeout(() => {
    t.timer = null;
    if (manager.rooms.get(room.code) !== room || !botTurn()) return;
    try { E.act(t, t.hand.toAct, decide(t)); }
    catch (err) { console.error(err); return; }
    manager.broadcast(room);
    advance(room);
  }, botDelay());
  t.timer.unref?.();
}

function isManager(room, player) {
  return room.hostId === player.id || room.game.dealerId === player.id;
}
function requireManager(room, player) {
  if (!isManager(room, player)) throw httpError(403, 'Solo l\'host o il dealer possono farlo.');
}

const manager = createRoomManager({
  maxPlayers: 12,
  listInfo(room) { return { label: `${room.game.cards ? 'Carte nell\'app' : 'Carte vere'} · ${room.game.phase !== 'lobby' ? 'in corso' : 'in attesa'}` }; },
  createGame(host, room, body) {
    const t = E.createTable({}, !!body && body.cards === true);
    E.addPlayer(t, host.id, host.name);
    return t;
  },
  canJoin(room) { return room.game.seats.length >= MAX_SEATS ? 'Il tavolo è pieno.' : null; },
  onJoin(room, player) { E.addPlayer(room.game, player.id, player.name); },
  onLeave(room, player) {
    E.removePlayer(room.game, player.id);
    advance(room);
  },
  view(room, viewerId) { return { table: E.publicView(room.game, viewerId) }; },
  actions: {
    // impostazioni: fiches iniziali e bui (host)
    settings(room, player, body, { requireHost }) {
      requireHost(room, player);
      E.updateSettings(room.game, body);
    },
    // mostra o no a ognuno la propria percentuale di vincita (host, tra una mano e l'altra)
    odds(room, player, body, { requireHost }) {
      requireHost(room, player);
      E.setOdds(room.game, !!body.value);
    },
    start(room, player) {
      requireManager(room, player);
      const t = room.game;
      // i bot rimasti senza fiches ricaricano da soli
      if (t.phase !== 'betting' && t.phase !== 'showdown') for (const s of t.seats) if (s.bot && s.stack === 0) E.rebuy(t, s.id);
      E.startHand(t);
      advance(room);
    },
    // i bot giocano solo con le carte nell'app (con le carte vere non avrebbero carte)
    addBot(room, player, body, { requireHost }) {
      requireHost(room, player);
      const t = room.game;
      if (!t.cards) throw httpError(400, 'I bot ci sono solo con le carte nell\'app.');
      if (t.seats.length >= MAX_SEATS) throw httpError(400, 'Il tavolo è pieno.');
      const name = BOT_NAMES.find((n) => !t.seats.some((s) => s.name === `${n} 🤖`)) || `Bot ${t.seats.length}`;
      const id = 'bot-' + Math.random().toString(36).slice(2, 9);
      E.addPlayer(t, id, `${name} 🤖`);
      t.seats.find((s) => s.id === id).bot = true;
    },
    removeBot(room, player, body, { requireHost }) {
      requireHost(room, player);
      const t = room.game;
      if (!t.seats.some((s) => s.bot && s.id === body.botId)) throw httpError(400, 'Bot non trovato.');
      E.removePlayer(t, body.botId);
      advance(room);
    },
    // azione di gioco: fold, check, call, bet/raise (amount = puntata totale), allin.
    // L'host o il dealer possono agire per il giocatore di turno (es. telefono scarico).
    // Con le carte nell'app può farlo solo l'host, e solo check o fold: nessuno punta le fiches di un altro.
    act(room, player, body) {
      const t = room.game;
      let actor = player.id;
      if (body.as && body.as !== player.id) {
        requireManager(room, player);
        if (t.cards && (room.hostId !== player.id || !['check', 'fold'].includes(body.type))) {
          throw httpError(403, 'Per gli altri solo l\'host può agire, e solo con check o fold.');
        }
        actor = body.as;
      }
      E.act(t, actor, { type: body.type, amount: body.amount });
      advance(room);
    },
    award(room, player, body) {
      requireManager(room, player);
      E.award(room.game, Number(body.pot), Array.isArray(body.winners) ? body.winners : []);
    },
    sitout(room, player, body, { isHost }) {
      const target = body.targetId || player.id;
      if (target !== player.id && !isHost(room, player)) throw httpError(403, 'Solo l\'host può farlo.');
      E.setSittingOut(room.game, target, !!body.value);
    },
    stack(room, player, body, { requireHost }) {
      requireHost(room, player);
      E.setStack(room.game, body.targetId, body.value);
    },
    rebuy(room, player, body, { isHost }) {
      const target = body.targetId || player.id;
      if (target !== player.id && !isHost(room, player)) throw httpError(403, 'Solo l\'host può farlo.');
      E.rebuy(room.game, target);
    },
    // spostarsi prima o dopo nell'ordine di gioco: ognuno per sé, l'host anche per gli altri
    seat(room, player, body, { isHost }) {
      const target = body.targetId || player.id;
      if (target !== player.id && !isHost(room, player)) throw httpError(403, 'Solo l\'host può spostare gli altri.');
      E.moveSeat(room.game, target, Number(body.dir));
    },
    dealer(room, player, body, { requireHost }) {
      requireHost(room, player);
      E.setDealer(room.game, body.targetId);
    },
  },
});

module.exports = { handleApi: manager.handleApi, rooms: manager.rooms };
