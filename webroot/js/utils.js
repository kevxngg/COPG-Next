/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   utils.js — DOM helpers, ripple, toast
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const $ = (sel, ctx = document) => ctx.querySelector(sel);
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
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
