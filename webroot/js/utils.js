/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   utils.js — DOM helpers, ripple, toast
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const $ = (sel, ctx = document) => ctx.querySelector(sel);

/* KsuWebUI insets stylesheet: loaded as media="print" so it never blocks the first
   paint (index.html); apply it as soon as it has arrived. */
(function enableInsets() {
  const link = document.getElementById('ksuInsets');
  if (!link) return;
  const on = () => { link.media = 'all'; };
  if (link.sheet) on();
  else { link.addEventListener('load', on, { once: true }); link.addEventListener('error', () => link.remove(), { once: true }); }
})();
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

/* ── Ripple ── */
function spawnRipple() { /* CSS :active supplies press feedback. */ }

function haptic(ms) {
  try { if (navigator.vibrate) navigator.vibrate(ms || 10); } catch (_) {}
}

/* Global light haptic on any primary tappable surface */
document.addEventListener('pointerdown', e => {
  if (e.target.closest('button, .nav-item, .device-card, .package-card, .setting-row, .sheet-option, .inner-tab, .fchip, .lib-sort, .add-pill, .seg__opt, .toggle, .app-row, .card-btn')) {
    haptic(8);
  }
}, { passive: true });

/* ── Dev log helper ──
   Safe everywhere: forwards to the in-app Console (js/console.js) when present,
   else falls back to native console. Use logEvent('msg','success'|'warn'|...).
   The Console gates info-level lines behind Settings → "Debug Logs". */
function logEvent(msg, type) {
  try {
    if (window.Log && Log[type === 'warn' ? 'warn' : (type || 'info')]) {
      Log[type === 'warn' ? 'warn' : (type || 'info')](msg);
      return;
    }
  } catch (_) {}
  try { (type === 'error' ? console.error : type === 'warn' ? console.warn : console.log)(msg); } catch (_) {}
}

/* ── Toast ── */
let _toastTimer = null;
function showToast(msg) {
  let t = document.querySelector('.toast:not(.snackbar)');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  const snack = document.querySelector('.snackbar.show');
  if (snack) { snack.classList.remove('show'); clearTimeout(_snackTimer); }
  t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ── Snackbar: a toast with one action (Undo, Relaunch…) ──
   Stays ~6 s, the action runs at most once, a new snackbar replaces the old one. */
let _snackTimer = null;
function showSnackbar(msg, actionLabel, onAction, ms) {
  let s = document.querySelector('.snackbar');
  if (!s) {
    s = document.createElement('div');
    s.className = 'toast snackbar';
    s.setAttribute('role', 'status');
    s.innerHTML = '<span class="snackbar__msg"></span><button type="button" class="snackbar__action"></button>';
    document.body.appendChild(s);
  }
  const old = document.querySelector('.toast:not(.snackbar)');
  if (old) old.classList.remove('show');
  s.querySelector('.snackbar__msg').textContent = msg;
  const btn = s.querySelector('.snackbar__action');
  const fresh = btn.cloneNode(false);           // drop the previous snackbar's handler
  fresh.textContent = actionLabel;
  btn.replaceWith(fresh);
  let used = false;
  fresh.addEventListener('click', () => {
    if (used) return; used = true;
    s.classList.remove('show'); clearTimeout(_snackTimer);
    try { onAction && onAction(); } catch (e) { console.warn('snackbar action:', e); }
  });
  s.classList.add('show');
  clearTimeout(_snackTimer);
  _snackTimer = setTimeout(() => s.classList.remove('show'), ms || 6000);
}
