'use strict';
// Partite dirette da telefono a telefono (Rissa e Spintoni), con WebRTC.
// Quando il telefono dell'host è collegato direttamente a tutti gli altri fa girare lui la simulazione;
// se qualcosa va storto la restituisce al server. Protocollo descritto in lib/realtime.js.
window.P2P = (() => {
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }]; // serve solo a trovare il proprio indirizzo pubblico
  const PEER_SILENCE = 1500; // ms senza comandi da un telefono: il collegamento diretto non va più

  /**
   * @param {object} o
   * @param {string} o.me         id di chi gioca
   * @param {Function} o.Sim      simulazione del gioco
   * @param {number} o.tick       durata di un passo in secondi
   * @param {number} o.sendEvery  ogni quanti passi si manda lo stato
   * @param {() => WebSocket} o.socket       collegamento con il server
   * @param {(m) => void} o.onSnapshot       stato ricevuto
   * @param {(ev[]) => void} o.onEvents      eventi arrivati separati dallo stato
   * @param {(rewind: boolean) => void} o.onSwitch  la partita è passata di mano (rewind: il tempo è tornato indietro)
   */
  function create(o) {
    let ep = 0, lastK = -1, closed = false;
    const badge = document.getElementById('net-badge');

    const wsSend = (m) => {
      const ws = o.socket();
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
    };
    function showMode(direct) {
      if (!badge) return;
      badge.textContent = direct ? '⚡ Diretto' : '☁️ Server';
      badge.classList.toggle('direct', direct);
    }

    // ---------- collegamenti ----------
    const peers = new Map(); // id -> { pc, rel, fast, queue, lastIn }
    const ready = (p) => !!(p && p.rel && p.fast && p.rel.readyState === 'open' && p.fast.readyState === 'open');

    function drop(id) {
      const p = peers.get(id);
      if (!p) return;
      peers.delete(id);
      try { p.pc.close(); } catch { /* già chiuso */ }
    }
    function connection(id) {
      drop(id);
      const p = { pc: new RTCPeerConnection({ iceServers: ICE }), rel: null, fast: null, queue: Promise.resolve(), lastIn: 0 };
      peers.set(id, p);
      p.pc.onicecandidate = (e) => { if (e.candidate) wsSend({ t: 'rtc', to: id, d: { c: e.candidate.toJSON() } }); };
      p.pc.onconnectionstatechange = () => { if (p.pc.connectionState === 'failed') lostPeer(id, p); };
      return p;
    }
    // rel: comandi ed eventi, arrivano tutti e in ordine; fast: stato, se un pacchetto si perde conta il prossimo
    function channel(id, p, ch) {
      p[ch.label === 'fast' ? 'fast' : 'rel'] = ch;
      ch.onopen = () => { if (ready(p)) tryClaim(); };
      ch.onclose = () => lostPeer(id, p);
      ch.onmessage = (e) => {
        if (closed || peers.get(id) !== p) return;
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (sim) { if (m.t === 'in') { p.lastIn = performance.now(); sim.pushInput(id, m); } } else fromHost(m, id);
      };
    }
    function lostPeer(id, p) {
      if (closed || peers.get(id) !== p) return;
      if (sim) giveBack();
      else drop(id);
    }
    // i messaggi di uno stesso telefono si applicano in ordine: descrizione prima, candidati poi
    function signal(p, fn) { p.queue = p.queue.then(fn).catch((err) => console.warn('Collegamento diretto:', err)); }

    async function invite(id) {
      if (typeof RTCPeerConnection === 'undefined' || sim || claimed) return;
      const p = connection(id);
      channel(id, p, p.pc.createDataChannel('rel'));
      channel(id, p, p.pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }));
      signal(p, async () => {
        await p.pc.setLocalDescription(await p.pc.createOffer());
        wsSend({ t: 'rtc', to: id, d: { sdp: p.pc.localDescription } });
      });
    }
    function onRtc(id, d) {
      if (typeof RTCPeerConnection === 'undefined' || !d) return;
      let p = peers.get(id);
      if (d.sdp && d.sdp.type === 'offer') {
        p = connection(id);
        p.pc.ondatachannel = (e) => channel(id, p, e.channel);
        signal(p, async () => {
          await p.pc.setRemoteDescription(d.sdp);
          await p.pc.setLocalDescription(await p.pc.createAnswer());
          wsSend({ t: 'rtc', to: id, d: { sdp: p.pc.localDescription } });
        });
      } else if (p && d.sdp) signal(p, () => p.pc.setRemoteDescription(d.sdp));
      else if (p && d.c) signal(p, () => p.pc.addIceCandidate(d.c));
    }

    // ---------- chi ospita: simulazione ----------
    let host = false, others = [], claimed = false;
    let sim = null, loop = 0;

    function tryClaim() {
      if (!host || claimed || sim || closed || document.hidden) return;
      if (!others.every((id) => ready(peers.get(id)))) return;
      claimed = true;
      wsSend({ t: 'claim', peers: others });
    }
    function take(m) {
      if (closed || m.ep < ep) return;
      switchTo(m.ep, m.state.tick);
      sim = o.Sim.restore(m.state);
      showMode(true);
      let ev = [], next = performance.now(), prev = next;
      for (const p of peers.values()) p.lastIn = next;
      loop = setInterval(() => {
        const now = performance.now();
        // questo telefono si è fermato un momento: il silenzio degli altri non conta
        if (now - prev > 400) for (const p of peers.values()) p.lastIn = now;
        prev = now;
        if (others.some((id) => !peers.has(id) || now - peers.get(id).lastIn > PEER_SILENCE)) return giveBack();
        if (now - next > 250) next = now; // troppo indietro: non si recupera di corsa
        while (now >= next && sim) {
          next += o.tick * 1000;
          sim.step();
          ev.push(...sim.events);
          if (sim.tick % o.sendEvery === 0 || sim.over) { share(ev); ev = []; }
          if (sim.over) return giveBack(); // il server chiude la partita e manda i risultati
          if (sim.tick % Math.round(1 / o.tick) === 0) wsSend({ t: 'save', ep, state: sim.dump() });
        }
      }, 5);
    }
    function share(ev) {
      const events = ev.length ? JSON.stringify({ t: 'ev', ep, ev }) : null;
      for (const id of others) {
        const p = peers.get(id);
        if (!ready(p)) continue;
        try {
          if (events) p.rel.send(events);
          if (p.fast.bufferedAmount < 65536) p.fast.send(JSON.stringify({ ...sim.snapshot(id), ev: [], ep }));
        } catch { /* canale in chiusura: ci pensa onclose */ }
      }
      deliver(JSON.parse(JSON.stringify({ ...sim.snapshot(o.me), ev })));
    }
    function halt() { clearInterval(loop); sim = null; }
    function giveBack() {
      if (!sim) return;
      const state = sim.dump();
      halt();
      wsSend({ t: 'back', ep, state });
      for (const id of [...peers.keys()]) drop(id);
    }

    // ---------- chi riceve ----------
    let direct = null; // id dell'host quando la partita arriva da lui

    function switchTo(newEp, k) {
      ep = newEp;
      const rewind = k !== undefined && k < lastK;
      if (rewind) lastK = k;
      o.onSwitch(rewind);
    }
    function deliver(m) {
      if (m.k <= lastK) return; // arrivato in ritardo
      lastK = m.k;
      o.onSnapshot(m);
    }
    function fromHost(m, id) {
      if (!(m.ep >= ep) || (m.t !== 's' && m.t !== 'ev')) return;
      if (m.ep > ep) { switchTo(m.ep, m.k); direct = id; showMode(true); }
      if (direct !== id) return;
      if (m.t === 'ev') o.onEvents(m.ev);
      else deliver(m);
    }
    function fromServer(m) {
      if (m.ep < ep) return;
      if (m.ep > ep || direct || sim) { halt(); direct = null; switchTo(m.ep, m.k); }
      showMode(false);
      deliver(m);
    }

    const onHide = () => { if (document.hidden) giveBack(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', giveBack);

    return {
      // messaggio dal server; restituisce true se era per questo modulo
      handle(m) {
        switch (m.t) {
          case 's': fromServer(m); return true;
          case 'hello':
            // collegamento nuovo: se la simulazione era qui, il server l'ha già ripresa
            halt(); direct = null;
            host = m.host; others = m.peers;
            showMode(false);
            tryClaim();
            return true;
          case 'peers':
            others = m.peers;
            for (const id of [...peers.keys()]) if (!others.includes(id)) drop(id);
            if (sim) { for (const p of [...sim.roster.values()]) if (!p.bot && p.id !== o.me && !others.includes(p.id)) sim.remove(p.id); }
            tryClaim();
            return true;
          case 'peer': invite(m.id); return true;
          case 'rtc': onRtc(m.from, m.d); return true;
          case 'take': take(m); return true;
          case 'fin': if (sim) sim.pushInput(m.id, m.m); return true;
          case 'giveback': giveBack(); return true;
          case 'auth':
            if (m.ep <= ep) return true;
            halt();
            if (m.direct) { const id = [...peers.keys()].find((x) => ready(peers.get(x))); direct = id || null; showMode(!!id); o.onSwitch(false); ep = m.ep; }
            // tornata al server: il primo stato dirà da dove riparte
            else { direct = null; showMode(false); }
            return true;
          default: return false;
        }
      },
      canSend() { const ws = o.socket(); return !!(sim || (direct && ready(peers.get(direct))) || (ws && ws.readyState === 1)); },
      sendInput(m) {
        if (sim) return sim.pushInput(o.me, m);
        const p = direct && peers.get(direct);
        if (ready(p)) { try { p.rel.send(JSON.stringify(m)); return; } catch { /* si passa dal server */ } }
        wsSend(m);
      },
      disconnected() { halt(); direct = null; showMode(false); },
      close() {
        giveBack();
        closed = true;
        document.removeEventListener('visibilitychange', onHide);
        window.removeEventListener('pagehide', giveBack);
        for (const id of [...peers.keys()]) drop(id);
      },
    };
  }
  return { create };
})();
