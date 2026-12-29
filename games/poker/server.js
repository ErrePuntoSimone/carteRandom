'use strict';
// Minigioco "Poker": stanze multiplayer che gestiscono turni, dealer, bui, puntate e fiches.
// Le carte sono quelle vere sul tavolo oppure, se il tavolo è creato con `cards: true`, le dà l'app.
const E = require('./engine');
const { createRoomManager } = require('../../lib/rooms');
const { httpError } = require('../../lib/http');

// Chi può gestire il tavolo (avviare mani, assegnare piatti, agire per altri):
// l'host della stanza e il dealer della mano.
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
  onJoin(room, player) { E.addPlayer(room.game, player.id, player.name); },
  onLeave(room, player) { E.removePlayer(room.game, player.id); },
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
      E.startHand(room.game);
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
