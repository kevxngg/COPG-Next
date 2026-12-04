/* Retain each tab's layout/scroll position. Avoid inherited visibility,
   pointer-events or inert changes, which restyle every card in Android WebView. */
(function (w) {
  const tabOrder = new WeakMap();
  const focusable = 'a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]';

  function syncFocus() {
    for (const panel of document.querySelectorAll('.lib-panel')) {
      const active = panel.classList.contains('active');
      for (const el of panel.querySelectorAll(focusable)) {
        if (!active) {
          if (!tabOrder.has(el)) tabOrder.set(el, el.getAttribute('tabindex'));
          if (el.getAttribute('tabindex') !== '-1') el.setAttribute('tabindex', '-1');
        } else if (tabOrder.has(el)) {
          const original = tabOrder.get(el);
          if (original === null) el.removeAttribute('tabindex');
          else el.setAttribute('tabindex', original);
          tabOrder.delete(el);
        }
      }
    }
  }

  function activate(tabKey) {
    const tabs = [...document.querySelectorAll('.inner-tab')];
    const incoming = tabs.find(t => t.dataset.libTab === tabKey);
    for (const panel of document.querySelectorAll('.lib-panel')) {
      const active = panel.id === (tabKey === 'devices' ? 'libDevices' : 'libPackages');
      if (!active && panel.contains(document.activeElement)) incoming?.focus();
      // Chromium may make overflow containers tabbable even without controls.
      panel.setAttribute('tabindex', '-1');
      panel.classList.toggle('active', active);
      panel.setAttribute('aria-hidden', String(!active));
    }
    for (const tab of tabs) {
      const active = tab.dataset.libTab === tabKey;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
    syncFocus();
  }

  w.LibraryPanels = {activate, syncFocus};
})(window);
