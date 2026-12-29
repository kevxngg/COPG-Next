/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   modals.js — Device & Package add/edit/delete modals
   Built as bottom-sheets (same visual family as theme/lang sheets).
   Data goes through COPG.* (js/copg-data.js); on save calls
   window.LibRefresh() (defined in library.js) to persist + re-render.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {

  /* ─── DOM scaffold: inject three sheets + reuse #sheetOverlay ─── */
  const mount = document.getElementById('modalRoot') || document.body;

  /* little info "ⓘ" used on the cpu/got toggle rows → tap for a plain explanation */
  const INFO_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;
  const WARN_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

  /* Per-app device tweak rows (refresh/DPI, telephony IDs, MACs, proxy, VPN, screenshots). */
  const TW_ROW = (id, label, info) =>
    `<label class="trow" id="pf${id}Row">
            <span class="trow__label"><span data-i18n="${label}"></span>
              <span class="trow__info" role="button" tabindex="0" data-info="${info}" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pf${id}"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>`;
  const TW_FIELD = (id, label, attrs, gen) =>
    `<label class="field"><span class="field__head"><span class="field__label" data-i18n="${label}"></span>${gen ? `<span class="field__gen" id="${id}Gen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span>` : ''}</span>
              <input class="field__input field__input--mono" id="${id}" type="text" autocapitalize="off" spellcheck="false" ${attrs} /></label>`;
  const RAM_CHOICES = [4, 6, 8, 12, 16, 24, 32], RAM_DEFAULT = '12';
  const SCALE_CHOICES = [['85', 'gs_high'], ['70', 'gs_mid'], ['50', 'gs_low']], SCALE_DEFAULT = '70';
  const TW_SUB = (id, fields) => `<div class="trow-sub trow-sub--stack" id="pf${id}Sub" style="display:none">${fields.join('')}</div>`;
  const TWEAK_ROWS = [
    TW_ROW('Sysfs', 'pkg_t_sysfs', 'sysfs'),
    TW_ROW('Scale', 'gs_title', 'scale'),
    TW_SUB('Scale', [`<div class="field"><input type="hidden" id="pfTwScale">` +
      `<div class="seg seg--three" id="pfTwScaleSeg" role="radiogroup" data-i18n-attr="aria-label:gs_title">` +
      SCALE_CHOICES.map(([n, key]) => `<button type="button" class="seg__opt" role="radio" aria-checked="false" data-scale="${n}"><span data-i18n="${key}"></span> ${n} %</button>`).join('') +
      '</div><span class="trow-sub__hint" id="pfScaleHint"></span></div>']),
    TW_ROW('Screen', 'pkg_t_screen', 'screen'),
    TW_SUB('Screen', [TW_FIELD('pfTwRefresh', 'tw_refresh', 'inputmode="numeric" maxlength="3" placeholder="120"'), TW_FIELD('pfTwDpi', 'tw_dpi', 'inputmode="numeric" maxlength="3" placeholder="480"')]),
    TW_ROW('Hdr', 'pkg_t_hdr', 'hdr'),
    TW_ROW('Ram', 'pkg_t_ram', 'ram'),
    // Module-styled choices, not a native number field: the value lives in a hidden input so
    // setTweaks/tweaksForm keep working unchanged.
    TW_SUB('Ram', [`<div class="field"><span class="field__label" data-i18n="tw_ram"></span><input type="hidden" id="pfTwRam">` +
      `<div class="seg seg--grid" id="pfTwRamSeg" role="radiogroup" data-i18n-attr="aria-label:tw_ram">` +
      RAM_CHOICES.map(n => `<button type="button" class="seg__opt" role="radio" aria-checked="false" data-ram="${n}">${n} GB</button>`).join('') + '</div></div>']),
    TW_ROW('Nothermal', 'pkg_t_nothermal', 'nothermal'),
    TW_ROW('Gamemode', 'pkg_t_gamemode', 'gamemode'),
    TW_ROW('Tel', 'pkg_t_tel', 'tel'),
    TW_SUB('Tel', [TW_FIELD('pfTwImei', 'tw_imei', 'inputmode="numeric" maxlength="17" placeholder="356938035643809"', true), TW_FIELD('pfTwImsi', 'tw_imsi', 'inputmode="numeric" maxlength="15" placeholder="214070123456789"'), TW_FIELD('pfTwIccid', 'tw_iccid', 'inputmode="numeric" maxlength="22" placeholder="8934071234567890123"')]),
    TW_ROW('Mac', 'pkg_t_mac', 'mac'),
    TW_SUB('Mac', [TW_FIELD('pfTwWifimac', 'tw_wifimac', 'maxlength="17" placeholder="02:1A:7D:3C:9E:41"', true), TW_FIELD('pfTwBtmac', 'tw_btmac', 'maxlength="17" placeholder="02:5B:C2:18:6F:A0"', true)]),
    TW_ROW('Proxy', 'pkg_t_proxy', 'proxy'),
    TW_SUB('Proxy', [TW_FIELD('pfTwProxy', 'tw_proxy', 'maxlength="259" placeholder="192.168.1.10:8080"')]),
    TW_ROW('Hidevpn', 'pkg_t_hidevpn', 'hidevpn'),
    TW_ROW('Allowss', 'pkg_t_allowss', 'allowss'),
  ].join('\n          ');

  /* One card per environment group (SIM / location / region): state chip,
     one-line summary and a chevron. Tapping opens only that group. */
  const ENV_CARD = (key, title, icon) =>
    `<button type="button" class="env-card" id="pfEnvCard_${key}" data-env="${key}">
      <span class="env-card__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span>
      <span class="env-card__body"><span class="env-card__title" data-i18n="${title}"></span><span class="env-card__sum" id="pfEnvSum_${key}"></span></span>
      <span class="env-card__state" id="pfEnvState_${key}"></span>
      <svg class="env-card__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>
    </button>`;

  mount.insertAdjacentHTML('beforeend', `
    <!-- DEVICE MODAL -->
    <div class="bottom-sheet sheet--form sheet--full" id="deviceModal" role="dialog" aria-modal="true">
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <span class="sheet-header__title" id="deviceModalTitle" data-i18n="dev_add_title">Add Device</span>
        <button class="sheet-header__close" data-close="deviceModal" aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <form class="form-body edit-form" id="deviceForm" autocomplete="off" novalidate>
        <div class="edit-scroll">
          <div class="egroups">
          <section class="egroup" data-group="identity">
            <button type="button" class="egroup__head" aria-expanded="false" aria-controls="deBody_identity">
              <span class="egroup__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg></span>
              <span class="egroup__text"><span class="egroup__title" data-i18n="de_identity">Identity</span><span class="egroup__sum" id="deSum_identity"></span></span>
              <svg class="egroup__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <div class="egroup__body" id="deBody_identity" hidden>
              <label class="field"><span class="field__label" data-i18n="dev_f_name">Device Name</span><input class="field__input" id="dfName" type="text" placeholder="Pixel 8 Pro" /></label>
              <div class="field-row"><label class="field"><span class="field__label" data-i18n="dev_f_brand">Brand</span><input class="field__input" id="dfBrand" type="text" placeholder="google" /></label><label class="field"><span class="field__label" data-i18n="dev_f_manufacturer">Manufacturer</span><input class="field__input" id="dfManufacturer" type="text" placeholder="Google" /></label></div>
              <label class="field"><span class="field__label" data-i18n="dev_f_model">Model</span><input class="field__input" id="dfModel" type="text" placeholder="Pixel 8 Pro" /></label>
              <div class="field-row"><label class="field"><span class="field__label">DEVICE</span><input class="field__input" id="dfDevice" type="text" placeholder="husky" /></label><label class="field"><span class="field__label">PRODUCT</span><input class="field__input" id="dfProduct" type="text" placeholder="husky_global" /></label></div>
            </div>
          </section>
          <section class="egroup" data-group="chip">
            <button type="button" class="egroup__head" aria-expanded="false" aria-controls="deBody_chip">
              <span class="egroup__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M9.5 3v4M14.5 3v4M9.5 17v4M14.5 17v4M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/></svg></span>
              <span class="egroup__text"><span class="egroup__title" data-i18n="de_chip">Chip and GPU</span><span class="egroup__sum" id="deSum_chip"></span></span>
              <svg class="egroup__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <div class="egroup__body" id="deBody_chip" hidden>
              <div class="field"><span class="field__label" id="dfChipLabel" data-i18n="hw_cpu">Processor</span><button type="button" class="field__input field__picker" id="dfChip" aria-labelledby="dfChipLabel dfChipText"><span class="field__picker-text" id="dfChipText"></span><svg class="field__picker-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg></button></div>
              <p class="egroup__note" id="dfChipNote" aria-live="polite" hidden></p>
              <button type="button" class="btn btn--secondary egroup__fix" id="dfChipUse" hidden></button>
              <div class="field-row"><label class="field"><span class="field__label" data-i18n="dev_f_board">Board</span><input class="field__input field__input--mono" id="dfBoard" type="text" placeholder="sm8650" autocapitalize="off" autocorrect="off" spellcheck="false" /></label><label class="field"><span class="field__label" data-i18n="dev_f_hardware">Hardware</span><input class="field__input field__input--mono" id="dfHardware" type="text" placeholder="qcom" autocapitalize="off" autocorrect="off" spellcheck="false" /></label></div>
            </div>
          </section>
          <section class="egroup" data-group="android">
            <button type="button" class="egroup__head" aria-expanded="false" aria-controls="deBody_android">
              <span class="egroup__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17a7 7 0 0 1 14 0z"/><path d="m8 10-2-3M16 10l2-3M9.5 14v.01M14.5 14v.01"/></svg></span>
              <span class="egroup__text"><span class="egroup__title" >Android</span><span class="egroup__sum" id="deSum_android"></span></span>
              <svg class="egroup__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <div class="egroup__body" id="deBody_android" hidden>
              <div class="field-row"><label class="field"><span class="field__head"><span class="field__label" data-i18n="dev_f_android">Android Version</span></span><input class="field__input" id="dfAndroid" type="text" inputmode="decimal" placeholder="15" /></label><label class="field"><span class="field__head"><span class="field__label" data-i18n="dev_f_sdk">SDK Int</span><span class="field__warn" id="dfSdkWarn" role="button" tabindex="0" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${WARN_SVG}</span></span><input class="field__input" id="dfSdk" type="text" inputmode="numeric" placeholder="35" /></label></div>
              <p class="egroup__note" id="dfAndroidNote" aria-live="polite" hidden></p>
              <button type="button" class="btn btn--secondary egroup__fix" id="dfAndroidUse" hidden></button>
            </div>
          </section>
          <section class="egroup" data-group="ids">
            <button type="button" class="egroup__head" aria-expanded="false" aria-controls="deBody_ids">
              <span class="egroup__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 7 20M17 4l-2 16M4 9h16M3.5 15h16"/></svg></span>
              <span class="egroup__text"><span class="egroup__title" data-i18n="de_ids">Identifiers</span><span class="egroup__sum" id="deSum_ids"></span></span>
              <svg class="egroup__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <div class="egroup__body" id="deBody_ids" hidden>
              <label class="field"><span class="field__head"><span class="field__label" data-i18n="dev_f_androidid">Android ID</span><span class="field__opt" data-i18n="opt_optional">(optional)</span><span class="field__warn field__warn--inline" id="dfAndroidIdInfo" role="button" tabindex="0" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${WARN_SVG}</span><span class="field__gen" id="dfAndroidIdGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span><input class="field__input field__input--mono" id="dfAndroidId" type="text" maxlength="16" inputmode="latin" placeholder="a1b2c3d4e5f60718" autocapitalize="off" autocorrect="off" spellcheck="false" /></label>
              <label class="field"><span class="field__head"><span class="field__label" data-i18n="dev_f_serial">Serial Number</span><span class="field__opt" data-i18n="opt_optional">(optional)</span><span class="field__gen" id="dfSerialGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span><input class="field__input field__input--mono" id="dfSerial" type="text" maxlength="24" placeholder="1A2B3C4D" /></label>
            </div>
          </section>
          <section class="egroup" data-group="adv">
            <button type="button" class="egroup__head" aria-expanded="false" aria-controls="deBody_adv">
              <span class="egroup__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></span>
              <span class="egroup__text"><span class="egroup__title" data-i18n="de_adv">Advanced</span><span class="egroup__sum" id="deSum_adv" data-i18n="de_adv_sum">Fingerprint and other data</span></span>
              <svg class="egroup__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <div class="egroup__body" id="deBody_adv" hidden>
              <button type="button" class="egroup__help" id="dfAdvInfo" data-i18n="info_aria">What's this?</button>
              <label class="field"><span class="field__label" data-i18n="dev_f_fingerprint">Fingerprint</span><input class="field__input field__input--mono" id="dfFingerprint" type="text" placeholder="google/husky/husky:15/AP3A.240617.008/12345678:user/release-keys" /></label>
              <div class="field-row"><label class="field"><span class="field__label" data-i18n="dev_f_buildid">Build ID</span><input class="field__input field__input--mono" id="dfId" type="text" placeholder="AP3A.240617.008" autocapitalize="off" autocorrect="off" spellcheck="false" /></label><label class="field"><span class="field__label" data-i18n="dev_f_display">Display ID</span><input class="field__input field__input--mono" id="dfDisplay" type="text" placeholder="AP3A.240617.008" autocapitalize="off" autocorrect="off" spellcheck="false" /></label></div>
              <div class="field-row"><label class="field"><span class="field__head"><span class="field__label" data-i18n="dev_f_incremental">Incremental</span><span class="field__gen" id="dfIncrementalGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span><input class="field__input field__input--mono" id="dfIncremental" type="text" placeholder="20250910.230227" autocapitalize="off" autocorrect="off" spellcheck="false" /></label><label class="field"><span class="field__head"><span class="field__label" data-i18n="dev_f_secpatch">Security Patch</span><span class="field__gen" id="dfSecPatchGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span><input class="field__input field__input--mono" id="dfSecPatch" type="text" placeholder="2025-09-05" autocapitalize="off" autocorrect="off" spellcheck="false" /></label></div>
              <div class="field-row"><label class="field"><span class="field__label" data-i18n="dev_f_bootloader">Bootloader</span><input class="field__input field__input--mono" id="dfBootloader" type="text" placeholder="unknown" autocapitalize="off" autocorrect="off" spellcheck="false" /></label><label class="field"><span class="field__label" data-i18n="dev_f_tags">Build Tags</span><input class="field__input field__input--mono" id="dfTags" type="text" placeholder="release-keys" autocapitalize="off" autocorrect="off" spellcheck="false" /></label></div>
              <div class="field-row"><label class="field"><span class="field__label" data-i18n="dev_f_btype">Build Type</span><input class="field__input field__input--mono" id="dfType" type="text" placeholder="user" autocapitalize="off" autocorrect="off" spellcheck="false" /></label><label class="field"><span class="field__label" data-i18n="dev_f_codename">Codename</span><input class="field__input field__input--mono" id="dfCodename" type="text" placeholder="REL" autocapitalize="off" autocorrect="off" spellcheck="false" /></label></div>
              <div class="field-row"><label class="field"><span class="field__label" data-i18n="dev_f_socman">SOC Manufacturer</span><input class="field__input field__input--mono" id="dfSocMan" type="text" placeholder="Qualcomm" autocapitalize="off" autocorrect="off" spellcheck="false" /></label><label class="field"><span class="field__label" data-i18n="dev_f_socmodel">SOC Model</span><input class="field__input field__input--mono" id="dfSocModel" type="text" placeholder="SM8650" autocapitalize="off" autocorrect="off" spellcheck="false" /></label></div>
              <div class="field-row"><label class="field"><span class="field__label">BASE_OS</span><input class="field__input" id="dfBaseOs" type="text" /></label><label class="field"><span class="field__label">RADIO</span><input class="field__input" id="dfRadio" type="text" /></label></div>
              <div class="field-row"><label class="field"><span class="field__label">SKU</span><input class="field__input" id="dfSku" type="text" /></label><label class="field"><span class="field__label">ODM_SKU</span><input class="field__input" id="dfOdmSku" type="text" /></label></div>
              <label class="field"><span class="field__label" data-i18n="custom_props">Custom properties</span><textarea class="field__input field__input--mono" id="dfProps" rows="4" maxlength="10000" style="height:auto;min-height:110px" placeholder="ro.product.board=example" spellcheck="false"></textarea><span class="field__opt" data-i18n="custom_props_help">One existing key=value per line; applied only with COW enabled.</span></label>
            </div>
          </section>
          </div>
        </div>
        <div class="edit-bar">
          <div class="form-error" id="dfError" hidden></div>
          <div class="form-buttons">
            <button type="button" class="btn btn--ghost" data-close="deviceModal" data-i18n="btn_cancel">Cancel</button>
            <button type="submit" class="btn btn--primary" data-i18n="btn_save">Save</button>
          </div>
        </div>
      </form>
    </div>

    <!-- PACKAGE MODAL -->
    <div class="bottom-sheet sheet--form sheet--full" id="packageModal" role="dialog" aria-modal="true">
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <span class="sheet-header__title" id="packageModalTitle" data-i18n="pkg_add_title">Add Package</span>
        <button class="sheet-header__close" data-close="packageModal" aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <form class="form-body edit-form" id="packageForm" autocomplete="off" novalidate>
        <div class="edit-scroll">
        <div class="egroups">
          <section class="egroup" data-group="app">
            <button type="button" class="egroup__head" aria-expanded="false" aria-controls="pkBody_app">
              <span class="egroup__icon pk-icon" id="pkAppIcon"></span>
              <span class="egroup__text"><span class="egroup__title" id="pkAppName"></span><span class="egroup__sum" id="pkAppId"></span></span>
              <svg class="egroup__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <div class="egroup__body" id="pkBody_app" hidden>
        <label class="field"><span class="field__label" data-i18n="pkg_f_package">Package Name</span>
          <div class="field-with-btn">
            <input class="field__input field__input--mono" id="pfPackage" type="text" required placeholder="com.example.app" />
            <button type="button" class="field-pick-btn" id="pfPickBtn" data-i18n-attr="aria-label:pick_from_installed" aria-label="Pick from installed apps">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="2.2" fill="currentColor" stroke="none"/><rect x="14" y="3" width="7" height="7" rx="2.2"/><rect x="3" y="14" width="7" height="7" rx="2.2"/><rect x="14" y="14" width="7" height="7" rx="2.2"/></svg>
            </button>
          </div></label>
        <label class="field"><span class="field__label" data-i18n="pkg_f_name">Display Name</span>
          <input class="field__input" id="pfName" type="text" placeholder="My Game" /></label>

        <div class="field"><span class="field__label" data-i18n="pkg_f_type">Type</span>
          <div class="seg" id="pfType">
            <button type="button" class="seg__opt active" data-type="device"   data-i18n="pkgtype_device">Device</button>
            <button type="button" class="seg__opt"        data-type="cpu_only"  data-i18n="pkgtype_cpu_only">CPU Only</button>
            <button type="button" class="seg__opt"        data-type="blocked"   data-i18n="pkgtype_blocked">Blocked</button>
          </div>
        </div>
            </div>
          </section>
        </div>

        <div class="field pk-device" id="pfDeviceField"><span class="pk-label" id="pkDeviceLabel" data-i18n="pk_looks">Games see</span>
          <div class="egroups"><button type="button" class="egroup__head" id="pfDevice" aria-labelledby="pkDeviceLabel pfDeviceText pkDeviceChip">
            <span class="pk-photo" id="pkDevicePhoto" data-key="?"></span>
            <span class="egroup__text"><span class="egroup__title is-placeholder" id="pfDeviceText" data-i18n="pkg_pick_device">Choose a device…</span><span class="egroup__sum" id="pkDeviceChip"></span></span>
            <svg class="egroup__chev pk-next" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18"/></svg>
          </button></div></div>

        <div class="toggles" id="pfToggles">
          <div class="pk-label" id="pfSpoofHead" data-i18n="pk_options">Options</div>
          <label class="trow" id="pfWithCpuRow">
            <span class="trow__label"><span data-i18n="pkg_t_withcpu">With CPU Spoofing</span>
              <span class="trow__info" role="button" tabindex="0" data-info="withcpu" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfWithCpu"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <div class="trow-sub" id="pfCpuRow" style="display:none">
            <span class="trow-sub__label" data-i18n="pkg_cpu_model">CPU Model</span>
            <button type="button" class="field__input field__picker" id="pfCpuModel" data-i18n-attr="aria-label:pkg_cpu_model" aria-label="CPU Model">
              <span class="field__picker-text" id="pfCpuModelText" data-i18n="pkg_cpu_default">Qualcomm Snapdragon 8 Elite</span>
              <svg class="field__picker-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </button></div>
          <label class="trow" id="pfGpuRow">
            <span class="trow__label"><span data-i18n="pkg_t_gpu">GPU Spoof</span>
              <span class="trow__info" role="button" tabindex="0" data-info="gpu" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfGpu"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <div class="trow-sub" id="pfGpuSub" style="display:none">
            <span class="trow-sub__label" data-i18n="pkg_gpu_model">GPU model</span>
            <button type="button" class="field__input field__picker" id="pfGpuModel" data-i18n-attr="aria-label:pkg_gpu_model" aria-label="GPU model">
              <span class="field__picker-text" id="pfGpuModelText"></span>
              <svg class="field__picker-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <span class="trow-sub__hint" id="pfGpuHint"></span></div>
          ${TWEAK_ROWS}
          <label class="trow" id="pfBlockRow">
            <span class="trow__label"><span data-i18n="pkg_t_block">Block CPU</span>
              <span class="trow__info" role="button" tabindex="0" data-info="block" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfBlock"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <label class="trow" id="pfCowRow">
            <span class="trow__label"><span data-i18n="pkg_t_cow">COW Prop Spoof</span>
              <span class="trow__info" role="button" tabindex="0" data-info="cow" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfCow"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <label class="trow" id="pfAidRow">
            <span class="trow__label"><span data-i18n="pkg_t_aid">Spoof Android ID</span>
              <span class="trow__info" id="pfAidInfo" role="button" tabindex="0" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfAid"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <div class="trow-sub trow-sub--stack" id="pfAidExactField"><label class="field"><span class="field__head"><span class="field__label" data-i18n="aid_exact">Exact Android ID</span><span class="field__gen" id="pfAidExactGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span>
            <input class="field__input field__input--mono" id="pfAidExact" maxlength="16" type="text" placeholder="0123456789abcdef" autocapitalize="off" spellcheck="false" />
            <span class="field__opt" data-i18n="aid_exact_help">16 hex digits; leave blank to derive from the device seed. Takes effect only when the toggle is on.</span></label></div>
          <label class="trow" id="pfBootidRow">
            <span class="trow__label"><span data-i18n="pkg_t_bootid">Spoof Boot ID</span>
              <span class="trow__info" role="button" tabindex="0" data-info="bootid" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfBootid"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <div class="trow-sub trow-sub--stack" id="pfBootidSub" style="display:none">
            <div class="seg seg--small" id="pfBootidMode">
              <button type="button" class="seg__opt active" data-mode="stable" data-i18n="bootid_stable">Stable</button>
              <button type="button" class="seg__opt" data-mode="churn" data-i18n="bootid_churn">New each start</button>
              <button type="button" class="seg__opt" data-mode="fixed" data-i18n="bootid_fixed">Fixed</button>
            </div>
            <label class="field" id="pfBootidField" style="display:none"><span class="field__head"><span class="field__label">Boot ID</span><span class="field__gen" id="pfBootidGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span>
              <input class="field__input field__input--mono" id="pfBootidValue" maxlength="36" type="text" placeholder="0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9" autocapitalize="off" spellcheck="false" /></label>
          </div>
          <label class="trow" id="pfHidedevRow">
            <span class="trow__label"><span data-i18n="pkg_t_hidedev">Hide Developer Options</span>
              <span class="trow__info" role="button" tabindex="0" data-info="hidedev" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfHidedev"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <label class="trow" id="pfMockRow">
            <span class="trow__label"><span data-i18n="pkg_t_mock">Mock Location Hide</span>
              <span class="trow__info" role="button" tabindex="0" data-info="mock" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfMock"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <label class="trow" id="pfGsfRow">
            <span class="trow__label"><span data-i18n="pkg_t_gsf">GSF ID Spoof</span>
              <span class="trow__info" role="button" tabindex="0" data-info="gsf" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfGsf"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <div class="trow-sub trow-sub--stack" id="pfGsfSub" style="display:none">
            <label class="field"><span class="field__head"><span class="field__label" data-i18n="gsf_value_label"></span><span class="field__gen" id="pfGsfGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span>
              <input class="field__input field__input--mono" id="pfGsfValue" maxlength="19" type="text" placeholder="3812345678901234567" autocapitalize="off" spellcheck="false" />
              <span class="field__opt" data-i18n="ids_blank_derive"></span></label>
          </div>
          <label class="trow" id="pfGaidRow">
            <span class="trow__label"><span data-i18n="pkg_t_gaid">Spoof Advertising ID</span>
              <span class="trow__info" role="button" tabindex="0" data-info="gaid" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfGaid"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <div class="trow-sub trow-sub--stack" id="pfGaidSub" style="display:none">
            <label class="field"><span class="field__head"><span class="field__label" data-i18n="gaid_value_label"></span><span class="field__gen" id="pfGaidGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span>
              <input class="field__input field__input--mono" id="pfGaidValue" maxlength="36" type="text" placeholder="38400000-8cf0-41bd-b23e-10b96e40000d" autocapitalize="off" spellcheck="false" />
              <span class="field__opt" data-i18n="ids_blank_derive"></span></label>
          </div>
          <label class="trow" id="pfCellRow">
            <span class="trow__label"><span data-i18n="pkg_t_cell">Cell Tower Spoof</span>
              <span class="trow__info" role="button" tabindex="0" data-info="cell" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfCell"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <div class="trow-sub trow-sub--stack" id="pfCellSub" style="display:none">
            <div class="field-pair">
              <label class="field"><span class="field__head"><span class="field__label" data-i18n="cell_lac"></span></span>
                <input class="field__input field__input--mono" id="pfCellLac" maxlength="8" type="text" inputmode="numeric" placeholder="12345" autocapitalize="off" spellcheck="false" /></label>
              <label class="field"><span class="field__head"><span class="field__label" data-i18n="cell_ci"></span></span>
                <input class="field__input field__input--mono" id="pfCellCi" maxlength="11" type="text" inputmode="numeric" placeholder="123456789" autocapitalize="off" spellcheck="false" /></label>
            </div>
            <div class="field-pair">
              <label class="field"><span class="field__head"><span class="field__label" data-i18n="cell_mcc"></span></span>
                <input class="field__input field__input--mono" id="pfCellMcc" maxlength="3" type="text" inputmode="numeric" placeholder="" autocapitalize="off" spellcheck="false" /></label>
              <label class="field"><span class="field__head"><span class="field__label" data-i18n="cell_mnc"></span></span>
                <input class="field__input field__input--mono" id="pfCellMnc" maxlength="3" type="text" inputmode="numeric" placeholder="" autocapitalize="off" spellcheck="false" /></label>
            </div>
            <span class="field__opt" data-i18n="cell_help"></span>
          </div>
          <label class="trow" id="pfPlaysrcRow">
            <span class="trow__label"><span data-i18n="pkg_t_playsrc">Fake Play Install Source</span>
              <span class="trow__info" role="button" tabindex="0" data-info="playsrc" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfPlaysrc"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <label class="trow" id="pfDrmRow">
            <span class="trow__label"><span data-i18n="pkg_t_drm">Widevine Spoof</span>
              <span class="trow__info" role="button" tabindex="0" data-info="drm" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfDrm"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <div class="trow-sub trow-sub--stack" id="pfDrmSub" style="display:none">
            <span class="field__label" data-i18n="drm_level"></span>
            <div class="seg seg--small" id="pfDrmLevel">
              <button type="button" class="seg__opt active" data-level="L1">L1</button>
              <button type="button" class="seg__opt" data-level="L2">L2</button>
              <button type="button" class="seg__opt" data-level="L3">L3</button>
            </div>
              <label class="field"><span class="field__head"><span class="field__label" data-i18n="drm_id_label"></span><span class="field__gen" id="pfDrmIdGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span>
                <input class="field__input field__input--mono" id="pfDrmId" maxlength="128" type="text" placeholder="0123456789abcdef…" autocapitalize="off" spellcheck="false" /></label>
              <label class="field"><span class="field__head"><span class="field__label" data-i18n="drm_sys_label"></span><span class="field__gen" id="pfDrmSysGen" role="button" tabindex="0" data-i18n="serial_gen">Generate</span></span>
                <input class="field__input field__input--mono" id="pfDrmSys" maxlength="10" type="text" inputmode="numeric" placeholder="12345" autocapitalize="off" spellcheck="false" /></label>
            <span class="field__opt" data-i18n="drm_help"></span>
          </div>

          <div class="toggles__head has-divider" id="pfTweakHead" data-i18n="pkg_sec_tweaks">Tweaks</div>
          <label class="trow" id="pfDndRow">
            <span class="trow__label"><span data-i18n="pkg_t_dnd">Do Not Disturb</span>
              <span class="trow__info" role="button" tabindex="0" data-info="dnd" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfDnd"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <label class="trow" id="pfDabRow">
            <span class="trow__label"><span data-i18n="pkg_t_dab">Disable Auto-Brightness</span>
              <span class="trow__info" role="button" tabindex="0" data-info="dab" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfDab"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <label class="trow" id="pfKsoRow">
            <span class="trow__label"><span data-i18n="pkg_t_kso">Keep Screen On</span>
              <span class="trow__info" role="button" tabindex="0" data-info="kso" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfKso"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
          <label class="trow" id="pfNologRow">
            <span class="trow__label"><span data-i18n="pkg_t_nolog">Disable Logging</span>
              <span class="trow__info" role="button" tabindex="0" data-info="nolog" data-i18n-attr="aria-label:info_aria" aria-label="What's this?">${INFO_SVG}</span></span>
            <span class="toggle"><input type="checkbox" id="pfNolog"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>
        </div>

        <div class="env-cards" id="pfEnvCards">
          <div class="env-cards__head"><span class="pk-label" data-i18n="env_cards_head">SIM, location and region</span><span class="env-cards__note" data-i18n="env_cards_note">Android 12+ · saved separately</span></div>
          <div class="egroups">${ENV_CARD('sim', 'env_sim', '<rect x="5" y="2" width="14" height="20" rx="2.5"/><path d="M9 11h6v6H9z"/>')}
          ${ENV_CARD('location', 'env_location', '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>')}
          ${ENV_CARD('region', 'env_region', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>')}</div>
        </div>

        </div>
        <div class="edit-bar">
          <div class="form-error" id="pfError" hidden></div>
          <div class="form-buttons">
            <button type="button" class="btn btn--ghost" data-close="packageModal" data-i18n="btn_cancel">Cancel</button>
            <button type="submit" class="btn btn--primary" data-i18n="btn_save">Save</button>
          </div>
        </div>
      </form>
    </div>

    <!-- CONFIRM DELETE -->
    <div class="bottom-sheet sheet--confirm" id="confirmModal" role="dialog" aria-modal="true">
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <span class="sheet-header__title" id="confirmTitle">Delete</span>
      </div>
      <div class="sheet-body">
        <p class="confirm-msg" id="confirmMsg"></p>
        <a class="confirm-link" id="confirmLink" target="_blank" rel="noopener noreferrer" hidden></a>
        <div class="form-buttons">
          <button type="button" class="btn btn--ghost" id="confirmCancel" data-close="confirmModal" data-i18n="btn_cancel">Cancel</button>
          <button type="button" class="btn btn--danger" id="confirmOk" data-i18n="btn_delete">Delete</button>
        </div>
      </div>
    </div>
  `);

  const $m = s => document.querySelector(s);
  const overlay = () => document.getElementById('sheetOverlay');

  // Clearing any inline transform/transition is essential: a drag-to-dismiss
  // gesture (gestures.js) leaves an inline `transform:translateY()` that BEATS
  // the `.bottom-sheet.open` rule, so a sheet could otherwise never visually
  // reopen after being dragged (no error, no log — just "nothing happens").
  function clearDrag(el) { if (el) { el.style.transition = ''; el.style.transform = ''; } }

  function openModal(id) {
    overlay()?.classList.add('visible');
    const sheet = document.getElementById(id);
    clearDrag(sheet);
    requestAnimationFrame(() => sheet?.classList.add('open'));
  }
  function closeModal(id) {
    const sheet = document.getElementById(id);
    sheet?.classList.remove('open');
    clearDrag(sheet);
    if (![...document.querySelectorAll('.bottom-sheet.open')].length) overlay()?.classList.remove('visible');
  }
  function closeAll() {
    document.querySelectorAll('.bottom-sheet').forEach(s => { s.classList.remove('open'); clearDrag(s); });
    overlay()?.classList.remove('visible');
  }

  /* After saving: back to the device page when the form was opened from it. */
  function closeForm(id) {
    if (document.getElementById('devicePage')?.classList.contains('open')) closeModal(id); else closeAll();
  }

  // close buttons + overlay
  document.querySelectorAll('[data-close]').forEach(b =>
    b.addEventListener('click', () => closeModal(b.dataset.close)));
  overlay()?.addEventListener('click', closeAll);

  /* Save failures are shown inside the sheet (which stays open) and as a toast. */
  function showFormError(sel, msg) {
    const box = $m(sel); if (!box) return;
    box.textContent = msg || ''; box.hidden = !msg;
    if (msg) { showToast(msg); box.scrollIntoView({ block: 'nearest' }); }
  }
  const saveErrorText = err => w.LibSaveErrorText ? w.LibSaveErrorText(err) : String((err && err.message) || err);
  /* Busy state for a form's submit button so a double tap cannot save twice. */
  function setSubmitting(form, on) {
    const b = form.querySelector('button[type="submit"]'); if (b) b.disabled = !!on;
    form.dataset.saving = on ? '1' : '';
  }

  /* field error helpers */
  function clearErrors(form) {
    form.querySelectorAll('.field--error').forEach(f => f.classList.remove('field--error'));
    form.querySelectorAll('.field-msg').forEach(m => m.remove());
  }
  function markError(inputEl, msg) {
    const field = inputEl.closest('.field') || inputEl.parentNode;
    field.classList.add('field--error');
    const span = document.createElement('span');
    span.className = 'field-msg';
    span.textContent = msg;
    field.appendChild(span);
    if (w.DeviceEditor) DeviceEditor.reveal(field);   // a closed group must not hide the reason
    if (field.closest('form')?.querySelector('.field--error') === field) field.scrollIntoView({ block: 'center' });
  }
  function clearFieldError(inputEl) {
    const field = inputEl.closest('.field') || inputEl.parentNode;
    if (!field) return;
    field.classList.remove('field--error');
    field.querySelectorAll('.field-msg').forEach(m => m.remove());
  }

  /* ════════════ DEVICE MODAL ════════════ */
  let editingDeviceKey = null;

  /* Optional extra Build.* / Build$VERSION.* fields — [inputId, COPG.json key].
     Order/keys mirror EXTRA_BUILD_FIELDS in spoof_module.cpp. */
  const ADV_FIELDS = [
    ['dfBoard','BOARD'], ['dfHardware','HARDWARE'], ['dfId','ID'], ['dfDisplay','DISPLAY'],
    ['dfBootloader','BOOTLOADER'], ['dfTags','TAGS'], ['dfType','TYPE'],
    ['dfIncremental','INCREMENTAL'], ['dfSecPatch','SECURITY_PATCH'], ['dfCodename','CODENAME'],
    ['dfSocMan','SOC_MANUFACTURER'], ['dfSocModel','SOC_MODEL'],
    ['dfBaseOs','BASE_OS'], ['dfRadio','RADIO'], ['dfSku','SKU'], ['dfOdmSku','ODM_SKU'],
  ];
  function advValues() {
    const o = {};
    ADV_FIELDS.forEach(([id, key]) => { o[key] = $m('#' + id).value; });
    return o;
  }
  function wireAdvInfo() {
    const w = $m('#dfAdvInfo');
    if (!w) return;
    const open = e => { if (e) { e.preventDefault(); e.stopPropagation(); }
      info({ title: I18N.t('info_adv_title'), message: I18N.t('info_adv_msg') }); };
    w.addEventListener('click', open);
    w.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(e); });
  }

  /* ─── Generators for the synthesizable advanced fields ─── */
  const _p2 = n => String(n).padStart(2, '0');
  function _randRecentDate() {                      // random instant within ~last 6 months
    const back = Math.floor(Math.random() * 180) * 86400000 + Math.floor(Math.random() * 86400000);
    return new Date(Date.now() - back);
  }
  function genSecPatch() {                          // YYYY-MM-05 (patch level, day is conventionally 01/05)
    const d = _randRecentDate();
    return `${d.getUTCFullYear()}-${_p2(d.getUTCMonth() + 1)}-05`;
  }
  function genIncremental() {                       // YYYYMMDD.HHMMSS — matches the build-number style in fingerprints
    const d = _randRecentDate();
    return `${d.getUTCFullYear()}${_p2(d.getUTCMonth() + 1)}${_p2(d.getUTCDate())}.${_p2(d.getUTCHours())}${_p2(d.getUTCMinutes())}${_p2(d.getUTCSeconds())}`;
  }
  /* Generic Generate-button wiring (non-labelable span → never steals the row tap). */
  function wireGen(btnId, inputId, genFn) {
    const g = $m('#' + btnId), s = $m('#' + inputId);
    if (!g || !s) return;
    const gen = e => { if (e) { e.preventDefault(); e.stopPropagation(); } s.value = genFn(); flash(s); };
    g.addEventListener('click', gen);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') gen(e); });
  }

  function openDevice(deviceKey) {
    const form = $m('#deviceForm');
    clearErrors(form);
    showFormError('#dfError', '');
    editingDeviceKey = deviceKey || null;
    const shown = deviceKey && COPG.listDevices().find(d => d.key === deviceKey);
    $m('#deviceModalTitle').textContent = shown ? I18N.t('de_title').replace('{name}', () => shown.name) : I18N.t('dev_add_title');

    if (deviceKey) {
      const d = COPG.config[deviceKey] || {};
      $m('#dfName').value = d.NAME || d.DEVICE || '';
      $m('#dfBrand').value = d.BRAND || '';
      $m('#dfModel').value = d.MODEL || '';
      $m('#dfDevice').value=d.DEVICE||'';$m('#dfProduct').value=d.PRODUCT||'';
      $m('#dfProps').value=Object.entries(d.PROPS||{}).map(([k,v])=>k+'='+v).join('\n');
      $m('#dfManufacturer').value = d.MANUFACTURER || '';
      $m('#dfFingerprint').value = d.FINGERPRINT || '';
      $m('#dfAndroid').value = d.ANDROID_VERSION || '';
      $m('#dfSdk').value = d.SDK_INT || '';
      $m('#dfSerial').value = d.SERIAL || '';
      $m('#dfAndroidId').value = d.ANDROID_ID || '';
      ADV_FIELDS.forEach(([id, key]) => { $m('#' + id).value = d[key] || ''; });
    } else {
      form.reset();
      ADV_FIELDS.forEach(([id]) => { $m('#' + id).value = ''; });
    }
    DeviceEditor.reset(!deviceKey);
    openModal('deviceModal');
  }

  /* SDK is derived from + LOCKED to the Android version: typing 16 → 36,
     clearing/unknown Android → SDK clears too (prevents stale-SDK mistakes). */
  function wireAndroidSdk() {
    const a = $m('#dfAndroid'), s = $m('#dfSdk');
    if (!a || !s) return;
    // SDK auto-fills from a known Android version for convenience, but stays
    // editable: an unknown/future version (not in the map) leaves SDK alone so
    // you can type it by hand — no need to update the module for a new Android.
    const sync = () => {
      const v = a.value.trim();
      const sug = v ? COPG.sdkFromAndroid(v) : null;
      if (sug != null && String(sug) !== s.value) { s.value = String(sug); flash(s); }
    };
    a.addEventListener('input', sync);
  }
  // Random plausible serial (uppercase alphanumeric) — typing 24 chars by hand is painful.
  function genSerial(n = 16) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let out = '';
    try {
      const buf = new Uint32Array(n);
      crypto.getRandomValues(buf);
      for (let i = 0; i < n; i++) out += chars[buf[i] % chars.length];
    } catch (_) {
      for (let i = 0; i < n; i++) out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }
  function wireSerialGen() {
    const g = $m('#dfSerialGen'), s = $m('#dfSerial');
    if (!g || !s) return;
    const gen = e => { if (e) { e.preventDefault(); e.stopPropagation(); } s.value = genSerial(); flash(s); };
    g.addEventListener('click', gen);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') gen(e); });
  }
  // ANDROID_ID is exactly 16 lowercase hex chars (a 64-bit value).
  function genAndroidId() {
    const hex = '0123456789abcdef';
    let out = '';
    try {
      const buf = new Uint32Array(16);
      crypto.getRandomValues(buf);
      for (let i = 0; i < 16; i++) out += hex[buf[i] % 16];
    } catch (_) {
      for (let i = 0; i < 16; i++) out += hex[Math.floor(Math.random() * 16)];
    }
    return out;
  }
  function wireAndroidIdGen() {
    const g = $m('#dfAndroidIdGen'), s = $m('#dfAndroidId');
    if (!g || !s) return;
    const gen = e => { if (e) { e.preventDefault(); e.stopPropagation(); } s.value = genAndroidId(); flash(s); };
    g.addEventListener('click', gen);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') gen(e); });
  }
  function wireAndroidIdInfo() {
    const w = $m('#dfAndroidIdInfo');
    if (!w) return;
    const open = e => { if (e) { e.preventDefault(); e.stopPropagation(); }
      info({ title: I18N.t('info_androidid_title'), message: I18N.t('info_androidid_msg') }); };
    w.addEventListener('click', open);
    w.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(e); });
  }
  function wireSdkWarn() {
    const w = $m('#dfSdkWarn');
    if (!w) return;
    const open = e => { if (e) { e.preventDefault(); e.stopPropagation(); }
      info({ title: I18N.t('info_sdk_title'), message: I18N.t('info_sdk_msg') }); };
    w.addEventListener('click', open);
    w.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(e); });
  }
  function flash(el) {
    el.classList.add('field__input--suggested');
    setTimeout(() => el.classList.remove('field__input--suggested'), 2500);
  }

  $m('#deviceForm').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    if (form.dataset.saving) return;
    clearErrors(form);
    showFormError('#dfError', '');
    const fields = {
      name: $m('#dfName'), brand: $m('#dfBrand'), model: $m('#dfModel'),
      manufacturer: $m('#dfManufacturer'), fingerprint: $m('#dfFingerprint'),
    };
    let bad = false;
    for (const [, el] of Object.entries(fields)) {
      if (!el.value.trim()) { markError(el, I18N.t('msg_required')); bad = true; }
    }
    if (bad) return;

    const name = fields.name.value.trim();
    const model = fields.model.value.trim();
    // Also checked when editing (the profile itself is ignored). The model clash only
    // counts when the model was changed, so editing a profile that already shares its
    // model with another one is not blocked.
    const origModel = editingDeviceKey ? String((COPG.config[editingDeviceKey] || {}).MODEL || '') : null;
    const dup = COPG.deviceNameExists(name, editingDeviceKey && model === origModel ? '' : model, editingDeviceKey);
    if (dup) {
      if (dup.field === 'name')  markError(fields.name,  I18N.t('msg_dup_device'));
      if (dup.field === 'model') markError(fields.model, I18N.t('msg_dup_model'));
      return;
    }

    let props;try{props=COPG.parseProps($m('#dfProps').value);}catch(e){markError($m('#dfProps'),I18N.t('custom_props_invalid'));return;}
    const editing = editingDeviceKey;
    setSubmitting(form, true);
    try {
      const { result } = await w.LibApplyChange(() => {
        const before = editing ? COPG.hardwareOf(COPG.config[editing]) : null;
        const saved = COPG.upsertDevice({
        name, brand: $m('#dfBrand').value, model,
        manufacturer: fields.manufacturer.value, fingerprint: fields.fingerprint.value,
        android: $m('#dfAndroid').value, sdk: $m('#dfSdk').value, serial: $m('#dfSerial').value,
        androidId: $m('#dfAndroidId').value,
        device:$m('#dfDevice').value,product:$m('#dfProduct').value,props,
        adv: advValues(),
        }, editing);
        if (before) COPG.followChip(saved.packageKey, before);   // its games keep matching its chip
        return saved;
      }, I18N.t(editing ? 'toast_device_saved' : 'toast_device_added'));
      if (editing && w.DevicePage) DevicePage.follow(editing, result.deviceKey);
      closeForm('deviceModal');
    } catch (err) {
      // nothing was saved and the model was rolled back: keep the sheet open with the reason
      if (err && err.code === 'profile_exists') markError(fields.name, err.message);
      showFormError('#dfError', saveErrorText(err));
    } finally { setSubmitting(form, false); }
  });

  /* ════════════ PACKAGE MODAL ════════════ */
  let editingPkg = null;  // { clean, type, deviceKey } | null

  // The device field is now a picker button (opens DevicePicker). The chosen
  // device's package-array key (PACKAGES_X — what listPackages tags onto
  // pkg.deviceKey) is stashed in the button's dataset; the label shows its name.
  function setDeviceSelection(pkgKey) {
    const btn  = $m('#pfDevice');
    const text = $m('#pfDeviceText');
    const devs = COPG.listDevices();
    const dev  = pkgKey ? devs.find(d => d.pkgKey === pkgKey) : null;
    if (dev) {
      btn.dataset.deviceKey = dev.pkgKey;
      text.textContent = dev.name;
      text.classList.remove('is-placeholder');
      text.removeAttribute('data-i18n');          // a real value, not the placeholder
    } else {
      delete btn.dataset.deviceKey;
      text.textContent = I18N.t(devs.length ? 'pkg_pick_device' : 'pkg_no_devices');
      text.classList.add('is-placeholder');
      text.dataset.i18n = devs.length ? 'pkg_pick_device' : 'pkg_no_devices';
    }
    clearFieldError(btn);
    w.SpoofGroups?.refresh();
    syncAidAvail();                              // AID toggle depends on the chosen device's seed
  }
  // kept name for the existing call sites (preselect on open/edit)
  function populateDeviceSelect(selectedKey) { setDeviceSelection(selectedKey); }

  // The ANDROID_ID forge needs a SEED on the selected device profile. Read it from
  // the device object (PACKAGES_X -> PACKAGES_X_DEVICE.ANDROID_ID).
  function aidSeed() {
    const key = $m('#pfDevice').dataset.deviceKey;
    return key ? ((COPG.config[key + '_DEVICE'] || {}).ANDROID_ID || '') : '';
  }
  // No seed → the "Spoof Android ID" toggle is disabled + greyed (can't forge an id
  // with nothing to derive from). The ⓘ still opens to explain why.
  function syncAidAvail() {
    const row = $m('#pfAidRow'), cb = $m('#pfAid');
    if (!row || !cb) return;
    const has = !!aidSeed() || COPG.validExactAndroidId($m('#pfAidExact').value.trim());
    cb.disabled = !has;
    row.classList.toggle('trow--disabled', !has);
    if (!has) cb.checked = false;
  }

  // Spoof toggles (with_cpu/block/cow) are device-type only. Tweak toggles
  // (dnd/dab/kso/nolog) apply to device AND cpu_only. 'blocked' type gets neither.
  // with_cpu (mount) and block (unmount) are mutually exclusive — see wiring below.
  const SPOOF_EL = ['pfSpoofHead', 'pfWithCpuRow', 'pfBlockRow', 'pfCowRow', 'pfAidRow', 'pfAidExactField', 'pfBootidRow', 'pfHidedevRow', 'pfMockRow', 'pfGsfRow', 'pfGaidRow', 'pfCellRow', 'pfPlaysrcRow', 'pfDrmRow', 'pfGpuRow', 'pfScaleRow', 'pfScreenRow', 'pfTelRow', 'pfMacRow', 'pfProxyRow', 'pfHidevpnRow', 'pfAllowssRow', 'pfHdrRow', 'pfSysfsRow', 'pfRamRow', 'pfNothermalRow', 'pfGamemodeRow'];
  const SPOOF_CB = ['pfWithCpu', 'pfBlock', 'pfCow', 'pfAid', 'pfBootid', 'pfHidedev', 'pfMock', 'pfGsf', 'pfGaid', 'pfCell', 'pfPlaysrc', 'pfDrm', 'pfGpu', 'pfScale', 'pfScreen', 'pfTel', 'pfMac', 'pfProxy', 'pfHidevpn', 'pfAllowss', 'pfHdr', 'pfRam', 'pfNothermal', 'pfGamemode'];
  const TWEAK_EL = ['pfTweakHead', 'pfDndRow', 'pfDabRow', 'pfKsoRow', 'pfNologRow'];
  const TWEAK_CB = ['pfDnd', 'pfDab', 'pfKso', 'pfNolog'];
  function setType(type) {
    $$('#pfType .seg__opt').forEach(b => b.classList.toggle('active', b.dataset.type === type));
    const isDevice  = type === 'device';
    const showSpoof = isDevice;
    const showTweak = isDevice || type === 'cpu_only';
    $m('#pfDeviceField').style.display = isDevice ? '' : 'none';
    $m('#pfToggles').style.display     = (showSpoof || showTweak) ? '' : 'none';
    SPOOF_EL.forEach(id => { $m('#' + id).style.display = showSpoof ? '' : 'none'; });
    TWEAK_EL.forEach(id => { $m('#' + id).style.display = showTweak ? '' : 'none'; });
    // divider above Tweaks only when the Spoofing group sits above it
    $m('#pfTweakHead').classList.toggle('has-divider', showSpoof);
    if (!showSpoof) SPOOF_CB.forEach(id => { $m('#' + id).checked = false; });
    if (!showTweak) TWEAK_CB.forEach(id => { $m('#' + id).checked = false; });
    if (showSpoof) syncAidAvail();              // re-evaluate the AID toggle's seed gate
    syncCpuPick();                              // CPU model row visibility (device + with_cpu)
    syncBootid();
    syncValueId('Gsf'); syncValueId('Gaid'); syncCell(); syncDrm(); syncTweaks();
  }
  function currentType() {
    return ($m('#pfType .seg__opt.active') || {}).dataset?.type || 'device';
  }

  // segmented control
  $$('#pfType .seg__opt').forEach(b => b.addEventListener('click', () => setType(b.dataset.type)));

  // Device field → open the searchable/sortable device picker sheet.
  $m('#pfDevice').addEventListener('click', () => {
    if (!w.DevicePicker) return;
    const current = $m('#pfDevice').dataset.deviceKey || null;
    DevicePicker.open(current, sel => { setDeviceSelection(sel.pkgKey); matchDeviceHardware(current, sel.pkgKey); });
  });
  // Picking a device sets the CPU and GPU of its chip: games that pick their FPS tier
  // from /proc/cpuinfo or the GPU name otherwise still see the real phone. Every pick
  // replaces them (turned off when the chip isn't shipped); the user can change them
  // afterwards. Block CPU is kept (COPG.deviceHardwareSwitch). Tapping the device that is
  // already selected changes nothing, so a hand-picked CPU/GPU survives.
  function matchDeviceHardware(prevKey, pkgKey) {
    if (currentType() !== 'device' || !COPG.deviceHardwareSwitch || (prevKey && prevKey === pkgKey)) return;
    const next = COPG.deviceHardwareSwitch(prevKey && prevKey !== pkgKey ? prevKey : null, pkgKey, {
      cpuOn: $m('#pfWithCpu').checked, cpuKey: $m('#pfCpuModel').dataset.cpuKey || '', blocked: $m('#pfBlock').checked,
      gpuOn: $m('#pfGpu').checked, gpuKey: $m('#pfGpuModel').dataset.gpuKey || '',
    });
    if (next.cpu !== null) { $m('#pfWithCpu').checked = !!next.cpu; setCpuSelection(next.cpu); syncCpuPick(); }
    // Programmatic changes fire no 'change' event: recount the groups (the Hardware badge) once done.
    Promise.resolve(next.gpu !== null ? setGpu(next.gpu) : null).then(() => w.SpoofGroups?.refresh());
  }
  // CPU spoof is opt-in (v4.7.3): "With CPU Spoofing" mounts the fake cpuinfo,
  // "Block CPU" unmounts it (forces real cpuinfo even if a global mount leaked).
  // They're opposite actions → mutually exclusive: turning one on clears the other.
  $m('#pfWithCpu').addEventListener('change', () => { if ($m('#pfWithCpu').checked) $m('#pfBlock').checked = false; syncCpuPick(); });
  $m('#pfBlock').addEventListener('change',   () => { if ($m('#pfBlock').checked)   $m('#pfWithCpu').checked = false; syncCpuPick(); });

  // CPU model sub-row (revealed only when "With CPU Spoofing" is on, device type).
  // Selected key lives on #pfCpuModel.dataset.cpuKey; '' = legacy default (Snapdragon).
  function setCpuSelection(key) {
    const btn = $m('#pfCpuModel'); if (!btn) return;
    btn.dataset.cpuKey = key || '';
    $m('#pfCpuModelText').textContent = (key && COPG.cpuModelName(key)) || I18N.t('pkg_cpu_default');
  }
  function syncCpuPick() {
    const row = $m('#pfCpuRow'); if (!row) return;
    const t = currentType();
    // device → only when CPU spoof is toggled on; cpu_only → always (it always mounts).
    const show = (t === 'device' && $m('#pfWithCpu').checked) || t === 'cpu_only';
    row.style.display = show ? '' : 'none';
  }
  $m('#pfCpuModel').addEventListener('click', () => {
    if (!w.CpuPicker) return;
    CpuPicker.open($m('#pfCpuModel').dataset.cpuKey || '', sel => { setCpuSelection(sel.key); w.SpoofGroups?.refresh(); });
  });

  // COW Prop Spoof is stealth (per-process copy-on-write prop edit, module
  // unloads before the app runs → zero memory residency), so no risk confirm —
  // it just toggles like any other spoof option.

  // ⓘ on the cpu/cow rows → plain-language explanation. preventDefault +
  // stopPropagation so tapping the icon doesn't toggle the row's checkbox.
  const INFO_KEYS = {
    withcpu:  ['info_withcpu_title',  'info_withcpu_msg'],
    block:    ['info_block_title',    'info_block_msg'],
    cow:      ['info_cow_title',      'info_cow_msg'],
    dnd:      ['info_dnd_title',      'info_dnd_msg'],
    dab:      ['info_dab_title',      'info_dab_msg'],
    kso:      ['info_kso_title',      'info_kso_msg'],
    nolog:    ['info_nolog_title',    'info_nolog_msg'],
    bootid:   ['info_bootid_title',   'info_bootid_msg'],
    hidedev:  ['info_hidedev_title',  'info_hidedev_msg'],
    mock:     ['info_mock_title',     'info_mock_msg'],
    gsf:      ['info_gsf_title',      'info_gsf_msg'],
    gaid:     ['info_gaid_pkg_title', 'info_gaid_pkg_msg'],
    cell:     ['info_cell_title',     'info_cell_msg'],
    playsrc:  ['info_playsrc_title',  'info_playsrc_msg'],
    drm:      ['info_drm_title',      'info_drm_msg'],
    gpu:      ['info_gpu_title',      'info_gpu_msg'],
    screen:   ['pkg_t_screen',        'info_screen_msg'],
    tel:      ['pkg_t_tel',           'info_tel_msg'],
    mac:      ['pkg_t_mac',           'info_mac_msg'],
    proxy:    ['pkg_t_proxy',         'info_proxy_msg'],
    hidevpn:  ['pkg_t_hidevpn',       'info_hidevpn_msg'],
    allowss:  ['pkg_t_allowss',       'info_allowss_msg'],
    ram:      ['pkg_t_ram',           'info_ram_msg'],
    scale:    ['gs_title',            'info_gs_msg'],
    nothermal:['pkg_t_nothermal',     'info_nothermal_msg'],
    gamemode: ['pkg_t_gamemode',      'info_gamemode_msg'],
    hdr:      ['pkg_t_hdr',           'info_hdr_msg'],
    sysfs:    ['pkg_t_sysfs',         'info_sysfs_msg'],
  };
  function openInfo(el, e) {
    e.preventDefault(); e.stopPropagation();    // don't let the row's label toggle the checkbox
    const k = INFO_KEYS[el.dataset.info]; if (!k) return;
    info({ title: I18N.t(k[0]), message: I18N.t(k[1]) });
  }
  $$('#pfToggles .trow__info').forEach(el => {
    el.addEventListener('click', e => openInfo(el, e));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') openInfo(el, e); });
  });

  // AID ⓘ is DYNAMIC: it previews the exact id this app will read (seed + package,
  // via COPG.deriveAndroidId — byte-identical to the native derive), or explains the
  // no-seed / no-package case. (Its plain .trow__info also got the generic no-op
  // handler above, which just stops the row toggle — harmless; we add the popup here.)
  function openAidInfo(e) {
    e.preventDefault(); e.stopPropagation();
    const seed = aidSeed();
    const pkg  = COPG.clean(($m('#pfPackage').value || '').trim());
    let msg;
    const exact=$m('#pfAidExact').value.trim();
    if(COPG.validExactAndroidId(exact))msg=I18N.t('info_pkgaid_value')+' '+exact.toLowerCase();
    else if (!seed)      msg = I18N.t('info_pkgaid_noseed');
    else if (!pkg)  msg = I18N.t('info_pkgaid_msg') + ' ' + I18N.t('info_pkgaid_nopkg');
    else            msg = I18N.t('info_pkgaid_msg') + ' ' + I18N.t('info_pkgaid_value') + ' ' + COPG.deriveAndroidId(seed, pkg);
    info({ title: I18N.t('info_pkgaid_title'), message: msg });
  }
  const aidInfoEl = $m('#pfAidInfo');
  if (aidInfoEl) {
    aidInfoEl.addEventListener('click', openAidInfo);
    aidInfoEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') openAidInfo(e); });
  }

  function openPackage(pkg) {
    const form = $m('#packageForm');
    clearErrors(form);
    $m('#pfError').hidden = true;
    $m('#pfAidExact').value=pkg?.androidId||'';
    editingPkg = pkg&&!pkg.catalog ? { clean: pkg.clean, type: pkg.type, deviceKey: pkg.deviceKey } : null;
    $m('#packageModalTitle').textContent = I18N.t(pkg&&!pkg.catalog ? 'pkg_edit_title' : 'pkg_add_title');
    form.dataset.kind = pkg&&pkg.catalog ? I18N.t('catalog_inactive') : '';

    if (pkg) {
      $m('#pfPackage').value = pkg.clean;
      $m('#pfName').value = pkg.name && pkg.name !== pkg.clean ? pkg.name : (COPG.names[pkg.clean] || '');
      setType(pkg.type);
      populateDeviceSelect(pkg.deviceKey);
      $m('#pfWithCpu').checked  = !!pkg.with_cpu;
      $m('#pfBlock').checked    = !!pkg.blocked;
      $m('#pfCow').checked      = !!pkg.cow;
      $m('#pfAid').checked      = !!pkg.aid;
      $m('#pfDnd').checked      = !!pkg.dnd;
      $m('#pfDab').checked      = !!pkg.dab;
      $m('#pfKso').checked      = !!pkg.kso;
      $m('#pfNolog').checked    = !!pkg.nolog;
      $m('#pfHidedev').checked  = !!pkg.hidedev;
      $m('#pfMock').checked     = !!pkg.mock;
      setValueId('Gsf', pkg.gsf);
      setValueId('Gaid', pkg.gaid);
      setCell(pkg.cell);
      setDrm(pkg.drm);
      $m('#pfPlaysrc').checked  = !!pkg.playsrc;
      setBootid(pkg.bootid);
      setCpuSelection(pkg.cpuModel || '');
      setGpu(pkg.gpuModel || '');
      setTweaks(pkg.tweaks);
    } else {
      form.reset();
      setBootid(null);
      setValueId('Gsf', null);
      setValueId('Gaid', null);
      setCell(null);
      setDrm(null);
      setType('device');
      populateDeviceSelect(null);
      setCpuSelection('');
      setGpu('');
      setTweaks(null);
    }
    if (COPG.getCpuModels) COPG.getCpuModels();  // warm the model-name cache for display
    syncAidAvail();                             // final gate after checkboxes are set
    syncCpuPick();
    refreshEnvCards();
    w.SpoofGroups?.reset(!pkg);
    openModal('packageModal');
  }

  /* -- Boot ID: stable (derived) / new each cold start / fixed UUID -- */
  function bootidMode() { return ($m('#pfBootidMode .seg__opt.active') || {}).dataset?.mode || 'stable'; }
  function setBootidMode(mode) {
    document.querySelectorAll('#pfBootidMode .seg__opt').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    $m('#pfBootidField').style.display = mode === 'fixed' ? '' : 'none';
  }
  function syncBootid() {
    const show = currentType() === 'device' && $m('#pfBootid').checked;
    $m('#pfBootidSub').style.display = show ? '' : 'none';
  }
  function setBootid(b) {
    $m('#pfBootid').checked = !!(b && b.on);
    $m('#pfBootidValue').value = (b && b.literal) || '';
    setBootidMode(!b || !b.on ? 'stable' : b.churn ? 'churn' : b.literal ? 'fixed' : 'stable');
    syncBootid();
  }
  function bootidForm() {
    const mode = bootidMode();
    return { on: $m('#pfBootid').checked, churn: mode === 'churn', literal: mode === 'fixed' ? $m('#pfBootidValue').value.trim() : '' };
  }
  function genBootId() {
    const b = new Uint8Array(16); crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  document.querySelectorAll('#pfBootidMode .seg__opt').forEach(b => b.addEventListener('click', () => {
    setBootidMode(b.dataset.mode);
    if (b.dataset.mode === 'fixed' && !$m('#pfBootidValue').value) $m('#pfBootidValue').value = genBootId();
  }));
  $m('#pfBootid').addEventListener('change', syncBootid);

  /* -- GSF ID / Advertising ID: blank = derived per app, or a pinned literal -- */
  function syncValueId(key) {
    $m('#pf' + key + 'Sub').style.display = currentType() === 'device' && $m('#pf' + key).checked ? '' : 'none';
  }
  function setValueId(key, v) {
    $m('#pf' + key).checked = !!(v && v.on);
    $m('#pf' + key + 'Value').value = (v && v.literal) || '';
    syncValueId(key);
  }
  const valueIdForm = key => ({ on: $m('#pf' + key).checked, literal: $m('#pf' + key + 'Value').value.trim() });
  function genGsfId() {
    const b = new Uint8Array(8); crypto.getRandomValues(b); b[0] &= 0x7f;
    let v = 0n; for (const x of b) v = (v << 8n) | BigInt(x);
    return (v === 0n ? 1n : v).toString();
  }
  ['Gsf', 'Gaid'].forEach(key => $m('#pf' + key).addEventListener('change', () => syncValueId(key)));
  wireGen('pfGsfGen', 'pfGsfValue', genGsfId);
  wireGen('pfGaidGen', 'pfGaidValue', genBootId);

  /* -- Serving cell tower: LAC/TAC + cell ID, optional MCC/MNC -- */
  const CELL_IDS = { lac: 'pfCellLac', ci: 'pfCellCi', mcc: 'pfCellMcc', mnc: 'pfCellMnc' };
  function syncCell() { $m('#pfCellSub').style.display = currentType() === 'device' && $m('#pfCell').checked ? '' : 'none'; }
  function setCell(c) {
    $m('#pfCell').checked = !!(c && c.on);
    for (const [k, id] of Object.entries(CELL_IDS)) $m('#' + id).value = (c && c[k]) || '';
    syncCell();
  }
  function cellForm() {
    const out = { on: $m('#pfCell').checked };
    for (const [k, id] of Object.entries(CELL_IDS)) out[k] = $m('#' + id).value.trim();
    return out;
  }
  $m('#pfCell').addEventListener('change', syncCell);

  /* -- Widevine: reported level, device unique ID and system ID (blank = derived per app) -- */
  function syncDrm() { $m('#pfDrmSub').style.display = currentType() === 'device' && $m('#pfDrm').checked ? '' : 'none'; }
  function drmLevel() { return ($m('#pfDrmLevel .seg__opt.active') || {}).dataset?.level || 'L1'; }
  function setDrmLevel(level) {
    document.querySelectorAll('#pfDrmLevel .seg__opt').forEach(b => b.classList.toggle('active', b.dataset.level === level));
  }
  function setDrm(d) {
    $m('#pfDrm').checked = !!(d && d.on);
    setDrmLevel(d && d.on ? d.level : 'L1');
    $m('#pfDrmId').value = (d && d.id) || '';
    $m('#pfDrmSys').value = (d && d.sys) || '';
    syncDrm();
  }
  const drmForm = () => ({ on: $m('#pfDrm').checked, level: drmLevel(), id: $m('#pfDrmId').value.trim(), sys: $m('#pfDrmSys').value.trim() });
  function genDrmId() { const b = new Uint8Array(32); crypto.getRandomValues(b); return Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); }
  function genDrmSys() { const b = new Uint32Array(1); crypto.getRandomValues(b); return String(b[0] % 90000 + 10000); }
  document.querySelectorAll('#pfDrmLevel .seg__opt').forEach(b => b.addEventListener('click', () => setDrmLevel(b.dataset.level)));
  $m('#pfDrm').addEventListener('change', syncDrm);
  /* GPU identity: toggle + model list from GPU/manifest.json (gpu=<key>). */
  function syncGpu() { $m('#pfGpuSub').style.display = currentType() === 'device' && $m('#pfGpu').checked ? '' : 'none'; }
  /* The button shows the GPU ("Adreno 840"); the chip it ships in goes below so a narrow sheet never clips it.
     The key lives on #pfGpuModel.dataset.gpuKey; the list opens in GpuPicker (same sheet as the CPU one). */
  const gpuParts = name => { const m = /^(.*?)\s*\((.+)\)\s*$/.exec(name || ''); return m ? [m[1], m[2]] : [name || '', '']; };
  function showGpu(key, models) {
    const m = models.find(x => x.key === key);
    const [gpu, soc] = m ? gpuParts(m.name) : [I18N.t('tag_gpu'), key];
    $m('#pfGpuModel').dataset.gpuKey = key || '';
    $m('#pfGpuModelText').textContent = gpu;
    $m('#pfGpuHint').textContent = soc;
    w.SpoofGroups?.refresh();
  }
  async function setGpu(key) {
    const models = await COPG.getGpuModels();
    showGpu(key || (models[0] ? models[0].key : ''), models);
    $m('#pfGpu').checked = !!key; syncGpu();
    w.SpoofGroups?.refresh();
  }
  $m('#pfGpu').addEventListener('change', syncGpu);
  $m('#pfGpuModel').addEventListener('click', () => {
    if (!w.GpuPicker) return;
    GpuPicker.open($m('#pfGpuModel').dataset.gpuKey || '', async sel => showGpu(sel.key, await COPG.getGpuModels()));
  });
  /* Per-app tweaks: a row's toggle reveals its fields; saving reads only rows that are on. */
  const TW_FIELDS = { Screen: { refresh: 'pfTwRefresh', dpi: 'pfTwDpi' }, Tel: { imei: 'pfTwImei', imsi: 'pfTwImsi', iccid: 'pfTwIccid' },
    Mac: { wifimac: 'pfTwWifimac', btmac: 'pfTwBtmac' }, Proxy: { proxy: 'pfTwProxy' }, Ram: { ram: 'pfTwRam' }, Scale: { scale: 'pfTwScale' } };
  const TW_FLAGS = { Hidevpn: 'hidevpn', Allowss: 'allowss', Nothermal: 'nothermal', Gamemode: 'gamemode', Hdr: 'hdr', Sysfs: 'sysfs' };
  const TW_ID = Object.assign({}, ...Object.values(TW_FIELDS));
  function syncTweaks() {
    for (const row of Object.keys(TW_FIELDS)) $m('#pf' + row + 'Sub').style.display = currentType() === 'device' && $m('#pf' + row).checked ? '' : 'none';
    syncRamSeg(); syncScale();
  }
  /* RAM picker: highlight the saved value. A value saved by hand that isn't one of the
     choices (e.g. ram=10 from an imported config) gets its own option so it isn't lost. */
  function syncRamSeg() {
    const seg = $m('#pfTwRamSeg'), v = $m('#pfTwRam').value.trim();
    if (!seg) return;
    seg.querySelectorAll('[data-ram-extra]').forEach(b => { if (b.dataset.ram !== v) b.remove(); });
    if (/^\d+$/.test(v) && +v >= 1 && +v <= 32 && !seg.querySelector(`[data-ram="${v}"]`)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'seg__opt'; b.setAttribute('role', 'radio');
      b.dataset.ram = v; b.dataset.ramExtra = ''; b.textContent = v + ' GB';
      seg.appendChild(b);
    }
    seg.querySelectorAll('.seg__opt').forEach(b => { const on = b.dataset.ram === v; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); });
  }
  $m('#pfTwRamSeg')?.addEventListener('click', e => {
    const b = e.target.closest('.seg__opt'); if (!b) return;
    $m('#pfTwRam').value = b.dataset.ram; syncRamSeg();
  });
  // Turning RAM on picks a sensible default instead of leaving nothing selected.
  $m('#pfRam').addEventListener('change', () => { if ($m('#pfRam').checked && !$m('#pfTwRam').value.trim()) $m('#pfTwRam').value = RAM_DEFAULT; syncRamSeg(); });
  /* Game resolution: three steps, plus one from an imported configuration if it is another. */
  function syncScale() {
    const seg = $m('#pfTwScaleSeg'), v = $m('#pfTwScale').value;
    seg.querySelectorAll('[data-extra]').forEach(b => { if (b.dataset.scale !== v) b.remove(); });
    if (v && !seg.querySelector(`[data-scale="${v}"]`)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'seg__opt'; b.setAttribute('role', 'radio');
      b.dataset.scale = v; b.dataset.extra = ''; b.textContent = v + ' %';
      seg.appendChild(b);
    }
    seg.querySelectorAll('.seg__opt').forEach(b => { const on = b.dataset.scale === v; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); });
    const whole = s => '\u2066' + s.replace(/ /g, '\u00a0') + '\u2069';   // a size never splits in two lines nor reverses in Arabic
    const phone = (w.PhoneInfo && PhoneInfo.data) || {}, size = COPG.scaledSize(phone.screen, v);
    $m('#pfScaleHint').textContent = phone.sdk && phone.sdk < 31 ? I18N.t('gs_needs12') : size ? I18N.t('gs_here').replace('{size}', whole(size)).replace('{full}', whole(phone.screen)) : '';
  }
  $m('#pfTwScaleSeg').addEventListener('click', e => {
    const b = e.target.closest('.seg__opt'); if (!b) return;
    $m('#pfTwScale').value = b.dataset.scale; syncScale();
  });
  $m('#pfScale').addEventListener('change', () => { if ($m('#pfScale').checked && !$m('#pfTwScale').value) $m('#pfTwScale').value = SCALE_DEFAULT; syncScale(); });
  function setTweaks(tw) {
    for (const [row, fields] of Object.entries(TW_FIELDS)) {
      let on = false;
      for (const [k, id] of Object.entries(fields)) { const v = (tw && tw[k]) || ''; $m('#' + id).value = v; if (v) on = true; }
      $m('#pf' + row).checked = on;
    }
    for (const [row, k] of Object.entries(TW_FLAGS)) $m('#pf' + row).checked = !!(tw && tw[k]);
    syncTweaks();
  }
  function tweaksForm() {
    const out = {};
    for (const [row, fields] of Object.entries(TW_FIELDS)) for (const [k, id] of Object.entries(fields)) out[k] = $m('#pf' + row).checked ? $m('#' + id).value.trim() : '';
    for (const [row, k] of Object.entries(TW_FLAGS)) out[k] = $m('#pf' + row).checked;
    return out;
  }
  Object.keys(TW_FIELDS).forEach(row => $m('#pf' + row).addEventListener('change', syncTweaks));
  /* IMEI: 15 digits with a Luhn check digit. MAC: random, locally administered unicast (like Android's randomized MACs). */
  function genImei() {
    const d = [3, 5]; const b = new Uint8Array(12); crypto.getRandomValues(b); for (const x of b) d.push(x % 10);
    let sum = 0; for (let i = 0; i < 14; i++) { let v = d[i]; if (i % 2) { v *= 2; if (v > 9) v -= 9; } sum += v; }
    return d.join('') + ((10 - sum % 10) % 10);
  }
  function genMac() {
    const b = new Uint8Array(6); crypto.getRandomValues(b); b[0] = (b[0] & 0xfc) | 0x02;
    return Array.from(b, x => x.toString(16).padStart(2, '0').toUpperCase()).join(':');
  }
  wireGen('pfTwImeiGen', 'pfTwImei', genImei);
  wireGen('pfTwWifimacGen', 'pfTwWifimac', genMac);
  wireGen('pfTwBtmacGen', 'pfTwBtmac', genMac);
  wireGen('pfDrmIdGen', 'pfDrmId', genDrmId);
  wireGen('pfDrmSysGen', 'pfDrmSys', genDrmSys);
  wireGen('pfBootidGen', 'pfBootidValue', genBootId);

  /* ── SIM / location / region cards ── */
  const ENV_KEYS = ['sim', 'location', 'region'];
  function envSummary(key, g) {
    if (key === 'sim') return [g.carrier, g.operator, (g.country || '').toUpperCase()].filter(Boolean).join(' · ');
    if (key === 'location') return Number.isFinite(g.latitude) && Number.isFinite(g.longitude) ? g.latitude.toFixed(5) + ', ' + g.longitude.toFixed(5) : '';
    return [g.locale, g.timezone].filter(Boolean).join(' · ');
  }
  function refreshEnvCards() {
    const pkg = ($m('#pfPackage').value || '').trim();
    const valid = w.EnvironmentConfig && EnvironmentConfig.validPackage(pkg);
    const profile = valid ? COPG.getEnvironment(pkg) : null;
    for (const key of ENV_KEYS) {
      const g = profile ? profile[key] : null, on = !!(g && g.enabled);
      const card = $m('#pfEnvCard_' + key);
      card.classList.toggle('is-on', on);
      card.classList.toggle('is-locked', !valid);
      $m('#pfEnvState_' + key).textContent = I18N.t(on ? 'env_state_on' : 'env_state_off');
      $m('#pfEnvSum_' + key).textContent = !valid ? I18N.t('env_choose_package') : (on && envSummary(key, g)) || I18N.t('env_state_real');
    }
  }
  ENV_KEYS.forEach(key => $m('#pfEnvCard_' + key).addEventListener('click', () => {
    const pkg = $m('#pfPackage').value.trim();
    if (!EnvironmentConfig.validPackage(pkg)) { showToast(I18N.t('env_choose_package')); $m('#pfPackage').focus(); return; }
    if (w.AppEnvironment) w.AppEnvironment.open(pkg, $m('#pfName').value, 'packageModal', key);
  }));
  $m('#pfPackage').addEventListener('input', refreshEnvCards);
  w.addEventListener('copg:environment-changed', refreshEnvCards);

  $m('#packageForm').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    if (form.dataset.saving) return;
    clearErrors(form);
    const errBox = $m('#pfError'); errBox.hidden = true; errBox.textContent = '';

    const pkgEl = $m('#pfPackage');
    const raw = pkgEl.value.trim();
    const type = currentType();
    const devSel = $m('#pfDevice');
    const deviceKey = devSel.dataset.deviceKey || null;

    let bad = false;
    if (!raw) { markError(pkgEl, I18N.t('msg_required')); bad = true; }
    if (type === 'device' && !deviceKey) { markError(devSel, I18N.t('msg_pick_device')); bad = true; }
    if (bad) return;

    const cleanName = COPG.clean(raw);
    // cross-config duplicate (skip the package being edited)
    const where = COPG.locate(cleanName, editingPkg ? editingPkg.clean : null);
    if (where) {
      errBox.textContent = I18N.t('msg_dup_pkg') + ' ' + where;
      errBox.hidden = false;
      markError(pkgEl, I18N.t('msg_duplicate'));
      return;
    }

    if($m('#pfAid').checked&&$m('#pfAidExact').value.trim()&&!COPG.validExactAndroidId($m('#pfAidExact').value.trim())){markError($m('#pfAidExact'),I18N.t('aid_exact_invalid'));return;}
    if($m('#pfBootid').checked&&bootidMode()==='fixed'&&!COPG.validBootId($m('#pfBootidValue').value)){markError($m('#pfBootidValue'),I18N.t('bootid_invalid'));return;}
    if($m('#pfGsf').checked&&$m('#pfGsfValue').value.trim()&&!COPG.validGsfId($m('#pfGsfValue').value)){markError($m('#pfGsfValue'),I18N.t('gsf_invalid'));return;}
    if($m('#pfGaid').checked&&$m('#pfGaidValue').value.trim()&&!COPG.validGaid($m('#pfGaidValue').value)){markError($m('#pfGaidValue'),I18N.t('gaid_invalid'));return;}
    if($m('#pfCell').checked&&!COPG.validCell(cellForm())){markError($m('#pfCellLac'),I18N.t('cell_invalid'));return;}
    if($m('#pfDrm').checked&&$m('#pfDrmId').value.trim()&&!COPG.validDrmId($m('#pfDrmId').value)){markError($m('#pfDrmId'),I18N.t('drm_invalid'));return;}
    if($m('#pfDrm').checked&&$m('#pfDrmSys').value.trim()&&!COPG.validDrmSys($m('#pfDrmSys').value)){markError($m('#pfDrmSys'),I18N.t('drm_invalid'));return;}
    const tweaks = tweaksForm();
    if (type === 'device') {
      try { COPG.tweakTags(tweaks); }
      catch (err) { const k = String(err.message).split(':')[1]; if (TW_ID[k]) { markError($m('#' + TW_ID[k]), I18N.t('tweak_invalid')); return; } throw err; }
    }
    const editing = editingPkg;
    const formData = {
      pkg: raw, name: $m('#pfName').value, type, deviceKey,
      with_cpu: $m('#pfWithCpu').checked,
      blocked: $m('#pfBlock').checked,
      cow: $m('#pfCow').checked,
      aid: $m('#pfAid').checked,
      androidId:$m('#pfAidExact').value,
      cpuModel: $m('#pfCpuModel').dataset.cpuKey || '',   // upsertPackage gates by type/with_cpu
      dnd: $m('#pfDnd').checked,
      dab: $m('#pfDab').checked,
      kso: $m('#pfKso').checked,
      nolog: $m('#pfNolog').checked,
      hidedev: $m('#pfHidedev').checked,
      bootid: bootidForm(),
      mock: $m('#pfMock').checked,
      gsf: valueIdForm('Gsf'),
      gaid: valueIdForm('Gaid'),
      cell: cellForm(),
      drm: drmForm(),
      playsrc: $m('#pfPlaysrc').checked,
      gpuModel: $m('#pfGpu').checked ? ($m('#pfGpuModel').dataset.gpuKey || '') : '',
      tweaks,
    };
    setSubmitting(form, true);
    let saved = null;
    try {
      saved = await w.LibApplyChange(() => COPG.upsertPackage(formData, editing), null);
      closeForm('packageModal');
    } catch (err) {
      // model rolled back; the sheet stays open with the reason
      errBox.textContent = saveErrorText(err); errBox.hidden = false;
      showToast(errBox.textContent); errBox.scrollIntoView({ block: 'nearest' });
      return;
    } finally { setSubmitting(form, false); }
    const msg = I18N.t(editing ? 'toast_package_saved' : 'toast_package_added');
    if (saved.res && saved.res.preview) return;   // applyChange already said "preview only"
    // An installed app only picks up the new profile in a fresh process: offer to relaunch it.
    const app = COPG.clean(raw);
    if (COPG.scaleProblems().includes(app)) { showToast(I18N.t('gs_failed')); return; }
    if (COPG.hasBridge() && COPG.installedSet.has(app) && w.showSnackbar) {
      showSnackbar(msg + ' ' + I18N.t('relaunch_prompt'), I18N.t('relaunch_now'), async () => {
        try { await COPG.relaunchApp(app); showToast(I18N.t('act_relaunch_done').replace('{app}', $m('#pfName').value.trim() || app)); }
        catch (err) { showToast(I18N.t('act_failed').replace('{app}', app)); }
      }, 6000);
    } else showToast(msg);
  });

  /* ════════════ CONFIRM DELETE ════════════ */
  let confirmCb = null;
  /* Generic confirm sheet. `danger` paints the OK button red (delete);
     otherwise it's the primary accent (restore, and any future confirm). */
  function confirm(opts) {
    $m('#confirmTitle').textContent = opts.title || '';
    $m('#confirmMsg').textContent   = opts.message || '';
    // optional clickable link (e.g. the community group for the GOT warning) —
    // confirmMsg is textContent so it can't hold an anchor; this row carries it.
    const link = $m('#confirmLink');
    if (opts.link && opts.link.href) {
      link.href = opts.link.href;
      link.textContent = opts.link.label || opts.link.href;
      link.hidden = false;
    } else { link.hidden = true; link.removeAttribute('href'); }
    // info-only: a single acknowledge button, no Cancel (pure explanation sheet)
    $m('#confirmCancel').hidden = !!opts.infoOnly;
    const ok = $m('#confirmOk');
    ok.textContent = opts.okLabel || I18N.t('btn_save');
    ok.removeAttribute('data-i18n');           // set explicitly each open → no stale i18n revert
    ok.classList.toggle('btn--danger',  !!opts.danger);
    ok.classList.toggle('btn--primary', !opts.danger);
    confirmCb = opts.onOk || null;
    openModal('confirmModal');
  }
  function confirmDelete(title, message, cb) {
    confirm({ title, message, okLabel: I18N.t('btn_delete'), danger: true, onOk: cb });
  }
  /* Plain-language explanation sheet (reuses the confirm sheet, no Cancel). */
  function info(opts) {
    confirm({ title: opts.title, message: opts.message, okLabel: opts.okLabel || I18N.t('info_ok'), infoOnly: true });
  }
  $m('#confirmOk').addEventListener('click', async () => {
    const cb = confirmCb; confirmCb = null;
    closeModal('confirmModal');                 // close only the confirm, not the sheet underneath
    // callback decides whether to close the rest; a failure must never go unhandled
    if (cb) {
      try { await cb(); }
      catch (err) { console.error('confirm action failed:', err); showToast(saveErrorText(err)); }
    }
  });

  /* Pick from installed apps → fills package + display name */
  $m('#pfPickBtn').addEventListener('click', () => {
    if (!w.AppPicker || typeof w.AppPicker.open !== 'function') {
      // warn level → visible even with Debug Logs off, so a missing picker is obvious
      if (w.logEvent) logEvent('App picker unavailable (AppPicker=' + (typeof w.AppPicker) + ').', 'warn');
      showToast(I18N.t('toast_picker_unavailable')); return;
    }
    w.AppPicker.open(app => {
      $m('#pfPackage').value = app.pkg;
      if (app.label) $m('#pfName').value = app.label;
      clearFieldError($m('#pfPackage'));
      refreshEnvCards();
      if (w.SpoofGroups) { SpoofGroups.refresh(); SpoofGroups.paintApp(); DeviceEditor.setOpen($m('#pkBody_app').parentNode, false); }
    });
  });

  /* Keep the focused field above the on-screen keyboard.
     The sheet is position:fixed; bottom:0, so by default the soft keyboard
     covers the lower fields (the WebView uses resizes-visual — layout viewport
     doesn't shrink). Track visualViewport: lift the sheet by the keyboard height
     (--kb-inset) and cap the form sheet to the visible area (--sheet-vh) so its
     header stays on-screen; then scrollIntoView can reach any field. */
  /* Performance (keyboard stutter on mid-range phones): the keyboard animation fires
     visualViewport resize/scroll on every frame. Writing custom properties on <html>
     on each event made the browser recalculate the style of EVERY element (cards,
     every injected sheet) per frame. Now:
       • events are coalesced to one read/write per animation frame;
       • nothing is written unless the rounded value actually changed;
       • the variables go only on the sheets that are open (small subtree), not :root;
       • html.kb-open lets CSS drop costly effects while typing (see modals.css). */
  (function setupKeyboardInset() {
    const vv = window.visualViewport;
    if (!vv) return;
    let frame = 0, lastKb = -1, lastVh = '', styled = new Set();
    const html = document.documentElement;
    // Some managers' WebViews (KowSU, older KernelSU) ignore resizes-visual and shrink the
    // layout viewport too: innerHeight then drops with the keyboard and kb below stays 0.
    // `full` is the tallest viewport seen while no text field has focus, so "typing" is
    // still detected there. Only the class uses it; the inset stays visual-only, because a
    // shrunk layout viewport already moves fixed sheets above the keyboard.
    let full = window.innerHeight, fullW = window.innerWidth;
    const editing = () => { const a = document.activeElement; return !!a && a.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, [contenteditable=""], [contenteditable="true"]'); };
    const write = () => {
      frame = 0;
      if (window.innerWidth !== fullW) { fullW = window.innerWidth; full = window.innerHeight; } // rotation
      if (!editing()) full = Math.max(full, window.innerHeight);
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const typing = kb > 80 || (editing() && full - vv.height > 80);
      const vh = kb > 80 ? Math.round(vv.height - 12) + 'px' : '';
      const open = new Set(document.querySelectorAll('.bottom-sheet.open'));
      const sameSheets = open.size === styled.size && [...open].every(el => styled.has(el));
      html.classList.toggle('kb-open', typing);
      if (kb === lastKb && vh === lastVh && sameSheets) return;
      lastKb = kb; lastVh = vh;
      for (const el of styled) if (!open.has(el)) { el.style.removeProperty('--kb-inset'); el.style.removeProperty('--sheet-vh'); }
      for (const el of open) {
        if (kb) el.style.setProperty('--kb-inset', kb + 'px'); else el.style.removeProperty('--kb-inset');
        if (vh) el.style.setProperty('--sheet-vh', vh); else el.style.removeProperty('--sheet-vh');
      }
      styled = open;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(write); };
    vv.addEventListener('resize', schedule, { passive: true });
    vv.addEventListener('scroll', schedule, { passive: true });
    // a sheet opened while the keyboard is up needs the inset too
    document.addEventListener('focusin', schedule, true);
    document.addEventListener('focusout', schedule, true);
    window.addEventListener('resize', schedule, { passive: true });
    schedule();
  })();
  ['#deviceForm', '#packageForm'].forEach(sel => {
    const form = $m(sel);
    form?.addEventListener('focusin', e => {
      const t = e.target;
      if (t.matches('input, select, textarea')) {
        // Only scroll when the field ended up hidden behind the keyboard / sheet edge:
        // an unconditional smooth scroll fought the keyboard animation for frames.
        setTimeout(() => {
          if (document.activeElement !== t) return;
          const r = t.getBoundingClientRect(), vv = window.visualViewport;
          const bottom = vv ? vv.height + vv.offsetTop : window.innerHeight;
          if (r.top < 64 || r.bottom > bottom - 16) t.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, 300);
      }
    });
  });

  /* init */
  wireAndroidSdk();
  wireSerialGen();
  wireAndroidIdGen();
  wireAndroidIdInfo();
  wireSdkWarn();
  wireAdvInfo();
  wireGen('dfSecPatchGen',    'dfSecPatch',    genSecPatch);
  wireGen('dfIncrementalGen', 'dfIncremental', genIncremental);
  $m('#pfAidExact').addEventListener('input',syncAidAvail);
  $m('#pfAidExactGen').addEventListener('click',e=>{e.preventDefault();$m('#pfAidExact').value=genAndroidId();syncAidAvail();});
  $m('#pfAidExactGen').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$m('#pfAidExactGen').click();}});

  w.Modals = { openDevice, openPackage, confirm, confirmDelete, info, closeAll };

})(window);
