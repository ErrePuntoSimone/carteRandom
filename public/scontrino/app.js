'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };

  let session = null;   // { code, playerId, token }
  let state = null;     // stato ricevuto dal server
  let es = null;        // EventSource
  let editing = null;   // voce che l'host sta modificando
  let unloading = false;
  window.addEventListener('pagehide', () => { unloading = true; });
  window.addEventListener('pageshow', () => { unloading = false; });

  // ---------- API ----------
  async function api(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Errore di rete');
    return data;
  }
  const authBody = (extra) => ({ playerId: session.playerId, token: session.token, ...extra });

  // ---------- Navigazione ----------
  function codeFromUrl() {
    const m = location.pathname.match(/^\/scontrino\/r\/([A-Za-z0-9]{5})\/?$/);
    return m ? m[1].toUpperCase() : null;
  }

  function showHome(prefillCode, error) {
    closeStream();
    session = null; state = null; resetRoom();
    $('screen-room').hidden = true;
    $('screen-home').hidden = false;
    if (prefillCode) $('input-code').value = prefillCode;
    // con un invito si mostra in grande "Entra"; creare un nuovo tavolo diventa l'alternativa
    $('invite').hidden = !prefillCode;
    $('home-main').hidden = !!prefillCode;
    if (prefillCode) $('invite-code').textContent = prefillCode;
    $('home-error').textContent = error || '';
    $('who-name').textContent = Player.getName();
    $('link-change').href = Player.loginUrl(true);
  }

  function enterRoom(s) {
    session = s;
    store.set('session:' + s.code, s);
    if (codeFromUrl() !== s.code) history.pushState(null, '', '/scontrino/r/' + s.code);
    $('screen-home').hidden = true;
    $('screen-room').hidden = false;
    $('room-code').textContent = s.code;
    resetRoom();
    openStream();
  }

  // ---------- Stream in tempo reale ----------
  function openStream() {
    closeStream();
    const q = new URLSearchParams({ playerId: session.playerId, token: session.token });
    es = new EventSource(`/api/scontrino/rooms/${session.code}/events?${q}`);
    es.addEventListener('state', (e) => {
      $('conn-banner').hidden = true;
      render(JSON.parse(e.data));
    });
    es.addEventListener('kicked', (e) => {
      const { reason } = JSON.parse(e.data);
      const code = session.code;
      store.del('session:' + code);
      history.pushState(null, '', '/scontrino/');
      showHome('', reason);
    });
    es.onerror = () => {
      if (unloading) return;
      $('conn-banner').hidden = false;
      // il browser riprova da solo; se ha chiuso lo stream (risposta non valida)
      // verifichiamo se la stanza esiste ancora
      if (es && es.readyState === EventSource.CLOSED) checkSession();
    };
  }
  async function checkSession() {
    const s = session;
    if (!s) return;
    try {
      await api(`/api/scontrino/rooms/${s.code}/join`, s);
      if (session === s) setTimeout(() => session === s && openStream(), 1500);
    } catch (err) {
      if (session !== s) return;
      if (/non trovata|non riconosciuto|nome/i.test(err.message)) {
        closeStream();
        store.del('session:' + s.code);
        history.pushState(null, '', '/scontrino/');
        showHome('', 'La stanza non esiste più.');
      } else {
        setTimeout(() => session === s && checkSession(), 3000);
      }
    }
  }
  function closeStream() {
    if (es) { es.close(); es = null; }
  }

  // ---------- Render ----------
  const euro = (c) => (c / 100).toLocaleString('it-IT', { minimumFractionDigits: 2 }) + ' €';
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function toCents(text) {
    const s = String(text).replace(/[€\s]/g, '').replace(',', '.');
    return /^-?\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
  }

  function render(s) {
    state = s;
    const isHost = s.hostId === s.you;
    const names = new Map(s.members.map((m) => [m.id, m.name]));
    $('scan-panel').hidden = !isHost;
    $('form-item').hidden = !isHost;
    $('my-due').textContent = euro(s.due[s.you] || 0);
    $('items-hint').textContent = s.items.length
      ? 'Tocca quello che hai preso. Se lo tocca anche un altro, si divide.'
      : isHost ? 'Fotografa lo scontrino oppure aggiungi le voci a mano.' : 'In attesa dello scontrino…';

    $('item-list').innerHTML = s.items.map((i) => {
      const mine = i.all || i.by.includes(s.you);
      const who = i.all ? 'tutti' : i.by.map((id) => names.get(id)).join(', ') || 'nessuno';
      const tools = isHost ? `<span class="tools">
          <button class="btn small ${i.all ? 'primary' : ''}" data-act="all" aria-pressed="${i.all}">tutti</button>
          <button class="btn small ghost" data-act="edit" aria-label="Modifica ${esc(i.name)}">✎</button>
          <button class="btn danger-text" data-act="remove" aria-label="Elimina ${esc(i.name)}">✕</button></span>` : '';
      return `<li data-id="${i.id}" class="${mine ? 'mine' : ''}">
        <button class="pick" data-act="claim" aria-pressed="${mine}" ${i.all ? 'disabled' : ''}>
          <span class="name">${esc(i.name)}<small>${esc(who)}</small></span><span>${euro(i.price)}</span>
        </button>${tools}</li>`;
    }).join('');

    const sum = s.items.reduce((t, i) => t + i.price, 0);
    const wrong = s.total !== null && s.total !== sum;
    $('sum-label').textContent = s.items.length || s.total !== null
      ? `Somma voci: ${euro(sum)}` + (s.total === null ? '' : ` · Totale sullo scontrino: ${euro(s.total)}`)
        + (wrong ? ' — ⚠️ non coincidono, controlla le voci' : '') : '';
    $('sum-label').classList.toggle('error', wrong);

    $('due-list').innerHTML = s.members.map((m) => `<li class="row-due">
        <span class="name">${esc(m.name)}${m.id === s.you ? ' (tu)' : ''}</span><strong>${euro(s.due[m.id] || 0)}</strong>
        ${isHost && m.id !== s.you ? `<button class="btn danger-text" data-kick="${m.id}" aria-label="Rimuovi ${esc(m.name)}">✕</button>` : ''}
      </li>`).join('')
      + (s.unassigned ? `<li class="row-due error"><span class="name">Da assegnare</span><strong>${euro(s.unassigned)}</strong></li>` : '');
  }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { t.hidden = true; }, 2200);
  }

  function resetRoom() {
    editing = null;
    $('form-item').reset();
    $('btn-item').textContent = 'Aggiungi';
    $('btn-cancel').hidden = true;
    $('preview').hidden = true;
    $('scan-status').textContent = '';
    $('room-error').textContent = '';
    $('item-list').innerHTML = $('due-list').innerHTML = $('sum-label').textContent = '';
    $('my-due').textContent = euro(0);
  }

  async function act(action, body, s = session) {
    $('room-error').textContent = '';
    try { await api(`/api/scontrino/rooms/${s.code}/${action}`, { playerId: s.playerId, token: s.token, ...body }); return true; }
    catch (err) { $('room-error').textContent = err.message; return false; }
  }

  // ---------- Lettura della foto (tutta sul telefono) ----------
  const OCR = {
    src: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js',
    integrity: 'sha384-r1ru3tcf6FhnCFR4B7pIFG+BhFF9LlFtz/P1y4pblWn3AGs9y3lBx5SKLNf4+rED',
  };
  let ocrScript = null;
  function loadOcr() {
    ocrScript ||= new Promise((resolve, reject) => {
      const el = Object.assign(document.createElement('script'), { ...OCR, crossOrigin: 'anonymous', onload: resolve });
      el.onerror = () => { ocrScript = null; el.remove(); reject(new Error('Impossibile scaricare il lettore: controlla la connessione.')); };
      document.head.append(el);
    });
    return ocrScript;
  }
  // le foto del telefono sono enormi: ridotte si leggono più in fretta
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    return canvas;
  }
  async function readPhoto(file) {
    await loadOcr();
    const image = await shrink(file);
    const worker = await Tesseract.createWorker('ita', 1, {
      logger: (m) => {
        if (m.status === 'recognizing text') $('scan-status').textContent = `Leggo lo scontrino… ${Math.round(m.progress * 100)}%`;
      },
    });
    try {
      // PSM 6: un unico blocco di testo, così nome e prezzo restano sulla stessa riga
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      return (await worker.recognize(image)).data.text;
    } finally { await worker.terminate(); }
  }

  $('input-photo').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (state?.items.length && !confirm('Sostituire le voci attuali con quelle del nuovo scontrino?')) return;
    const s = session;
    URL.revokeObjectURL($('preview').src);
    $('preview').src = URL.createObjectURL(file);
    $('preview').hidden = false;
    $('scan-status').textContent = 'Preparo il lettore…';
    e.target.disabled = true;
    try {
      const found = parseReceipt(await readPhoto(file));
      if (session !== s) return;
      if (!found.items.length) throw new Error('Non ho trovato voci. Riprova con una foto più nitida o aggiungile a mano.');
      if (await act('load', found, s)) $('scan-status').textContent = `Lette ${found.items.length} voci: controllale.`;
      else $('scan-status').textContent = '';
    } catch (err) {
      if (session === s) $('scan-status').textContent = err?.message || 'Lettura non riuscita, riprova.';
    } finally { e.target.disabled = false; }
  });

  // ---------- Voci ----------
  function stopEdit() {
    editing = null;
    $('form-item').reset();
    $('btn-item').textContent = 'Aggiungi';
    $('btn-cancel').hidden = true;
  }
  $('btn-cancel').addEventListener('click', stopEdit);
  $('form-item').addEventListener('submit', async (e) => {
    e.preventDefault();
    const price = toCents($('item-price').value);
    if (price === null) { $('room-error').textContent = 'Scrivi il prezzo come 4,50.'; return; }
    const body = { name: $('item-name').value, price };
    if (await act(editing ? 'edit' : 'add', { ...body, itemId: editing })) stopEdit();
  });
  $('item-list').addEventListener('click', (e) => {
    const button = e.target.closest('[data-act]');
    if (!button) return;
    const item = state.items.find((i) => i.id === Number(button.closest('li').dataset.id));
    const itemId = item.id;
    switch (button.dataset.act) {
      case 'claim': act('claim', { itemId, mine: !item.by.includes(state.you) }); break;
      case 'all': act('all', { itemId, all: !item.all }); break;
      case 'remove': if (confirm(`Eliminare "${item.name}"?`)) { if (editing === itemId) stopEdit(); act('remove', { itemId }); } break;
      case 'edit':
        editing = itemId;
        $('item-name').value = item.name;
        $('item-price').value = (item.price / 100).toFixed(2).replace('.', ',');
        $('btn-item').textContent = 'Salva';
        $('btn-cancel').hidden = false;
        $('item-name').focus();
        break;
    }
  });
  $('due-list').addEventListener('click', (e) => {
    const id = e.target.closest('[data-kick]')?.dataset.kick;
    if (id && confirm('Rimuovere questa persona dalla stanza?')) act('kick', { targetId: id });
  });

  // ---------- Eventi UI ----------
  function getName() {
    return Player.require();
  }

  $('btn-create').addEventListener('click', async () => {
    const name = getName();
    if (!name) return;
    try { enterRoom(await api('/api/scontrino/rooms', { name })); }
    catch (err) { $('home-error').textContent = err.message; }
  });

  $('form-join').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('input-code').value.trim().toUpperCase();
    if (code.length !== 5) { $('home-error').textContent = 'Il codice è di 5 caratteri.'; return; }
    const name = getName();
    if (!name) return;
    try { enterRoom(await api(`/api/scontrino/rooms/${code}/join`, { name })); }
    catch (err) { $('home-error').textContent = err.message; }
  });

  $('btn-share').addEventListener('click', async () => {
    const url = `${location.origin}/scontrino/r/${session.code}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Scontrino', text: `Entra nella stanza ${session.code}`, url }); return; }
      catch (err) { if (err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('Link copiato!'); }
    catch { prompt('Copia questo link:', url); }
  });

  $('btn-leave').addEventListener('click', async () => {
    if (!confirm('Vuoi uscire dalla stanza?')) return;
    const s = session;
    closeStream();
    store.del('session:' + s.code);
    api(`/api/carte/rooms/${s.code}/leave`, { playerId: s.playerId, token: s.token }).catch(() => {});
    history.pushState(null, '', '/scontrino/');
    showHome();
  });

  $('btn-join-invite').addEventListener('click', () => {
    $('input-code').value = $('invite-code').textContent;
    $('form-join').requestSubmit();
  });
  $('btn-show-create').addEventListener('click', () => {
    $('invite').hidden = true;
    $('home-main').hidden = false;
    $('input-code').value = '';
    $('home-error').textContent = '';
    history.replaceState(null, '', '/scontrino/');
  });

  window.addEventListener('popstate', route);

  // ---------- Avvio ----------
  async function route() {
    const code = codeFromUrl();
    if (!code) { if (session) closeStream(); return showHome(); }
    if (session && session.code === code) return;
    const saved = store.get('session:' + code);
    if (saved) {
      try { return enterRoom(await api(`/api/carte/rooms/${code}/join`, saved)); }
      catch { store.del('session:' + code); }
    }
    showHome(code);
  }

  if (!Player.require()) return; // senza nome si passa dalla home
  route();
})();
