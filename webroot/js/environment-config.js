/* Independent, opt-in environment settings. Kept free of DOM/bridge calls. */
(function (w) {
  const packagePattern = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+$/;
  const validPackage = s => typeof s === 'string' && s.length <= 255 && packagePattern.test(s);
  const defaults = {
    sim: {enabled:false, operator:'', carrier:'', country:'', virtual_if_absent:true},
    location: {enabled:false, latitude:0, longitude:0, altitude:0, accuracy:10, interval_ms:1000},
    region: {enabled:false, locale:'', timezone:''},
  };
  function normalize(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Perfil de entorno inválido.');
    const out = {};
    for (const k of Object.keys(defaults)) {
      const raw = input[k] === undefined ? {} : input[k];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Grupo de entorno inválido: ' + k);
      if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') throw Error('Activación inválida: ' + k);
      const g = {...defaults[k]};
      for (const key of Object.keys(g)) if (raw[key] !== undefined) g[key] = raw[key];
      if (g.enabled) {
        if (k === 'sim') {
          if(typeof g.virtual_if_absent!=='boolean')throw Error('SIM: activación virtual inválida.');
          g.operator = String(g.operator).trim(); g.carrier = String(g.carrier).trim(); g.country = String(g.country).trim().toLowerCase();
          if (!/^\d{5,6}$/.test(g.operator)) throw Error('SIM: MCC+MNC debe tener 5 o 6 dígitos.');
          if (!g.carrier || new TextEncoder().encode(g.carrier).length > 24 || /[,\\\n\r]/.test(g.carrier)) throw Error('SIM: usa un nombre de operador de hasta 24 bytes, sin comas ni barras invertidas.');
          if (!/^[a-z]{2}$/.test(g.country)) throw Error('SIM: indica un país ISO de dos letras, como es.');
        } else if (k === 'location') {
          for (const key of ['latitude','longitude','altitude','accuracy','interval_ms']) {
            if (typeof g[key] !== 'number' || !Number.isFinite(g[key])) throw Error('Ubicación: valor numérico inválido.');
          }
          if (Math.abs(g.latitude)>90 || Math.abs(g.longitude)>180 || g.altitude < -10000 || g.altitude > 100000 || g.accuracy < 1 || g.accuracy > 100000 || !Number.isInteger(g.interval_ms) || g.interval_ms < 1000 || g.interval_ms > 3600000) throw Error('Ubicación: coordenadas, precisión o intervalo fuera de rango.');
        } else {
          try {
            g.locale = Intl.getCanonicalLocales(String(g.locale).trim())[0];
            if (!g.locale || g.locale === 'und') throw Error();
            g.timezone = String(g.timezone).trim();
            new Intl.DateTimeFormat('en', {timeZone:g.timezone}).format();
            if (!g.timezone) throw Error();
          } catch (_) { throw Error('Región: usa un idioma BCP-47 y una zona horaria válidos, como es-ES y Europe/Madrid.'); }
        }
      }
      out[k] = g;
    }
    return out;
  }
  w.EnvironmentConfig = {validPackage, normalize};
})(window);
