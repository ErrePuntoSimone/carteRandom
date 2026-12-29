'use strict';
// Partite in tempo reale (Rissa, Spintoni): ciclo di simulazione e WebSocket.
// La partita parte sempre sul server. Se il telefono dell'host riesce a collegarsi direttamente a tutti
// gli altri (WebRTC, vedi public/p2p.js) chiede di farla girare lui; il server allora inoltra solo i messaggi
// di servizio, riceve un salvataggio al secondo e riprende la partita se l'host sparisce o la restituisce.
//
// Messaggi in più rispetto al gioco sul server:
//   server → client: hello {ep, host, peers}, auth {ep, direct}, peer {id}, peers {peers}, rtc {from, d},
//                    take {ep, state}, fin {id, m}, giveback
//   client → server: rtc {to, d}, claim {peers}, save {ep, state}, back {ep, state}
// `ep` cresce a ogni passaggio di mano: i messaggi con un numero vecchio si ignorano.
const { acceptWebSocket } = require('./ws');

const SILENCE = 2500;   // ms senza salvataggi: l'host non c'è più
const EXTRA_TIME = 30;  // secondi oltre la durata prevista dopo cui la partita si chiude comunque

/**
 * @param {object} o
 * @param {Function} o.Sim          simulazione con step, snapshot, results, remove, roster, dump e Sim.restore
 * @param {number} o.tick           durata di un passo in secondi
 * @param {number} [o.sendEvery]    ogni quanti passi si manda lo stato
 * @param {() => Map} o.rooms       stanze del gioco
 * @param {(room, results) => void} o.onEnd  partita finita
 */
function createRealtime({ Sim, tick, sendEvery = 1, rooms, onEnd }) {
  const sendTo = (g, id, m) => {
    const set = g.sockets.get(id);
    if (!set || !set.size) return;
    const text = JSON.stringify(m);
    for (const ws of set) ws.send(text);
  };
  const humans = (g) => [...g.sim.roster.values()].filter((p) => !p.bot && !p.left).map((p) => p.id);
  const alive = (room, g, sim) => rooms().get(room.code) === room && g.sim === sim;

  function stop(g) {
    clearInterval(g.loop);
    g.loop = null; g.sim = null; g.net = null;
  }

  function finish(room) {
    const g = room.game;
    let results = [];
    try { results = g.sim.results(); } catch (err) { console.error(err); }
    for (const id of g.sockets.keys()) sendTo(g, id, { t: 'end', results });
    stop(g);
    onEnd(room, results);
  }

  // il server simula
  function run(room) {
    const g = room.game, sim = g.sim, net = g.net;
    clearInterval(g.loop);
    let ev = []; // eventi dei passi non ancora inviati
    g.loop = setInterval(() => {
      if (!alive(room, g, sim)) { clearInterval(g.loop); return; }
      try {
        sim.step();
        ev.push(...sim.events);
        if (sim.tick % sendEvery === 0 || sim.over) {
          for (const id of g.sockets.keys()) sendTo(g, id, { ...sim.snapshot(id), ev, ep: net.ep });
          ev = [];
        }
      } catch (err) { console.error(err); sim.over = true; }
      if (sim.over || Date.now() > net.deadline) finish(room);
    }, tick * 1000);
    g.loop.unref?.();
  }

  function start(room, sim) {
    const g = room.game;
    g.sim = sim;
    g.net = {
      ep: 1, claimed: false, host: null, saved: null, seen: 0,
      deadline: Date.now() + (sim.cd + sim.duration + EXTRA_TIME) * 1000,
    };
    run(room);
  }

  // l'host prende la partita: solo se è collegato direttamente a tutte le persone in gioco
  function claim(room, player, ws, m) {
    const g = room.game, net = g.net;
    if (!net || net.claimed || net.host || g.sim.over || room.hostId !== player.id) return;
    const need = humans(g).filter((id) => id !== player.id);
    const have = new Set(Array.isArray(m.peers) ? m.peers : []);
    if (!humans(g).includes(player.id) || !need.every((id) => have.has(id) && g.sockets.has(id))) return;
    clearInterval(g.loop);
    Object.assign(net, { claimed: true, host: { id: player.id, ws }, ep: net.ep + 1, seen: Date.now() });
    net.first = g.sim.dump();
    net.saved = net.first;
    ws.send(JSON.stringify({ t: 'take', ep: net.ep, state: net.first }));
    for (const id of need) sendTo(g, id, { t: 'auth', ep: net.ep, direct: true });
    const sim = g.sim;
    g.loop = setInterval(() => {
      if (!alive(room, g, sim)) { clearInterval(g.loop); return; }
      if (Date.now() > net.deadline) finish(room);
      else if (Date.now() - net.seen > SILENCE) resume(room);
    }, 250);
    g.loop.unref?.();
  }

  // Stato restituito dal telefono: si accettano solo i giocatori della partita, con i campi del tipo giusto;
  // nomi, personaggi e regole restano quelli del server.
  function restore(room, state) {
    const g = room.game;
    const sim = Sim.restore(state);
    const { duration, target, stocks } = g.sim;
    Object.assign(sim, JSON.parse(JSON.stringify({ duration, target, stocks })));
    for (const k of ['time', 'tick', 'cd']) if (typeof sim[k] !== 'number') throw new Error('Stato non valido.');
    for (const [id, p] of sim.roster) {
      const ref = g.sim.roster.get(id);
      if (!ref) throw new Error('Giocatore sconosciuto.');
      for (const k in ref) if (typeof ref[k] === 'number' && typeof p[k] !== 'number') throw new Error('Stato non valido.');
      Object.assign(p, { name: ref.name, char: ref.char, bot: ref.bot });
      if (!p.bot && !room.players.has(id)) sim.remove(id);
    }
    if (sim.bullets) sim.bullets = sim.bullets.filter((b) => Math.hypot(b.vx, b.vy) < 5000);
    return sim;
  }

  // il server riprende la partita dall'ultimo stato valido
  function resume(room) {
    const g = room.game, net = g.net;
    if (!net || !net.host) return;
    net.host = null;
    net.ep += 1;
    let sim = null;
    for (const state of [net.saved, net.first]) {
      try { sim = restore(room, state); break; } catch (err) { console.error('Stato dell\'host rifiutato:', err.message); }
    }
    g.sim = sim || g.sim;
    for (const id of g.sockets.keys()) sendTo(g, id, { t: 'auth', ep: net.ep, direct: false });
    if (g.sim.over) finish(room);
    else run(room);
  }

  // un giocatore lascia la stanza (già tolto da room.players)
  function leave(room, id) {
    const g = room.game;
    if (g.net && g.net.host && g.net.host.id === id) resume(room);
    const set = g.sockets.get(id);
    g.sockets.delete(id);
    if (set) for (const ws of set) ws.close();
    if (!g.sim) return;
    g.sim.remove(id);
    for (const other of g.sockets.keys()) sendTo(g, other, { t: 'peers', peers: humans(g).filter((x) => x !== other) });
  }

  // secondi che mancano al via, anche quando il conto alla rovescia lo tiene l'host
  function countdown(g) {
    if (!g.sim || !g.net) return 0;
    if (!g.net.host) return g.sim.cd;
    return Math.max(0, (Number(g.net.saved.cd) || 0) - (Date.now() - g.net.seen) / 1000);
  }

  function onMessage(room, player, ws, text) {
    const g = room.game, net = g.net;
    if (!net) return;
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (!m) return;
    const isHost = net.host && net.host.ws === ws;
    if (m.t === 'in') {
      if (text.length > 512) return;
      if (!net.host) g.sim.pushInput(player.id, m);
      else if (!isHost) net.host.ws.send(JSON.stringify({ t: 'fin', id: player.id, m })); // arrivato durante il passaggio
    } else if (m.t === 'rtc') {
      // solo tra l'host della stanza e gli altri
      if (text.length < 16384 && room.players.has(m.to) && (player.id === room.hostId || m.to === room.hostId)) {
        sendTo(g, m.to, { t: 'rtc', from: player.id, d: m.d });
      }
    } else if (m.t === 'claim') claim(room, player, ws, m);
    else if ((m.t === 'save' || m.t === 'back') && isHost && m.ep === net.ep && m.state && typeof m.state === 'object') {
      net.saved = m.state;
      net.seen = Date.now();
      if (m.t === 'back') resume(room);
    }
  }

  // WebSocket della partita: /api/<gioco>/rooms/CODICE/ws?playerId=…&token=…
  function handleUpgrade(req, socket, head, url, parts) {
    const reject = (code, msg) => { socket.end(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`); };
    if (parts[0] !== 'rooms' || parts[2] !== 'ws') return reject(404, 'Not Found');
    const room = rooms().get(String(parts[1] || '').toUpperCase());
    if (!room) return reject(404, 'Not Found');
    const player = room.players.get(url.searchParams.get('playerId'));
    if (!player || player.token !== url.searchParams.get('token')) return reject(403, 'Forbidden');
    const ws = acceptWebSocket(req, socket, head);
    if (!ws) return;
    const g = room.game;
    if (!g.sockets.has(player.id)) g.sockets.set(player.id, new Set());
    g.sockets.get(player.id).add(ws);
    room.lastActivity = Date.now();
    // chi si (ri)collega o cade durante una partita diretta: si torna sul server
    const giveBack = () => { if (g.net && g.net.host) g.net.host.ws.send(JSON.stringify({ t: 'giveback' })); };

    ws.on('message', (text) => onMessage(room, player, ws, text));
    ws.on('close', () => {
      const set = g.sockets.get(player.id);
      if (set) { set.delete(ws); if (!set.size) g.sockets.delete(player.id); }
      if (g.net && g.net.host && g.net.host.ws === ws) resume(room);
      else giveBack();
    });
    const isRoomHost = room.hostId === player.id;
    ws.send(JSON.stringify({
      t: 'hello', phase: g.phase, matchNo: g.matchNo, ep: g.net ? g.net.ep : 0,
      host: isRoomHost, peers: g.sim ? humans(g).filter((id) => id !== player.id) : [],
    }));
    if (!g.net) return;
    if (g.net.host) giveBack();
    else if (!isRoomHost) sendTo(g, room.hostId, { t: 'peer', id: player.id });
    else for (const id of g.sockets.keys()) if (id !== player.id) ws.send(JSON.stringify({ t: 'peer', id }));
  }

  return { start, stop, leave, countdown, handleUpgrade };
}

module.exports = { createRealtime };
