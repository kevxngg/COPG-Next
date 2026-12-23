/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   home.js — Hero status, stats, system info, console
   (About now lives on the Settings page — see settings.js)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

/* ─── Hero status badge ─── */
function updateHeroStatus() {
  const active = State.moduleActive;
  const badge  = $('#heroBadge');
  if (!badge) return;
  const preview = !COPG.hasBridge();
  badge.className = `badge badge--${preview || active === null ? 'neutral' : active ? 'active' : 'inactive'}`;
  const label = preview ? I18N.t('status_preview') : active === null ? I18N.t('status_checking') : active ? I18N.t('status_active') : I18N.t('status_inactive');
  badge.innerHTML = `<span class="badge__dot"></span>${label}`;
  const envBadge = $('#envBadge');
  if (envBadge) {
    const extra = (State.rootSecondary && State.rootSecondary.length) ? ` +${State.rootSecondary.length}` : '';
    envBadge.textContent = State.rootEnv + extra;
    envBadge.title = (State.rootSecondary && State.rootSecondary.length)
      ? `${I18N.t('sys_root')}: ${State.rootEnv} · ${State.rootSecondary.map(r => r.name).join(', ')}`
      : `${I18N.t('sys_root')}: ${State.rootEnv}`;
  }
}

/* ─── Hero version badge next to the COPG logo (from module.prop) ─── */
function updateHeroVersion() {
  const v = State.sysInfo.version;
  const el = document.getElementById('heroVer');
  if (el && v) el.textContent = 'v' + v;
}

/* ─── Quick Stats ─── */
function updateStats() {
  // COPG.counts() is memoized per model revision: no full list rebuild on every repaint.
  const c = (typeof COPG !== 'undefined') ? (COPG.counts ? COPG.counts() : { devices: COPG.listDevices().length, packages: COPG.listPackages().length }) : null;
  const devCount = c ? c.devices : 0;
  const pkgCount = c ? c.packages : 0;
  const devEl = $('#statDevices');
  const pkgEl = $('#statPackages');
  if (devEl) devEl.textContent = devCount;
  if (pkgEl) pkgEl.textContent = pkgCount;
}

/* ─── System Info ─── */
function populateSysInfo() {
  const si = State.sysInfo;
  const map = {
    androidVer: si.androidVer,
    abiVal:     String(si.abi || '').split(',').map(x => x.trim()).filter(Boolean).join(', ') || si.abi,
    zygiskVal:  si.zygisk,
    rootVerVal: si.rootVersionLabel || State.rootEnv || '—',
    kernelVal:  si.kernel,
  };
  Object.entries(map).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) { el.textContent = val; el.title = val || ''; }
  });
}

/* ─── Console card → open the dev/debug console ─── */
function openConsole() {
  if (window.Console && typeof Console.open === 'function') Console.open();
  else showToast(I18N.t('toast_console'));
}
$('#consoleCard')?.addEventListener('click', openConsole);
$('#consoleCard')?.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openConsole(); }
});

/* ─── Entrance animation ─── */
updateHeroStatus();
updateStats();
populateSysInfo();
