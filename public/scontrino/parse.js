'use strict';
// Dal testo riconosciuto sulla foto alle voci dello scontrino. Prezzi in centesimi.
(() => {
  const PRICE = /(-\s?)?(\d{1,4})\s?[.,]\s?(\d{2})(\s?-)?\s*(?:€|EUR)?\s*[*A-Z]?$/i;
  const TOTAL = /\btotale\b|\bimporto\s+(totale|dovuto)\b|\bda\s+pagare\b/i;
  const NOT_ITEM = /sub\s?-?tot|\biva\b|contant|pagament|pagato|\bresto\b|bancomat|carta di|elettronic|non riscosso|arrotond/i;
  const cents = (m) => (Number(m[2]) * 100 + Number(m[3])) * (m[1] || m[4] ? -1 : 1);

  function parseReceipt(text) {
    const items = [];
    let total = null, pending = null;
    for (const raw of String(text).split('\n')) {
      const line = raw.replace(/\s+/g, ' ').trim();
      // "2 x 4,00" su una riga a sé: vale per la voce che segue
      const q = line.match(/^(\d{1,2}) ?[xX×] ?(\d{1,4})[.,](\d{2}) ?€?$/);
      if (q) { pending = { qty: Number(q[1]), unit: Number(q[2]) * 100 + Number(q[3]) }; continue; }
      const m = line.match(PRICE);
      if (!m) continue;
      let name = line.slice(0, m.index);
      const price = cents(m);
      if (NOT_ITEM.test(line)) continue;
      if (TOTAL.test(name)) { total = price; break; } // dopo il totale ci sono solo pagamenti e IVA
      let qty = 1;
      const lead = name.match(/^(\d{1,2}) ?[xX×] /);
      const inner = name.match(/ (\d{1,2}) ?[xX×] ?\d{1,4}[.,]\d{2} ?€?/);
      if (lead) { qty = Number(lead[1]); name = name.slice(lead[0].length); }
      else if (inner) { qty = Number(inner[1]); name = name.replace(inner[0], ' '); }
      else if (pending && pending.qty * pending.unit === price) qty = pending.qty;
      pending = null;
      // via aliquota IVA, simboli e puntini in coda
      name = name.replace(/\d{1,2}([.,]\d{1,2})? ?%/g, ' ').replace(/[€*.:_\s]+$/g, '').replace(/\s+/g, ' ').trim();
      if (!/\p{L}{2}/u.test(name)) continue;
      // "2 birre" diventano due voci, così ognuno può prendere la sua
      if (qty < 1) qty = 1;
      const base = Math.trunc(price / qty);
      for (let i = 0; i < qty; i++) items.push({ name, price: i ? base : price - base * (qty - 1) });
    }
    return { items: items.slice(0, 200), total };
  }

  if (typeof module !== 'undefined') module.exports = { parseReceipt };
  else window.parseReceipt = parseReceipt;
})();
