'use strict';
// Minigioco "Briscola": tavolo da 2 o da 4 (a coppie), carte nascoste per ogni giocatore.
const B = require('./engine');
const { chooseCard } = require('./bot');
const { createRoomManager } = require('../../lib/rooms');
const { httpError } = require('../../lib/http');

// Quanto resta visibile la presa sul tavolo prima di essere raccolta.
const trickDelay = () => Number(process.env.BRISCOLA_TRICK_MS) || 1600;
const botDelay = () => Number(process.env.BOT_MS) || 900;
const BOT_NAMES = ['Gennaro', 'Assunta', 'Totò', 'Concetta'];

// Fa avanzare il tavolo: raccoglie la presa o fa giocare il bot di turno.
function advance(room) {
  const g = room.game;
  const turn = g.phase === 'playing' && g.players[g.turnIdx];
  if (g.phase !== 'trick' && !(turn && turn.bot)) return;
  if (g.timer) return;
  g.timer = setTimeout(() => {
    g.timer = null;
    // la stanza potrebbe non esserci più
    if (manager.rooms.get(room.code) !== room) return;
    try {
      if (g.phase === 'trick') B.collect(g);
      else {
        const p = g.phase === 'playing' && g.players[g.turnIdx];
        if (!p || !p.bot) return;
        B.play(g, p.id, chooseCard(g, p.id).id);
      }
    } catch (err) { console.error(err); return; }
    manager.broadcast(room);
    advance(room);
  }, g.phase === 'trick' ? trickDelay() : botDelay());
  g.timer.unref?.();
}

const manager = createRoomManager({
  maxPlayers: 4,
  listInfo(room) { return { max: room.game.mode, label: room.game.mode === 4 ? 'A coppie (4)' : 'Sfida (2)' }; },
  createGame(host, room, body) {
    const g = B.createGame(Number(body && body.mode) === 4 ? 4 : 2);
    B.addPlayer(g, host.id, host.name);
    return g;
  },
  canJoin(room) {
    const g = room.game;
    return g.players.length >= g.mode ? `Il tavolo è pieno (${g.mode} giocatori).` : null;
  },
  onJoin(room, player) { B.addPlayer(room.game, player.id, player.name); },
  onLeave(room, player) { B.removePlayer(room.game, player.id); },
  view(room, viewerId) { return { game: B.viewFor(room.game, viewerId) }; },
  actions: {
    mode(room, player, body, { requireHost }) {
      requireHost(room, player);
      B.setMode(room.game, Number(body.mode));
    },
    seat(room, player, body, { isHost }) {
      const target = body.targetId || player.id;
      if (target !== player.id && !isHost(room, player)) throw httpError(403, 'Solo l\'host può spostare gli altri.');
      B.moveSeat(room.game, target, Number(body.dir));
    },
    start(room, player, body, { requireHost }) {
      requireHost(room, player);
      B.start(room.game);
      advance(room);
    },
    addBot(room, player, body, { requireHost }) {
      requireHost(room, player);
      const g = room.game;
      if (g.phase === 'playing' || g.phase === 'trick') throw httpError(400, 'Aspetta la fine della partita.');
      const name = BOT_NAMES.find((n) => !g.players.some((p) => p.name === `${n} 🤖`));
      B.addPlayer(g, 'bot-' + Math.random().toString(36).slice(2, 9), `${name} 🤖`, true);
    },
    removeBot(room, player, body, { requireHost }) {
      requireHost(room, player);
      const g = room.game;
      if (g.phase === 'playing' || g.phase === 'trick') throw httpError(400, 'Aspetta la fine della partita.');
      if (!g.players.some((p) => p.bot && p.id === body.botId)) throw httpError(400, 'Bot non trovato.');
      B.removePlayer(g, body.botId);
    },
    play(room, player, body) {
      const g = room.game;
      B.play(g, player.id, String(body.cardId || ''));
      advance(room);
    },
  },
});

module.exports = { handleApi: manager.handleApi, rooms: manager.rooms };
