'use strict';
// Salva e ripristina lo stato di una simulazione, per passarla dal server al telefono dell'host e viceversa.
(function (root) {
  const pack = (v) => JSON.parse(JSON.stringify(v, (k, x) => (x instanceof Set ? { $set: [...x] } : x)));

  // Lo stato può arrivare da un telefono: numeri e liste fuori misura si rifiutano.
  function unpack(v, depth = 0) {
    if (depth > 12) throw new Error('Stato non valido.');
    if (typeof v === 'number') { if (!(Math.abs(v) <= 1e7)) throw new Error('Stato non valido.'); return v; }
    if (typeof v === 'string') { if (v.length > 200) throw new Error('Stato non valido.'); return v; }
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      if (v.length > 300) throw new Error('Stato non valido.');
      return v.map((x) => unpack(x, depth + 1));
    }
    if (Array.isArray(v.$set)) return new Set(unpack(v.$set, depth + 1));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x, depth + 1)]));
  }

  const api = { pack, unpack };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SimState = api;
})(typeof self !== 'undefined' ? self : this);
