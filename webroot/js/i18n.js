/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   i18n.js — minimal translation engine (no fetch; file:// safe)

   Add a language: create js/lang/<code>.js that calls
     I18N.register('<code>', { _meta:{name, flag, dir}, key:'value', ... });
   and add its {code, name, flag, dir} to AVAILABLE below. It appears in the
   Language sheet and translates every [data-i18n] element.

   Loading (performance): index.html only loads en.js (the fallback). The saved
   language is pulled in right here, in document order, so it is registered before
   theme.js applies it; any other language is loaded on demand (I18N.load) when the
   user picks it. That avoids parsing ~200 KB of unused dictionaries at startup.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const reg   = {};   // code -> dict
  const order = [];   // registration order (for the language list)
  let   cur   = 'en';
  // Every shipped language, in the Language sheet order (meta mirrors each file's _meta).
  const AVAILABLE = [
    { code: 'en', name: 'English',   flag: '🇬🇧', dir: 'ltr' },
    { code: 'fa', name: 'فارسی',     flag: '🇮🇷', dir: 'rtl' },
    { code: 'ar', name: 'العربية',   flag: '🇸🇦', dir: 'rtl' },
    { code: 'de', name: 'Deutsch',   flag: '🇩🇪', dir: 'ltr' },
    { code: 'es', name: 'Español',   flag: '🇪🇸', dir: 'ltr' },
    { code: 'id', name: 'Indonesia', flag: '🇮🇩', dir: 'ltr' },
    { code: 'th', name: 'ไทย',       flag: '🇹🇭', dir: 'ltr' },
    { code: 'zh', name: '中文',      flag: '🇨🇳', dir: 'ltr' },
  ];
  const availableMeta = code => AVAILABLE.find(l => l.code === code) || null;
  const pending = {};   // code -> Promise while its file loads

  const I18N = {
    register(code, dict) {
      if (!reg[code]) order.push(code);
      reg[code] = dict;
      return I18N;
    },
    has(code)  { return !!reg[code]; },
    isAvailable(code) { return !!availableMeta(code) || !!reg[code]; },
    get current() { return cur; },
    meta(code) { return (reg[code] && reg[code]._meta) || availableMeta(code) || {}; },

    /* Every language that can be chosen (loaded or not) — used to build the sheet */
    languages() {
      const codes = AVAILABLE.map(l => l.code).concat(order.filter(c => !availableMeta(c)));
      return codes.map(code => ({
        code,
        name: I18N.meta(code).name || code,
        flag: I18N.meta(code).flag || '',
        dir:  I18N.meta(code).dir  || 'ltr',
      }));
    },

    /* Load a language file on demand; resolves once it is registered. */
    load(code) {
      if (reg[code]) return Promise.resolve(code);
      if (!availableMeta(code)) return Promise.reject(Error('Unknown language ' + code));
      if (pending[code]) return pending[code];
      pending[code] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'js/lang/' + code + '.js';
        s.onload = () => { delete pending[code]; reg[code] ? resolve(code) : reject(Error('Language ' + code + ' did not register')); };
        s.onerror = () => { delete pending[code]; s.remove(); reject(Error('Could not load language ' + code)); };
        document.head.appendChild(s);
      });
      return pending[code];
    },

    /* Lookup with English fallback, then the raw key */
    t(key) {
      const d = reg[cur];
      if (d && key in d) return d[key];
      if (reg.en && key in reg.en) return reg.en[key];
      return key;
    },

    setLang(code) { if (reg[code]) cur = code; return cur; },

    /* Translate the DOM: textContent for [data-i18n],
       attributes for [data-i18n-attr="placeholder:key, aria-label:key2"] */
    apply(root) {
      root = root || document;
      const dir  = I18N.meta(cur).dir || 'ltr';
      const html = document.documentElement;
      html.setAttribute('lang', cur);
      html.setAttribute('dir', dir);
      if (document.body) document.body.setAttribute('dir', dir);

      root.querySelectorAll('[data-i18n]').forEach(el => {
        el.textContent = I18N.t(el.getAttribute('data-i18n'));
      });
      root.querySelectorAll('[data-i18n-attr]').forEach(el => {
        el.getAttribute('data-i18n-attr').split(',').forEach(pair => {
          const i = pair.indexOf(':');
          if (i < 0) return;
          const attr = pair.slice(0, i).trim();
          const key  = pair.slice(i + 1).trim();
          if (attr && key) el.setAttribute(attr, I18N.t(key));
        });
      });
    },
  };

  w.I18N = I18N;

  /* The saved language is written into the parser stream right after this script,
     so it loads (in order, before theme.js) without shipping every dictionary. */
  try {
    const saved = localStorage.getItem('copg-lang');
    if (saved && saved !== 'en' && availableMeta(saved) && document.readyState === 'loading')
      document.write('<script src="js/lang/' + saved + '.js"><\/script>');
  } catch (_) { /* no storage: English */ }
})(window);
