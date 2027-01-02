'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignora */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignora */ } },
  };
  const KEY = (code) => 'poker:' + code;
  const fmt = new Intl.NumberFormat('it-IT');
  const n = (x) => fmt.format(x || 0);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let session = null;     // { code, playerId, token }
  let S = null;           // ultimo stato ricevuto
  let es = null;
  let unloading = false;
  let managing = false;   // modalità "Gestisci" dell'host
  let actingFor = null;   // id del giocatore per cui l'host/dealer sta agendo
  let raiseOpen = false;
  let raiseKey = '';
  let lastTurnKey = '';
  const picks = {};       // vincitori selezionati per piatto: { 'mano-indice': Set }

  window.addEventListener('pagehide', () => { unloading = true; });
  window.addEventListener('pageshow', () => { unloading = false; });

  // ---------- API ----------
  async function api(path, body) {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Errore di rete');
    return data;
  }
  const roomApi = (action, extra) => api(`/api/poker/rooms/${session.code}/${action}`, { playerId: session.playerId, token: session.token, ...extra });
  async function run(action, extra) {
    $('room-error').textContent = '';
    try { return await roomApi(action, extra); }
    catch (err) { toast(err.message); $('room-error').textContent = err.message; return null; }
  }

  // ---------- navigazione ----------
  function codeFromUrl() {
    const m = location.pathname.match(/^\/poker\/r\/([A-Za-z0-9]{5})\/?$/);
    return m ? m[1].toUpperCase() : null;
  }
  function showHome(prefill, error) {
    closeStream();
    session = null; S = null;
    $('screen-room').hidden = true;
    $('screen-home').hidden = false;
    $('action-bar').hidden = true;
    $('wait-bar').hidden = true;
    if (prefill) $('input-code').value = prefill;
    // con un invito si mostra in grande "Entra"; creare un nuovo tavolo diventa l'alternativa
    $('invite').hidden = !prefill;
    $('home-main').hidden = !!prefill;
    if (prefill) $('invite-code').textContent = prefill;
    $('home-error').textContent = error || '';
    $('who-name').textContent = Player.getName();
    $('link-change').href = Player.loginUrl(true);
  }
  function enterRoom(s) {
    session = s;
    store.set(KEY(s.code), s);
    if (codeFromUrl() !== s.code) history.pushState(null, '', '/poker/r/' + s.code);
    $('screen-home').hidden = true;
    $('screen-room').hidden = false;
    $('room-code').textContent = s.code;
    openStream();
  }
  function goHome(msg) {
    if (session) store.del(KEY(session.code));
    history.pushState(null, '', '/poker/');
    showHome('', msg);
  }

  // ---------- tempo reale ----------
  function openStream() {
    closeStream();
    const q = new URLSearchParams({ playerId: session.playerId, token: session.token });
    es = new EventSource(`/api/poker/rooms/${session.code}/events?${q}`);
    es.addEventListener('state', (e) => { $('conn-banner').hidden = true; render(JSON.parse(e.data)); });
    es.addEventListener('kicked', (e) => goHome(JSON.parse(e.data).reason));
    es.onerror = () => {
      if (unloading) return;
      $('conn-banner').hidden = false;
      if (es && es.readyState === EventSource.CLOSED) checkSession();
    };
  }
  function closeStream() { RoomMenu.close(); clearTimeout(revealTimer); if (es) { es.close(); es = null; } }
  async function checkSession() {
    const s = session;
    if (!s) return;
    try {
      await api(`/api/poker/rooms/${s.code}/join`, s);
      if (session === s) setTimeout(() => session === s && openStream(), 1500);
    } catch (err) {
      if (session !== s) return;
      if (/non trovata|non riconosciuto|nome/i.test(err.message)) { closeStream(); goHome('Il tavolo non esiste più.'); }
      else setTimeout(() => session === s && checkSession(), 3000);
    }
  }

  // ---------- render ----------
  const nameOf = (id) => (S.table.seats.find((s) => s.id === id) || S.members.find((m) => m.id === id) || {}).name || '?';
  const isHost = () => S.hostId === S.you;
  const isManager = () => isHost() || S.table.dealerId === S.you;
  const inHand = () => S.table.phase === 'betting' || S.table.phase === 'showdown';

  // ---------- carte nell'app ----------
  const SUITS = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const SUIT_NAMES = { s: 'picche', h: 'cuori', d: 'quadri', c: 'fiori' };
  const rankOf = (c) => (c[0] === 'T' ? '10' : c[0]);
  // \uFE0E: semi come testo, non come emoji
  const cardHtml = (c, cls = '') => `<span class="pcard ${'hd'.includes(c[1]) ? 'red' : ''} ${cls}" role="img" aria-label="${rankOf(c)} di ${SUIT_NAMES[c[1]]}"><b>${rankOf(c)}</b><i>${SUITS[c[1]]}\uFE0E</i></span>`;

  // Quando tutti sono all-in il server manda subito il risultato: qui le carte comuni si girano
  // una fase alla volta e solo alla fine si mostra chi ha vinto.
  let shownNo = 0, shownBoard = 0, revealTimer = 0;
  function staged(state) {
    clearTimeout(revealTimer);
    const t = state.table, h = t.hand;
    if (!t.cards || !h) return state;
    const total = h.board.length;
    // prima mano vista (es. pagina ricaricata): niente attesa
    if (h.no !== shownNo) shownBoard = shownNo ? 0 : total;
    shownNo = h.no;
    if (t.phase !== 'over' || !h.runout || shownBoard >= total) { shownBoard = total; return state; }
    const board = h.board.slice(0, shownBoard);
    revealTimer = setTimeout(() => {
      shownBoard = shownBoard < 3 ? 3 : shownBoard + 1;
      if (shownBoard < total) return render(state);
      // l'ultima carta resta un attimo da sola prima del risultato
      render(state, true);
      revealTimer = setTimeout(() => render(state), 1200);
    }, 1200);
    return hideResult(state, board);
  }
  function hideResult(state, board) {
    const t = state.table;
    const won = Object.fromEntries((t.lastResult || []).map((r) => [r.id, r.amount]));
    return { ...state, table: {
      ...t, phase: 'showdown', lastResult: null, revealing: true,
      seats: t.seats.map((s) => ({ ...s, stack: s.stack - (won[s.id] || 0) })),
      hand: { ...t.hand, board, mineName: null },
    } };
  }

  function render(state, lastCard = false) {
    if (session) PublicRoom.update('poker', state, session);
    RoomMenu.adopt();
    S = lastCard ? hideResult(state, state.table.hand.board) : staged(state);
    const t = S.table;
    if (!inHand()) actingFor = null;
    if (!isHost() || inHand()) managing = false;
    renderStatus(t);
    renderSeats(t);
    renderShowdown(t);
    renderResult(t);
    renderManager(t);
    renderSettings(t);
    renderMe(t);
    if (!t.revealing) renderLog(t);
    renderMyCards(t);
    renderActions(t);
  }

  // Le proprie carte sono coperte a ogni nuova mano: un tocco le mostra, un altro le nasconde.
  let peekHand = ''; // mano in cui sono scoperte
  const handKey = () => `${S.code}-${S.table.hand.no}`;
  const peeking = () => peekHand === handKey();
  const BACK = '<span class="pcard back"></span>';
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-peek]') || !S || !S.table.hand) return;
    peekHand = peeking() ? '' : handKey();
    render(S);
  });

  // percentuale di vincita contro chi è ancora in mano; si ricalcola solo quando cambia qualcosa
  let oddsCache = { key: '', html: '' };
  function oddsHtml(h) {
    if (!S.table.odds || h.players[S.you].folded) return '';
    const rivals = h.order.filter((id) => id !== S.you && !h.players[id].folded).length;
    const key = [handKey(), h.board.length, rivals].join('-');
    if (oddsCache.key !== key) {
      const p = Math.round(PokerOdds.winChance(h.mine, h.board, rivals) * 100);
      oddsCache = { key, html: `<span class="my-odds">📊 ${p}% di vincere</span>` };
    }
    return oddsCache.html;
  }

  // le proprie carte in grande nella barra in basso
  function renderMyCards(t) {
    const h = t.cards && t.phase === 'betting' ? t.hand : null;
    const show = !!(h && h.mine);
    const folded = show && h.players[S.you].folded;
    for (const el of document.querySelectorAll('.my-cards')) {
      el.hidden = !show;
      el.classList.toggle('folded', !!folded);
      const open = show && peeking();
      el.title = open ? 'Tocca per nascondere le carte' : 'Tocca per vedere le carte';
      el.innerHTML = !show ? '' : open
        ? `${h.mine.map((c) => cardHtml(c)).join('')}<span class="my-name">${esc(h.mineName)}${oddsHtml(h)}</span>`
        : `${BACK}${BACK}<span class="my-name">Tocca per vedere</span>`;
    }
  }

  function renderStatus(t) {
    const h = t.hand;
    const box = $('status');
    box.classList.remove('deal');
    let street = 'In attesa', msg = '', pot = 0;
    $('status-blinds').textContent = `Bui ${n(t.settings.smallBlind)}/${n(t.settings.bigBlind)}`;
    if (t.phase === 'lobby') {
      const ready = t.seats.filter((s) => s.stack > 0 && !s.sittingOut).length;
      msg = ready < 2 ? t.cards && isHost() ? 'Invita qualcuno o aggiungi un bot.' : 'Aspettate che entrino gli altri giocatori.' : 'Quando ci siete tutti, si inizia la prima mano.';
    } else if (h) {
      pot = h.pot;
      $('status-blinds').textContent = `Mano n. ${h.no} · bui ${n(h.sb)}/${n(h.bb)}`;
      const dealer = `<strong>${esc(nameOf(h.dealerId))}</strong>`;
      if (t.phase === 'betting') {
        street = h.streetName;
        const fresh = h.order.every((id) => !h.players[id].acted);
        const cards = { 1: 'il flop (3 carte)', 2: 'il turn', 3: 'il river' };
        if (t.cards) msg = h.lastAction ? esc(h.lastAction.text) : 'Carte distribuite';
        else if (h.street === 0 && fresh) { msg = `${dealer} distribuisce 2 carte a testa`; box.classList.add('deal'); }
        else if (h.street > 0 && fresh) { msg = `${dealer} gira ${cards[h.street]}`; box.classList.add('deal'); }
        else msg = h.lastAction ? esc(h.lastAction.text) : '';
        if (h.currentBet > 0) msg += `${msg ? ' · ' : ''}puntata da chiamare: <strong>${n(h.currentBet)}</strong>`;
      } else if (t.phase === 'showdown') {
        street = 'Showdown';
        msg = t.cards ? 'Tutti all-in: si girano le carte rimaste…' : h.runout ? `${dealer} gira tutte le carte rimaste: mostrate le mani` : 'Mostrate le carte: chi ha vinto?';
        box.classList.add('deal');
      } else {
        street = 'Mano finita';
        pot = h.pots ? h.pots.reduce((s, p) => s + p.amount, 0) : h.pot;
        msg = (t.lastResult || []).map((w) => `<strong>${esc(w.name)}</strong> vince ${n(w.amount)}${h.shown && h.shown[w.id] ? ` con <strong>${esc(h.shown[w.id].name)}</strong>` : ''}`).join(' · ')
          || 'Pronti per la prossima mano.';
      }
    }
    $('status-street').textContent = street;
    $('status-msg').innerHTML = msg;
    if (t.odds) $('status-blinds').textContent += ' · 📊';
  }

  function renderSeats(t) {
    const h = t.hand;
    const showHand = h && inHand();
    const dealerId = showHand ? h.dealerId : t.dealerId;
    $('btn-manage').hidden = !(isHost() && !inHand());
    $('btn-done').hidden = !managing;
    const online = Object.fromEntries([...t.seats.filter((s) => s.bot).map((s) => [s.id, true]), ...S.members.map((m) => [m.id, m.online])]);
    $('seats').hidden = !managing;
    $('ptable').hidden = managing;
    if (managing) $('seat-hint').hidden = true;
    if (!managing) return renderTable(t, online);

    $('seats').innerHTML = t.seats.map((s, i) => {
      const hp = showHand ? h.players[s.id] : null;
      const badges = [];
      if (s.id === dealerId) badges.push('<span class="badge d" title="Dealer">D</span>');
      if (showHand && s.id === h.sbId) badges.push('<span class="badge sb" title="Piccolo buio">SB</span>');
      if (showHand && s.id === h.bbId) badges.push('<span class="badge bb" title="Grande buio">BB</span>');
      const status = [];
      if (hp && hp.folded) status.push('fold');
      if (hp && hp.allIn) status.push('<span class="badge allin">ALL-IN</span>');
      if (showHand && !hp) status.push('non in mano');
      if (s.sittingOut) status.push('salta le mani');
      if (s.leaving) status.push('sta uscendo');
      if (!s.stack && !(hp && hp.allIn)) status.push('senza fiches');
      if (!online[s.id]) status.push('offline');
      const cls = ['seat'];
      if (showHand && h.toAct === s.id) cls.push('turn');
      if (hp && hp.folded) cls.push('folded');
      if ((showHand && !hp) || (!showHand && (s.sittingOut || !s.stack))) cls.push('out');
      const bet = hp && hp.bet > 0 && t.phase === 'betting' ? `<span class="bet">${n(hp.bet)}</span>` : '';
      const tools = managing ? `
        <div class="manage-row">
          <button class="btn small" data-tool="up" ${i === 0 ? 'disabled' : ''} aria-label="Sposta su">↑</button>
          <button class="btn small" data-tool="down" ${i === t.seats.length - 1 ? 'disabled' : ''} aria-label="Sposta giù">↓</button>
          <button class="btn small" data-tool="dealer" title="Dealer dalla prossima mano">D</button>
          <input type="number" inputmode="numeric" min="0" value="${s.stack}" data-stack aria-label="Fiches di ${esc(s.name)}">
          <button class="btn small" data-tool="stack">Salva</button>
          <button class="btn small" data-tool="rebuy">+ ${n(t.settings.startingStack)}</button>
          <button class="btn small" data-tool="sitout">${s.sittingOut ? 'Rientra' : 'Salta'}</button>
          ${s.id !== S.you ? '<button class="btn small danger-text" data-tool="kick" aria-label="Rimuovi">✕</button>' : ''}
        </div>` : '';
      return `<li class="${cls.join(' ')}" data-id="${s.id}">
        <span class="dot ${online[s.id] ? 'on' : ''}"></span>
        <div class="info">
          <div class="name"><span class="nm">${esc(s.name)}${s.id === S.you ? ' <span class="muted small">(tu)</span>' : ''}${s.id === S.hostId ? ' <span title="Host">👑</span>' : ''}</span>${badges.join('')}</div>
          <div class="sub"><span class="stack">${n(s.stack)}</span>${status.map((x) => `<span>${x}</span>`).join('')}</div>
          ${tools}
        </div>
        ${bet}
      </li>`;
    }).join('');
  }

  // ---------- tavolo da poker ----------
  let drawnBoard = { no: 0, count: 0 }; // carte comuni già disegnate: si anima solo quelle nuove
  const initials = (name) => name.split(' ').filter((w) => w && w !== '🤖').slice(0, 2).map((w) => [...w][0]).join('').toUpperCase() || '?';
  const hue = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

  function renderTable(t, online) {
    const h = t.hand;
    const showHand = h && inHand();
    const over = t.phase === 'over' && h;
    const dealerId = h && (showHand || over) ? h.dealerId : t.dealerId;
    const seats = t.seats;
    const count = seats.length;
    // chi guarda è sempre in basso; gli altri seguono l'ordine di gioco in senso orario
    const mine = seats.findIndex((s) => s.id === S.you);
    const meIdx = Math.max(0, mine);
    const total = count;
    const won = {};
    if (over && t.lastResult) for (const r of t.lastResult) won[r.id] = r.amount;
    const eligible = new Set();
    if (t.phase === 'showdown' && h.pots) for (const p of h.pots) if (!p.winners) p.eligible.forEach((id) => eligible.add(id));

    // posizioni su un'ellisse: x/y in percentuale del tavolo
    const pos = (i, f) => {
      const a = Math.PI / 2 + ((i - meIdx + total) % total) * (2 * Math.PI / total);
      return { x: 50 + Math.cos(a) * 41 * f, y: 50 + Math.sin(a) * 43 * f, a };
    };

    let html = '<div class="felt"><div class="felt-inner"></div></div>';

    // centro: fase, piatto e carte comuni da girare
    let street = 'In attesa', pot = 0, revealed = 0;
    if (h && (showHand || over)) {
      pot = over && h.pots ? h.pots.reduce((s, p) => s + p.amount, 0) : h.pot;
      revealed = t.cards ? h.board.length : [0, 3, 4, 5][h.street];
      street = t.phase === 'showdown' ? 'Showdown' : over ? 'Mano finita' : h.streetName;
    }
    // carte comuni: quelle vere restano coperte, quelle dell'app si vedono (in evidenza quelle della mano vincente)
    const board = t.cards && h ? h.board : null;
    const shown = (t.cards && h && h.shown) || {};
    const bestOf = (id) => (over && won[id] && shown[id] ? shown[id].best : []);
    const winning = new Set(over ? seats.flatMap((s) => bestOf(s.id)) : []);
    const drawn = h && drawnBoard.no === h.no ? drawnBoard.count : 0;
    if (board) drawnBoard = { no: h.no, count: board.length };
    const slots = board ? Array.from({ length: 5 }, (_, i) => (board[i]
      ? cardHtml(board[i], `${i >= drawn ? 'new' : ''} ${winning.has(board[i]) ? 'best' : winning.size ? 'dim' : ''}`)
      : '<span class="pcard vuota"></span>')).join('') : Array.from({ length: 5 }, (_, i) => `<span class="slot ${i < revealed ? 'on' : ''}"></span>`).join('');
    html += `<div class="tcenter">
      <div class="c-street">${esc(street)}</div>
      <div class="c-cards" aria-label="${revealed} carte comuni sul tavolo">${slots}</div>
      <div class="c-pot"><span class="chipdot"></span>${n(pot)}</div>
      ${h && showHand && h.pots && h.pots.length > 1 ? `<div class="c-side">${h.pots.length - 1} piatt${h.pots.length > 2 ? 'i' : 'o'} laterali</div>` : ''}
    </div>`;

    seats.forEach((s, i) => {
      const hp = (showHand || over) && h ? h.players[s.id] : null;
      const p = pos(i, 1);
      const cls = ['pseat'];
      if (showHand && h.toAct === s.id) cls.push('turn');
      if (hp && hp.folded) cls.push('folded');
      if ((showHand && !hp) || (!showHand && !over && (s.sittingOut || !s.stack))) cls.push('out');
      if (s.id === S.you) cls.push('me');
      if (eligible.has(s.id)) cls.push('contender');
      if (won[s.id]) cls.push('winner');
      if (p.y < 50) cls.push('top');

      // carte del giocatore: scoperte se sono le proprie o allo showdown, altrimenti coperte
      let cards = '';
      if (t.cards && hp && !hp.folded) {
        const own = s.id === S.you && !shown[s.id];
        const face = shown[s.id] ? shown[s.id].cards : own && peeking() ? h.mine : null;
        const best = bestOf(s.id);
        if (own) cards = `<button type="button" class="pcards faces" data-peek title="Tocca per ${face ? 'nascondere' : 'vedere'} le carte">${face ? face.map((c) => cardHtml(c)).join('') : BACK + BACK}</button>`;
        else if (face) cards = `<div class="pcards faces">${face.map((c) => cardHtml(c, best.includes(c) ? 'best' : best.length ? 'dim' : '')).join('')}</div>`;
        else if (!over) cards = '<div class="pcards backs"><span></span><span></span></div>';
      }

      let tag = '';
      if (won[s.id]) tag = `<span class="ptag win">+${n(won[s.id])}</span>`;
      else if (hp && hp.allIn) tag = '<span class="ptag allin">ALL-IN</span>';
      else if (hp && hp.folded) tag = '<span class="ptag fold">FOLD</span>';
      else if (showHand && h.toAct === s.id) tag = '<span class="ptag turn">di turno</span>';
      else if (showHand && !hp) tag = '<span class="ptag">fuori</span>';
      else if (s.sittingOut) tag = '<span class="ptag">salta</span>';
      else if (!online[s.id]) tag = '<span class="ptag">offline</span>';

      const blind = showHand && s.id === h.sbId ? '<span class="pblind sb">SB</span>'
        : showHand && s.id === h.bbId ? '<span class="pblind bb">BB</span>' : '';
      // puntata sul panno, davanti al giocatore; se coprirebbe le carte comuni va sotto il suo nome
      const bet = hp && hp.bet > 0 && t.phase === 'betting' ? `<span class="chipdot"></span>${n(hp.bet)}` : '';
      const b = pos(i, 0.56);
      const betInSeat = t.cards && b.y > 30 && b.y < 57;
      html += `<div class="${cls.join(' ')}" style="left:${p.x}%;top:${p.y}%" data-id="${s.id}">
        <div class="avatar" style="--h:${hue(s.name)}">${esc(initials(s.name))}${s.id === S.hostId ? '<span class="crown" title="Host">👑</span>' : ''}
          <span class="odot ${online[s.id] ? 'on' : ''}"></span></div>
        ${cards}
        <div class="plate">
          <div class="pname">${esc(s.name)}${s.id === S.you ? ' <span class="you">(tu)</span>' : ''}</div>
          <div class="pstack">${n(s.stack)}${blind}</div>
        </div>
        ${bet && betInSeat ? `<div class="pbet in-seat">${bet}</div>` : ''}
        ${tag}
      </div>`;

      if (bet && !betInSeat) html += `<div class="pbet" style="left:${b.x}%;top:${b.y}%">${bet}</div>`;
      // bottone del dealer sul panno, leggermente di lato
      if (s.id === dealerId) {
        const a = p.a + (total > 2 ? 0.32 : 0.5);
        html += `<div class="dbutton" style="left:${50 + Math.cos(a) * 41 * 0.7}%;top:${50 + Math.sin(a) * 43 * 0.7}%" title="Dealer">D</div>`;
      }
    });

    if (!count) html += '<p class="muted center empty">Nessun giocatore</p>';
    $('ptable').innerHTML = html;
    // spostarsi prima o dopo nel giro (solo tra una mano e l'altra)
    const canMove = mine !== -1 && count >= 3 && (t.phase === 'lobby' || t.phase === 'over');
    $('seat-hint').hidden = !canMove;
    if (canMove) {
      const before = seats[(mine - 1 + count) % count].name;
      const after = seats[(mine + 1) % count].name;
      $('seat-hint').innerHTML = `<span>Giochi dopo <strong>${esc(before)}</strong> e prima di <strong>${esc(after)}</strong></span>
        <span class="seat-move">
          <button type="button" class="btn small" data-move="-1">Gioca prima</button>
          <button type="button" class="btn small" data-move="1">Gioca dopo</button>
        </span>`;
    }
    $('ptable').dataset.count = count;
    $('ptable').classList.toggle('with-cards', t.cards);
  }

  function renderShowdown(t) {
    const h = t.hand;
    const show = !t.cards && t.phase === 'showdown' && h && h.pots;
    $('showdown').hidden = !show;
    if (!show) return;
    const can = isManager();
    $('pots').innerHTML = h.pots.map((pot, i) => {
      const key = `${h.no}-${i}`;
      const sel = picks[key] || (picks[key] = new Set());
      const title = h.pots.length === 1 ? 'Piatto' : i === 0 ? 'Piatto principale' : `Piatto laterale ${i}`;
      if (pot.winners) {
        return `<div class="pot-box done"><h3><span>${title}</span><span>${n(pot.amount)}</span></h3>
          <p class="muted small">Vinto da ${pot.winners.map((id) => `<strong>${esc(nameOf(id))}</strong> (${n(pot.payouts[id])})`).join(', ')}</p></div>`;
      }
      return `<div class="pot-box" data-pot="${i}"><h3><span>${title}</span><span>${n(pot.amount)}</span></h3>
        <p class="muted small">${can ? 'Tocca chi ha vinto (più di uno se è un pareggio):' : 'Contendono:'}</p>
        <div class="pick">${pot.eligible.map((id) => `<button type="button" data-pick="${id}" aria-pressed="${sel.has(id)}" ${can ? '' : 'disabled'}>${esc(nameOf(id))}</button>`).join('')}</div>
        ${can
          ? `<button class="btn primary block" data-award="${i}" ${sel.size ? '' : 'disabled'}>${sel.size > 1 ? `Dividi tra ${sel.size}` : 'Assegna il piatto'}</button>`
          : `<p class="muted small">L'host o il dealer assegnano il piatto.</p>`}
      </div>`;
    }).join('');
  }

  function renderResult(t) {
    const show = t.phase === 'over' && t.lastResult;
    $('result').hidden = !show;
    if (!show) return;
    const shown = (t.cards && t.hand.shown) || {};
    const handName = (id) => (shown[id] ? `<br><span class="muted small">${esc(shown[id].name)}</span>` : '');
    const winners = new Set(t.lastResult.map((r) => r.id));
    $('result-list').innerHTML = t.lastResult.map((r) => `<li><span><strong>${esc(r.name)}</strong> vince ${n(r.amount)}${handName(r.id)}</span>
      <span class="${r.net > 0 ? 'pos' : ''}">${r.net > 0 ? '+' : ''}${n(r.net)}</span></li>`).join('')
      + Object.keys(shown).filter((id) => !winners.has(id)).map((id) => `<li><span>${esc(nameOf(id))}${handName(id)}</span>
      <span class="muted">-${n(t.hand.players[id].committed)}</span></li>`).join('');
  }

  function renderManager(t) {
    const show = !inHand() && isManager();
    $('manager-panel').hidden = !show;
    if (!show) return;
    $('odds-row').hidden = !(t.cards && isHost());
    $('toggle-odds').checked = t.odds;
    $('btn-add-bot').hidden = !(t.cards && isHost()) || t.seats.length >= 12;
    const ready = t.seats.filter((s) => s.stack > 0 && !s.sittingOut && !s.leaving);
    $('btn-start').textContent = t.handNo === 0 ? '▶ Inizia la partita' : '▶ Prossima mano';
    $('btn-start').disabled = ready.length < 2;
    $('start-hint').hidden = ready.length >= 2;
    $('start-hint').textContent = 'Servono almeno 2 giocatori con fiches.';
  }

  function renderSettings(t) {
    $('settings').hidden = !isHost();
    if (!isHost()) return;
    const set = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
    set('set-stack', t.settings.startingStack);
    set('set-sb', t.settings.smallBlind);
    set('set-bb', t.settings.bigBlind);
  }

  function renderMe(t) {
    const me = t.seats.find((s) => s.id === S.you);
    $('me-panel').hidden = !me;
    $('btn-rebuy').hidden = true;
    if (!me) return;
    $('toggle-sitout').checked = !!me.sittingOut;
    $('btn-rebuy').hidden = !(me.stack === 0 && !inHand());
    $('btn-rebuy').textContent = `Ricarica ${n(t.settings.startingStack)} fiches`;
  }

  function renderLog(t) {
    $('log').innerHTML = t.log.slice().reverse()
      .map((l) => `<li class="${l.text.startsWith('—') ? 'sep' : ''}">${esc(l.text)}</li>`).join('');
  }

  // ---------- barra azioni ----------
  function renderActions(t) {
    const av = t.available;
    const h = t.hand;
    const bar = $('action-bar'), wait = $('wait-bar');
    if (!av || t.phase !== 'betting') {
      bar.hidden = true; wait.hidden = true; raiseOpen = false;
      return;
    }
    const actor = av.playerId;
    if (actingFor && actingFor !== actor) actingFor = null;
    const mine = actor === S.you || actingFor === actor;

    const turnKey = `${h.no}-${h.street}-${actor}-${h.currentBet}`;
    if (actor === S.you && turnKey !== lastTurnKey && navigator.vibrate) navigator.vibrate([80, 60, 80]);
    lastTurnKey = turnKey;

    if (!mine) {
      bar.hidden = true; wait.hidden = false;
      $('wait-text').innerHTML = `Tocca a <strong>${esc(nameOf(actor))}</strong>`;
      // con le carte nell'app l'host può solo sbloccare il tavolo con check o fold
      // per i bot non serve: giocano da soli
      $('btn-act-for').hidden = (t.seats.find((s) => s.id === actor) || {}).bot || (t.cards ? !isHost() : !isManager());
      $('btn-act-for').textContent = t.cards ? `${av.canCheck ? 'Check' : 'Fold'} al suo posto` : `Agisci per ${nameOf(actor)}`;
      return;
    }
    wait.hidden = true; bar.hidden = false;
    if (raiseKey !== turnKey) { raiseOpen = false; raiseKey = turnKey; }

    const stack = t.seats.find((s) => s.id === actor).stack;
    $('action-who').innerHTML = actor === S.you
      ? `È il tuo turno · hai <strong>${n(stack)}</strong>`
      : `Stai agendo per <strong>${esc(nameOf(actor))}</strong> · ha ${n(stack)} <button class="linkish small" id="btn-stop-for" type="button">Annulla</button>`;

    $('btn-call').textContent = av.canCheck ? 'Check' : av.callIsAllIn ? `All-in ${n(av.toCall)}` : `Chiama ${n(av.toCall)}`;

    const raiseBtn = $('btn-raise');
    const onlyAllIn = av.canRaise && av.minTo >= av.maxTo;
    raiseBtn.hidden = !av.canRaise;
    $('raise-box').hidden = !(raiseOpen && av.canRaise && !onlyAllIn);
    $('btn-fold').hidden = false;
    $('btn-fold').style.visibility = '';

    if (onlyAllIn) {
      raiseBtn.textContent = `All-in ${n(av.maxTo)}`;
    } else if (!raiseOpen) {
      raiseBtn.textContent = av.isBet ? 'Punta…' : 'Rilancia…';
    } else {
      const range = $('raise-range'), input = $('raise-input');
      range.min = av.minTo; range.max = av.maxTo;
      input.min = av.minTo; input.max = av.maxTo;
      if (!input.value || Number(input.value) < av.minTo || Number(input.value) > av.maxTo) {
        input.value = av.minTo; range.value = av.minTo;
      }
      const potAfterCall = av.pot + av.toCall;
      const clamp = (x) => Math.max(av.minTo, Math.min(av.maxTo, Math.round(x)));
      const presets = [
        ['Min', av.minTo],
        ['½ piatto', clamp(h.currentBet + potAfterCall / 2)],
        ['Piatto', clamp(h.currentBet + potAfterCall)],
        ['All-in', av.maxTo],
      ];
      $('presets').innerHTML = presets.map(([l, v]) => `<button type="button" class="btn small" data-preset="${v}">${l}<br><strong>${n(v)}</strong></button>`).join('');
      updateRaiseLabel();
    }
  }

  function updateRaiseLabel() {
    const av = S.table.available;
    const v = Number($('raise-input').value);
    const allIn = v >= av.maxTo;
    $('btn-raise').textContent = allIn ? `All-in ${n(av.maxTo)}` : `${av.isBet ? 'Punta' : 'Rilancia a'} ${n(v)}`;
  }

  function actAs(type, amount) {
    const av = S.table.available;
    const extra = { type };
    if (amount !== undefined) extra.amount = amount;
    if (av.playerId !== S.you) extra.as = av.playerId;
    raiseOpen = false;
    $('raise-input').value = '';
    return run('act', extra);
  }

  $('btn-fold').addEventListener('click', () => {
    const av = S.table.available;
    if (av.canCheck && !confirm('Puoi fare check gratis. Vuoi davvero passare?')) return;
    actAs('fold');
  });
  $('btn-call').addEventListener('click', () => {
    const av = S.table.available;
    actAs(av.canCheck ? 'check' : 'call');
  });
  $('btn-raise').addEventListener('click', () => {
    const av = S.table.available;
    if (av.minTo >= av.maxTo) {
      if (confirm(`Vai all-in con ${n(av.maxTo)}?`)) actAs('allin');
      return;
    }
    if (!raiseOpen) { raiseOpen = true; render(S); return; }
    const v = Math.floor(Number($('raise-input').value));
    if (v >= av.maxTo) {
      if (confirm(`Vai all-in con ${n(av.maxTo)}?`)) actAs('allin');
      return;
    }
    actAs(av.isBet ? 'bet' : 'raise', v);
  });
  $('raise-range').addEventListener('input', (e) => { $('raise-input').value = e.target.value; updateRaiseLabel(); });
  $('raise-input').addEventListener('input', (e) => {
    $('raise-range').value = e.target.value;
    updateRaiseLabel();
  });
  $('presets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    $('raise-input').value = b.dataset.preset;
    $('raise-range').value = b.dataset.preset;
    updateRaiseLabel();
  });
  $('action-who').addEventListener('click', (e) => {
    if (e.target.id === 'btn-stop-for') { actingFor = null; render(S); }
  });
  $('btn-act-for').addEventListener('click', () => {
    if (S.table.cards) {
      const av = S.table.available;
      const type = av.canCheck ? 'check' : 'fold';
      if (confirm(`${nameOf(av.playerId)} non risponde? Fai ${type} al suo posto?`)) actAs(type);
      return;
    }
    actingFor = S.table.available && S.table.available.playerId;
    render(S);
  });

  // ---------- spostarsi nel giro ----------
  $('seat-hint').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-move]');
    if (!b) return;
    b.disabled = true;
    await run('seat', { dir: Number(b.dataset.move) });
    b.disabled = false;
  });

  // ---------- showdown ----------
  $('pots').addEventListener('click', (e) => {
    const box = e.target.closest('[data-pot]');
    if (!box) return;
    const i = Number(box.dataset.pot);
    const key = `${S.table.hand.no}-${i}`;
    const pick = e.target.closest('[data-pick]');
    if (pick) {
      const set = picks[key] || (picks[key] = new Set());
      const id = pick.dataset.pick;
      if (set.has(id)) set.delete(id); else set.add(id);
      return render(S);
    }
    if (e.target.closest('[data-award]')) {
      const winners = [...(picks[key] || [])];
      if (!winners.length) return;
      run('award', { pot: i, winners });
    }
  });

  // ---------- gestione tavolo ----------
  $('toggle-odds').addEventListener('change', async (e) => {
    if (!await run('odds', { value: e.target.checked })) e.target.checked = S.table.odds;
  });
  $('btn-start').addEventListener('click', () => run('start'));
  $('btn-add-bot').addEventListener('click', () => run('addBot'));
  $('btn-manage').addEventListener('click', () => { managing = true; RoomMenu.close(); render(S); });
  $('btn-done').addEventListener('click', () => { managing = false; render(S); });
  $('seats').addEventListener('click', async (e) => {
    const tool = e.target.closest('[data-tool]');
    if (!tool) return;
    const li = tool.closest('[data-id]');
    const id = li.dataset.id;
    const name = nameOf(id);
    switch (tool.dataset.tool) {
      case 'up': return run('seat', { targetId: id, dir: -1 });
      case 'down': return run('seat', { targetId: id, dir: 1 });
      case 'dealer': return run('dealer', { targetId: id }).then((r) => r && toast(`${name} sarà il dealer della prossima mano`));
      case 'stack': return run('stack', { targetId: id, value: li.querySelector('[data-stack]').value }).then((r) => r && toast('Fiches aggiornate'));
      case 'rebuy': return run('rebuy', { targetId: id });
      case 'sitout': return run('sitout', { targetId: id, value: !S.table.seats.find((s) => s.id === id).sittingOut });
      case 'kick':
        if (S.table.seats.find((s) => s.id === id).bot) return run('removeBot', { botId: id });
        if (confirm(`Rimuovere ${name} dal tavolo?`)) run('kick', { targetId: id });
        return;
      default:
    }
  });
  $('form-settings').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await run('settings', {
      startingStack: $('set-stack').value, smallBlind: $('set-sb').value, bigBlind: $('set-bb').value,
    });
    RoomMenu.close(); // l'avviso resterebbe nascosto dietro il menu
    if (r) toast('Impostazioni salvate');
  });
  $('toggle-sitout').addEventListener('change', (e) => run('sitout', { value: e.target.checked }));
  $('btn-rebuy').addEventListener('click', () => run('rebuy'));

  // ---------- home ----------
  for (const b of document.querySelectorAll('[data-create]')) b.addEventListener('click', async () => {
    const name = Player.require();
    if (!name) return;
    try { enterRoom(await api('/api/poker/rooms', { name, cards: b.dataset.create === 'app' })); }
    catch (err) { $('home-error').textContent = err.message; }
  });
  $('form-join').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('input-code').value.trim().toUpperCase();
    if (code.length !== 5) { $('home-error').textContent = 'Il codice è di 5 caratteri.'; return; }
    const name = Player.require();
    if (!name) return;
    try { enterRoom(await api(`/api/poker/rooms/${code}/join`, { name })); }
    catch (err) { $('home-error').textContent = err.message; }
  });
  $('btn-share').addEventListener('click', async () => {
    const url = `${location.origin}/poker/r/${session.code}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Poker', text: `Siediti al tavolo ${session.code}`, url }); return; }
      catch (err) { if (err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('Link copiato!'); }
    catch { prompt('Copia questo link:', url); }
  });
  $('btn-leave').addEventListener('click', () => {
    const msg = inHand() ? 'Sei in una mano: uscendo lasci le carte (fold). Uscire dal tavolo?' : 'Uscire dal tavolo?';
    if (!confirm(msg)) return;
    const s = session;
    closeStream();
    api(`/api/poker/rooms/${s.code}/leave`, { playerId: s.playerId, token: s.token }).catch(() => {});
    goHome();
  });

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { t.hidden = true; }, 2400);
  }

  // lo spazio per la barra in basso: il tavolo si adatta (il pannello del rilancio si apre sopra il tavolo)
  const fitBar = new ResizeObserver(() => {
    const h = $('action-bar').offsetHeight + $('wait-bar').offsetHeight - $('raise-box').offsetHeight;
    document.body.style.setProperty('--bar', `${Math.max(0, h)}px`);
  });
  for (const id of ['action-bar', 'wait-bar', 'raise-box']) fitBar.observe($(id));

  async function route() {
    const code = codeFromUrl();
    if (!code) { closeStream(); return showHome(); }
    if (session && session.code === code) return;
    const saved = store.get(KEY(code));
    if (saved) {
      try { return enterRoom(await api(`/api/poker/rooms/${code}/join`, saved)); }
      catch { store.del(KEY(code)); }
    }
    showHome(code);
  }
  $('btn-join-invite').addEventListener('click', () => {
    $('input-code').value = $('invite-code').textContent;
    $('form-join').requestSubmit();
  });
  $('btn-show-create').addEventListener('click', () => {
    $('invite').hidden = true;
    $('home-main').hidden = false;
    $('input-code').value = '';
    $('home-error').textContent = '';
    history.replaceState(null, '', '/poker/');
  });

  window.addEventListener('popstate', route);

  if (!Player.require()) return;
  route();
})();
