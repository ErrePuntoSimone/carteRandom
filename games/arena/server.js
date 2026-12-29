'use strict';
// Minigioco "Rissa": arena d'azione in tempo reale, tutti contro tutti.
// Sala d'attesa con le stanze comuni (lib/rooms.js), partita in tempo reale (lib/realtime.js).
const A = require('../../public/arena/shared');
const { Sim } = require('./sim');
const { createRoomManager } = require('../../lib/rooms');
const { httpError } = require('../../lib/http');
const { createRealtime } = require('../../lib/realtime');

const MAX_FIGHTERS = 6;
const BOT_NAMES = ['Bullone', 'Ruggine', 'Scintilla', 'Trottola', 'Fischio', 'Pepe'];
const durationSec = () => Number(process.env.ARENA_DURATION) || 120;
const countdownSec = () => (process.env.ARENA_COUNTDOWN === undefined ? 5 : Number(process.env.ARENA_COUNTDOWN) || 0);
const charOk = (c) => Object.prototype.hasOwnProperty.call(A.CHARS, c);
const fighters = (g, room) => room.players.size + g.bots.length;

const realtime = createRealtime({
  Sim, tick: A.TICK, rooms: () => manager.rooms,
  onEnd(room, results) {
    room.game.results = results;
    room.game.phase = 'results';
    manager.broadcast(room);
  },
});

const manager = createRoomManager({
  maxPlayers: MAX_FIGHTERS,
  listInfo() { return { max: MAX_FIGHTERS, label: 'In attesa' }; },
  createGame(host) {
    return { phase: 'lobby', picks: { [host.id]: 'folgore' }, bots: [], sim: null, loop: null, net: null, results: null, matchNo: 0, sockets: new Map() };
  },
  canJoin(room) {
    const g = room.game;
    if (g.phase === 'playing') return 'La partita è in corso: entra alla prossima.';
    return fighters(g, room) >= MAX_FIGHTERS ? 'L\'arena è piena.' : null;
  },
  onJoin(room, player) {
    const chars = Object.keys(A.CHARS);
    room.game.picks[player.id] = chars[room.players.size % chars.length];
  },
  onLeave(room, player) {
    const g = room.game;
    delete g.picks[player.id];
    realtime.leave(room, player.id);
    if (room.players.size === 0) realtime.stop(g);
  },
  view(room) {
    const g = room.game;
    return {
      game: {
        phase: g.phase,
        matchNo: g.matchNo,
        picks: g.picks,
        bots: g.bots.map((b) => ({ id: b.id, name: b.name, char: b.char })),
        results: g.results,
        max: MAX_FIGHTERS,
        cd: g.phase === 'playing' ? realtime.countdown(g) : 0,
      },
    };
  },
  actions: {
    pick(room, player, body) {
      const g = room.game;
      if (g.phase === 'playing') throw httpError(400, 'Cambia personaggio a fine partita.');
      if (!charOk(body.char)) throw httpError(400, 'Personaggio sconosciuto.');
      g.picks[player.id] = body.char;
    },
    addBot(room, player, body, { requireHost }) {
      requireHost(room, player);
      const g = room.game;
      if (g.phase === 'playing') throw httpError(400, 'Aspetta la fine della partita.');
      if (fighters(g, room) >= MAX_FIGHTERS) throw httpError(400, 'L\'arena è piena.');
      const used = new Set(g.bots.map((b) => b.base));
      const base = BOT_NAMES.find((n) => !used.has(n)) || `Bot ${g.bots.length + 1}`;
      const chars = Object.keys(A.CHARS);
      const char = charOk(body.char) ? body.char : chars[Math.floor(Math.random() * chars.length)];
      g.bots.push({ id: 'bot-' + Math.random().toString(36).slice(2, 9), base, name: `${base} 🤖`, char });
    },
    removeBot(room, player, body, { requireHost }) {
      requireHost(room, player);
      const g = room.game;
      if (g.phase === 'playing') throw httpError(400, 'Aspetta la fine della partita.');
      g.bots = g.bots.filter((b) => b.id !== body.botId);
    },
    start(room, player, body, { requireHost }) {
      requireHost(room, player);
      const g = room.game;
      if (g.phase === 'playing') throw httpError(400, 'La partita è già in corso.');
      if (fighters(g, room) < 2) throw httpError(400, 'Servono almeno 2 lottatori: invita qualcuno o aggiungi un bot.');
      const list = [
        ...[...room.players.values()].map((p) => ({ id: p.id, name: p.name, char: g.picks[p.id] || 'folgore' })),
        ...g.bots.map((b) => ({ id: b.id, name: b.name, char: b.char, bot: true })),
      ];
      // posizioni di partenza mescolate
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      realtime.start(room, new Sim({ players: list, duration: durationSec(), countdown: countdownSec() }));
      g.phase = 'playing';
      g.results = null;
      g.matchNo += 1;
    },
  },
});

module.exports = { handleApi: manager.handleApi, handleUpgrade: realtime.handleUpgrade, rooms: manager.rooms };
