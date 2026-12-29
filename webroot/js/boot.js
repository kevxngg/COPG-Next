/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   boot.js — Startup orchestration (runs last)
   Loads COPG.json / list.json, reads real device/system info via the
   bridge, paints the UI, then asynchronously folds in the installed-app
   set (for "installed" badges + filter) once it resolves.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function () {
  // Boot asks for a repaint as each piece of data arrives (config, catalog, GPU names,
  // installed apps): they are coalesced into one paint per frame, and a paint with
  // nothing new is a cheap signature compare (library.js).
  function repaintLibrary() {
    if (typeof window.scheduleLibraryRepaint === 'function') { window.scheduleLibraryRepaint(); return; }
    if (typeof renderDevices === 'function')       renderDevices();
    if (typeof renderPackages === 'function')      renderPackages();
    if (typeof updateStats === 'function')         updateStats();
    if (typeof updatePreviewBanner === 'function') updatePreviewBanner();
  }

  function applySystemInfo(info) {
    if (!info) return;
    const si = State.sysInfo;
    si.androidVer = info.androidVer || si.androidVer;
    si.abi        = info.abi        || si.abi;
    si.kernel     = info.kernel     || si.kernel;
    si.zygisk     = info.zygiskLabel || si.zygisk;
    si.rootVersionLabel = info.rootVersionLabel || si.rootVersionLabel;
    si.rootVersion      = info.rootVersion || si.rootVersion;
    if (info.version)     { si.version = info.version; }
    if (info.versionCode) { si.versionCode = info.versionCode; }
    if (info.author)      { si.author = info.author; }
    if (info.description) { si.description = info.description; }
    if (info.rootEnv)     { State.rootEnv = info.rootEnv; }
    State.rootSecondary = info.secondary || [];
    if (typeof info.moduleActive === 'boolean') State.moduleActive = info.moduleActive;

    repaintLibrary();
    if (typeof populateSysInfo === 'function') populateSysInfo();
    if (typeof populateAbout === 'function')   populateAbout();
    if (typeof updateHeroStatus === 'function') updateHeroStatus();
    if (typeof updateHeroVersion === 'function') updateHeroVersion();
  }

  async function boot() {
    const log = (m, t) => { if (window.logEvent) logEvent(m, t); };
    log('Boot: ' + (window.COPG && COPG.hasBridge() ? 'bridge available' : 'no bridge (preview)'), 'info');
    try {
      if (window.COPG && typeof COPG.loadAll === 'function') {
        const res = await COPG.loadAll();
        // A settings file exists but could not be read: saving stays blocked (library banner + retry).
        if (res && res.unreadable && res.unreadable.length && window.showToast && window.I18N)
          showToast(I18N.t('cfg_unreadable').replace('{file}', res.unreadable.map(u => u.file).join(', ')));
      }
      if (window.COPG?.loadPackageCatalog) COPG.loadPackageCatalog().then(repaintLibrary);
      if (window.COPG?.getGpuModels) COPG.getGpuModels().then(repaintLibrary);   // GPU chip names
      log('Config loaded: ' + COPG.listDevices().length + ' devices, ' + COPG.listPackages().length + ' packages.', 'success');
    } catch (err) {
      console.error('COPG.loadAll failed:', err);
    }
    repaintLibrary();
    if (window.I18N && typeof I18N.apply === 'function') I18N.apply();

    if (window.PhoneInfo) PhoneInfo.start();

    // Real system/device info (bridge only; preview keeps placeholders).
    if (window.COPG && typeof COPG.getSystemInfo === 'function') {
      COPG.getSystemInfo().then(info => {
        applySystemInfo(info);
        if (info) log(`System: Android ${info.androidVer} · ${info.rootVersionLabel} · ${info.zygiskLabel} · kernel ${info.kernel}`, 'info');
      }).catch(() => {});
    }

    // Installed-app set → repaint Library so "installed" badges/filter appear.
    if (window.COPG && typeof COPG.getInstalledPackages === 'function') {
      COPG.getInstalledPackages().then(set => { repaintLibrary(); log('Installed apps indexed: ' + (set ? set.size : 0) + '.', 'info'); }).catch(() => {});
    }

    // Make any bottom-sheet (incl. injected modals) drag-to-dismiss.
    if (window.Gestures && typeof Gestures.init === 'function') Gestures.init();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
