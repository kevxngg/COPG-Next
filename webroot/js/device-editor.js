/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   device-editor.js — Groups, chip choice and version check of the device editor
   modals.js owns the form (fields, load, validation, save). This file opens and
   closes its five groups, sums each one up in a line, fills the chip fields from a
   list and points out an Android version that contradicts the fingerprint.
   window.DeviceEditor = { reset(isNew), reveal(el), setOpen(group, open) } — the last two serve any .egroup
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const $e = id => document.getElementById(id);
  const val = id => $e(id).value.trim();
  const t = (k, vars) => Object.entries(vars || {}).reduce((s, [n, v]) => s.replace(`{${n}}`, v), I18N.t(k));
  const form = $e('deviceForm');
  const groups = [...form.querySelectorAll('.egroup')];

  function setOpen(group, open) {
    group.classList.toggle('is-open', open);
    group.querySelector('.egroup__body').hidden = !open;
    group.querySelector('.egroup__head').setAttribute('aria-expanded', String(open));
  }
  function reveal(el) {
    const group = el && el.closest('.egroup');
    if (group) setOpen(group, true);
  }

  const props = () => ({ MODEL: val('dfModel'), SOC_MODEL: val('dfSocModel') });
  function setText(id, text, warn) {
    const el = $e(id);
    el.textContent = text; el.hidden = !text;
    el.classList.toggle('is-warn', !!warn);
  }
  function sync() {
    const h = COPG.hardwareOf(props()), chip = COPG.chipName(props()), gpu = COPG.gpuShort(h.gpu);
    const conflict = !!(h.factory && val('dfSocModel') && h.factory !== h.chosen);

    setText('deSum_identity', [val('dfBrand'), val('dfModel')].filter(Boolean).join(' · ') || t('de_unset'));

    const pick = $e('dfChipText');
    pick.textContent = COPG.cpuShort(h.chosen) || val('dfSocModel') || t('de_unset');
    pick.classList.toggle('is-placeholder', !val('dfSocModel'));
    setText('deSum_chip', conflict ? t('de_chip_sum_bad') : [chip, gpu].filter(Boolean).join(' · ') || t('de_unset'), conflict);
    setText('dfChipNote', conflict ? t('de_chip_bad', { model: val('dfModel'), chip: COPG.cpuShort(h.factory) }) : gpu ? t('de_chip_gpu', { gpu }) : '', conflict);
    const useChip = $e('dfChipUse');
    useChip.hidden = !conflict; useChip.textContent = t('de_use', { what: COPG.cpuShort(h.factory) }); useChip.dataset.key = h.factory;

    const bad = COPG.androidMismatch(val('dfAndroid'), val('dfFingerprint'));
    setText('deSum_android', bad ? t('de_android_sum_bad') : val('dfAndroid') ? 'Android ' + val('dfAndroid') : t('de_android_keep'), !!bad);
    setText('dfAndroidNote', bad ? t('de_android_bad', { v: bad }) : '', true);
    const useVer = $e('dfAndroidUse');
    useVer.hidden = !bad; useVer.textContent = t('de_use', { what: 'Android ' + bad }); useVer.dataset.version = bad;

    const ids = [val('dfAndroidId') && 'Android ID', val('dfSerial') && t('dev_f_serial')].filter(Boolean);
    setText('deSum_ids', ids.join(' · ') || t('de_unset'));
  }
  function setChip(key) {
    const f = COPG.chipFields(key, val('dfBoard'));
    if (!f) return;
    $e('dfSocModel').value = f.SOC_MODEL; $e('dfSocMan').value = f.SOC_MANUFACTURER;
    if (f.BOARD) $e('dfBoard').value = f.BOARD;
    sync();
  }

  /* isNew: open what a new device must fill in; otherwise start with everything closed,
     except a group with something to fix. */
  function reset(isNew) {
    const must = ['identity', 'adv'];
    sync();
    groups.forEach(g => setOpen(g, isNew ? must.includes(g.dataset.group) : !!g.querySelector('.egroup__sum.is-warn')));
    form.querySelector('.edit-scroll').scrollTop = 0;
    // GPU names come from the module's own list the first time
    if (COPG.getGpuModels) COPG.getGpuModels().then(sync).catch(() => {});
  }

  groups.forEach(g => g.querySelector('.egroup__head').addEventListener('click', () => setOpen(g, !g.classList.contains('is-open'))));
  form.addEventListener('input', sync);
  form.addEventListener('click', e => { if (e.target.closest('.field__gen')) sync(); });
  $e('dfChip').addEventListener('click', () => CpuPicker.open(COPG.hardwareOf(props()).chosen, m => setChip(m.key), { only: COPG.chipKeys() }));
  $e('dfChipUse').addEventListener('click', e => setChip(e.currentTarget.dataset.key));
  $e('dfAndroidUse').addEventListener('click', e => {
    const a = $e('dfAndroid');
    a.value = e.currentTarget.dataset.version;
    a.dispatchEvent(new Event('input', { bubbles: true }));   // fills the SDK too
  });

  w.DeviceEditor = { reset, reveal, setOpen };
})(window);
