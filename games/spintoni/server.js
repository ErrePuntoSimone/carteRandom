'use strict';
// Minigioco "Spintoni": picchiaduro su piattaforme in tempo reale, da 2 a 4 lottatori.
// Sala d'attesa con le stanze comuni (lib/rooms.js), partita in tempo reale (lib/realtime.js).
const S = require('../../public/spintoni/shared');
const { Sim } = require('./sim');
const { createRoomManager } = require('../../lib/rooms');
const { httpError } = require('../../lib/http');
const { createRealtime } = require('../../lib/realtime');

const MAX_FIGHTERS = 4;
const BOT_NAMES = ['Gomitata', 'Ceffone', 'Sberla', 'Pugnetto'];
const durationSec = () => Number(process.env.SPINTONI_DURATION) || 240;
const countdownSec = () => (process.env.SPINTONI_COUNTDOWN === undefined ? 5 : Number(process.env.SPINTONI_COUNTDOWN) || 0);
const charOk = (c) => Object.prototype.hasOwnProperty.call(S.CHARS, c);
const fighters = (g, room) => room.players.size + g.bots.length;

const realtime = createRealtime({
  Sim, tick: S.TICK, sendEvery: S.SEND_EVERY, rooms: () => manager.rooms,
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
    return { phase: 'lobby', picks: { [host.id]: 'gilda' }, colors: {}, bots: [], sim: null, loop: null, net: null, results: null, matchNo: 0, sockets: new Map(), stocks: 3 };
  },
  canJoin(room) {
    const g = room.game;
    if (g.phase === 'playing') return 'La partita è in corso: entra alla prossima.';
    return fighters(g, room) >= MAX_FIGHTERS ? 'L\'arena è piena (4 lottatori).' : null;
  },
  onJoin(room, player) {
    const chars = Object.keys(S.CHARS);
    room.game.picks[player.id] = chars[(room.players.size - 1) % chars.length];
  },
  onLeave(room, player) {
    const g = room.game;
    delete g.picks[player.id];
    delete g.colors[player.id];
    realtime.leave(room, player.id);
    if (room.players.size === 0) realtime.stop(g);
  },
  view(room) {
    const g = room.game;
    return {
      game: {
        phase: g.phase, matchNo: g.matchNo, picks: g.picks, colors: g.colors, stocks: g.stocks,
        bots: g.bots.map((b) => ({ id: b.id, name: b.name, char: b.char, color: b.color })),
        order: g.order || null, results: g.results, max: MAX_FIGHTERS,
        cd: g.phase === 'playing' ? realtime.countdown(g) : 0,
      },
    };
  },
  actions: {
    pick(room, player, body) {
      const g = room.game;
      if (g.phase === 'playing') throw httpError(400, 'Cambia lottatore a fine partita.');
      if (!charOk(body.char)) throw httpError(400, 'Lottatore sconosciuto.');
      g.picks[player.id] = body.char;
    },
    // colore dei dettagli del personaggio; null o '' = colori originali
    color(room, player, body) {
      const g = room.game;
      if (g.phase === 'playing') throw httpError(400, 'Cambia colore a fine partita.');
      if (body.color === null || body.color === '' || body.color === undefined) { delete g.colors[player.id]; return; }
      if (!S.colorHex(body.color)) throw httpError(400, 'Colore sconosciuto.');
      g.colors[player.id] = body.color;
    },
    stocks(room, player, body, { requireHost }) {
      requireHost(room, player);
      const n = Math.floor(Number(body.stocks));
      if (!(n >= 1 && n <= 5)) throw httpError(400, 'Da 1 a 5 vite.');
      room.game.stocks = n;
    },
    addBot(room, player, body, { requireHost }) {
      requireHost(room, player);
      const g = room.game;
      if (g.phase === 'playing') throw httpError(400, 'Aspetta la fine della partita.');
      if (fighters(g, room) >= MAX_FIGHTERS) throw httpError(400, 'L\'arena è piena.');
      const used = new Set(g.bots.map((b) => b.base));
      const base = BOT_NAMES.find((n) => !used.has(n)) || `Bot ${g.bots.length + 1}`;
      const chars = Object.keys(S.CHARS);
      const char = charOk(body.char) ? body.char : chars[Math.floor(Math.random() * chars.length)];
      // i bot prendono un colore a caso, diverso da quelli già usati se possibile
      const taken = new Set([...Object.values(g.colors), ...g.bots.map((b) => b.color)]);
      const free = S.COLORS.filter((c) => !taken.has(c.id));
      const color = (free.length ? free : S.COLORS)[Math.floor(Math.random() * (free.length || S.COLORS.length))].id;
      g.bots.push({ id: 'bot-' + Math.random().toString(36).slice(2, 9), base, name: `${base} 🤖`, char, color });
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
        ...[...room.players.values()].map((p) => ({ id: p.id, name: p.name, char: g.picks[p.id] || 'gilda' })),
        ...g.bots.map((b) => ({ id: b.id, name: b.name, char: b.char, bot: true })),
      ];
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      g.order = list.map((f) => ({ id: f.id, name: f.name, char: f.char, color: f.bot ? (g.bots.find((b) => b.id === f.id) || {}).color : g.colors[f.id] || null }));
      realtime.start(room, new Sim({ players: list, stocks: g.stocks, duration: durationSec(), countdown: countdownSec() }));
      g.phase = 'playing';
      g.results = null;
      g.matchNo += 1;
    },
  },
});

module.exports = { handleApi: manager.handleApi, handleUpgrade: realtime.handleUpgrade, rooms: manager.rooms };
