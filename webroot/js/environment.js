/* A separate opt-in sheet: no Build or CPU selection is required. */
(function(w) {
  let openEditor=null,pendingSave=false;
  function mount(){
  const field=(id,key,type='text',extra='')=>`<label class="field"><span class="field__label" data-i18n="${key}"></span><input class="field__input" id="${id}" type="${type}" ${extra}/></label>`;
  const group=(key,title,help,body)=>`<section class="env-group" data-env="${key}"><label class="trow"><span class="trow__label" data-i18n="${title}"></span><span class="toggle"><input type="checkbox" id="env_${key}_enabled"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label><p class="env-help" data-i18n="${help}"></p><fieldset class="env-fields" id="env_${key}_fields" disabled>${body}</fieldset></section>`;
  document.body.insertAdjacentHTML('beforeend',`
    <div class="bottom-sheet sheet--form" id="environmentModal" role="dialog" aria-modal="true" aria-labelledby="environmentTitle">
      <div class="sheet-handle"></div><div class="sheet-header"><span class="sheet-header__title" id="environmentTitle" data-i18n="env_title"></span><button class="sheet-header__close" id="envClose" type="button" data-i18n-attr="aria-label:env_close">×</button></div>
      <form class="sheet-body form-body" id="environmentForm" autocomplete="off">
        <p class="env-help" data-i18n="env_notice"></p>
        ${field('envPackage','env_package','text','required placeholder="com.example.app" spellcheck="false"')}
        <button class="btn btn--secondary" id="envPick" type="button" data-i18n="env_pick"></button>
        ${field('envName','env_name')}
        ${group('sim','env_sim','env_sim_help',`<div class="field"><label class="field__label" for="envSimCountry" data-i18n="place_country"></label><select class="field__input" id="envSimCountry" disabled></select></div><button class="place-trigger" id="envOperatorPick" type="button" data-i18n="place_operator"></button><details class="env-advanced"><summary data-i18n="place_manual_sim"></summary>`+field('envOperator','env_operator','text','inputmode="numeric" pattern="[0-9]{5,6}" maxlength="6" required placeholder="21407"')+field('envCarrier','env_carrier','text','required placeholder="COPG Test"')+field('envCountry','env_country','text','pattern="[A-Za-z]{2}" maxlength="2" required placeholder="es"')+`</details><label class="trow"><span class="trow__label" data-i18n="env_virtual"></span><span class="toggle"><input type="checkbox" id="envVirtual"><span class="toggle__track"><span class="toggle__thumb"></span></span></span></label>`) }
        ${group('location','env_location','env_location_help',`<div class="field"><label class="field__label" for="envLocationCountry" data-i18n="place_country"></label><select class="field__input" id="envLocationCountry" disabled></select></div><div class="place-actions"><button class="place-trigger" id="envCityPick" type="button" data-i18n="place_city"></button><button class="place-trigger" id="envMapPick" type="button" data-i18n="place_map"></button></div><output class="place-coordinates" id="envCoordinates"></output><p class="env-help" data-i18n="place_offline"></p><details class="env-advanced"><summary data-i18n="place_manual_location"></summary><div class="env-fields-grid">${field('envLatitude','env_latitude','number','min="-90" max="90" step="any" required')}${field('envLongitude','env_longitude','number','min="-180" max="180" step="any" required')}${field('envAltitude','env_altitude','number','min="-10000" max="100000" step="any" required')}${field('envAccuracy','env_accuracy','number','min="1" max="100000" step="any" required')}</div>`+field('envInterval','env_interval','number','min="1000" max="3600000" step="1" required')+'</details>')}
        ${group('region','env_region','env_region_help',`<div class="field"><label class="field__label" for="envRegionCountry" data-i18n="place_region"></label><select class="field__input" id="envRegionCountry" disabled></select></div><div class="field"><label class="field__label" for="envLocale" data-i18n="env_locale"></label><select class="field__input" id="envLocale" required></select></div><p class="env-help" data-i18n="place_auto_language"></p><div class="field"><label class="field__label" for="envTimezone" data-i18n="env_timezone"></label><select class="field__input" id="envTimezone" required></select></div>`)}
        <div class="form-error" id="envError" hidden></div>
        <div class="form-buttons"><button class="btn btn--secondary" id="envBack" type="button" data-i18n="env_close"></button><button class="btn btn--primary" id="envSave" type="submit" data-i18n="env_save"></button></div>
      </form>
    </div>`);
  let returnSheet=null;
  const el=id=>document.getElementById(id);
  const binding={sim:{operator:'envOperator',carrier:'envCarrier',country:'envCountry',virtual_if_absent:'envVirtual'},location:{latitude:'envLatitude',longitude:'envLongitude',altitude:'envAltitude',accuracy:'envAccuracy',interval_ms:'envInterval'},region:{locale:'envLocale',timezone:'envTimezone'}};
  function sync(){for(const key of Object.keys(binding))el('env_'+key+'_fields').disabled=!el('env_'+key+'_enabled').checked;}
  function load(pkg){
    const profile=COPG.getEnvironment(pkg);
    for(const [key,fields] of Object.entries(binding)){
      el('env_'+key+'_enabled').checked=profile[key].enabled;
      for(const [name,id] of Object.entries(fields))el(id).type==='checkbox'?el(id).checked=!!profile[key][name]:el(id).value=profile[key][name];
    }sync();EnvironmentPlaces.load(profile);el('envError').hidden=true;
  }
  function open(pkg='',name='',back=null,focus=null){
    returnSheet=back;closeAllSheets();
    const only=Object.prototype.hasOwnProperty.call(binding,focus)?focus:null;
    for(const section of el('environmentModal').querySelectorAll('.env-group'))section.hidden=!!only&&section.dataset.env!==only;
    el('environmentTitle').dataset.i18n=only?'env_'+only:'env_title';el('envPackage').value=pkg;el('envPackage').readOnly=!!pkg;el('envPick').disabled=!!pkg;el('envPick').hidden=!!pkg;
    el('envName').value=COPG.names[pkg]||name||'';load(pkg);I18N.apply(el('environmentModal'));openSheet('environmentModal');
  }
  function close(){closeSheet('environmentModal');if(returnSheet){const id=returnSheet;returnSheet=null;openSheet(id);}}
  el('envClose').addEventListener('click',close);el('envBack').addEventListener('click',close);
  for(const key of Object.keys(binding))el('env_'+key+'_enabled').addEventListener('change',sync);
  el('envPackage').addEventListener('change',()=>{if(EnvironmentConfig.validPackage(el('envPackage').value.trim()))load(el('envPackage').value.trim());});
  el('envPick').addEventListener('click',()=>{
    const editor=el('environmentModal');closeSheet('environmentModal');AppPicker.open(app=>{if(!editor.isConnected)return;el('envPackage').value=app.pkg;el('envName').value=COPG.names[app.pkg]||app.label;load(app.pkg);openSheet('environmentModal');});
  });
  el('environmentForm').addEventListener('submit',async event=>{
    event.preventDefault();if(pendingSave)return;const editor=el('environmentModal'),saveButton=el('envSave'),pkg=el('envPackage').value.trim(),error=el('envError');error.hidden=true;
    const input={};
    for(const [key,fields] of Object.entries(binding)){
      input[key]={enabled:el('env_'+key+'_enabled').checked};
      for(const [name,id] of Object.entries(fields))input[key][name]=el(id).type==='checkbox'?el(id).checked:key==='location'?Number(el(id).value):el(id).value.trim();
    }
    const previous=COPG.config.app_environment?.[pkg],oldName=COPG.names[pkg],hadMap=!!COPG.config.app_environment;
    let changed=false;
    pendingSave=true;saveButton.disabled=true;
    try{
      COPG.setEnvironment(pkg,input,el('envName').value);changed=true;
      const result=await COPG.save();
      w.dispatchEvent(new CustomEvent('copg:environment-changed',{detail:{pkg}}));
      renderDevices();renderPackages();updateStats();updatePreviewBanner();
      if(editor.isConnected&&openEditor===open){document.activeElement?.blur();close();}showToast(I18N.t(result?.preview?'toast_preview_only':'env_saved'));
    }catch(e){
      if(changed){if(previous===undefined)COPG.removeEnvironment(pkg);else COPG.config.app_environment[pkg]=previous;
        if(!hadMap)delete COPG.config.app_environment;
        if(oldName===undefined)delete COPG.names[pkg];else COPG.names[pkg]=oldName;
      }
      error.textContent=String(e.message||e);error.hidden=false;
    }finally{pendingSave=false;saveButton.disabled=false;}
  });
  el('environmentForm').addEventListener('invalid',e=>{const details=e.target.closest('details');if(details)details.open=true;},true);
  el('environmentForm').addEventListener('focusin',e=>{if(e.target.matches('input'))setTimeout(()=>e.target.scrollIntoView({block:'nearest'}),120);});
  EnvironmentPlaces.init();
  openEditor=open;I18N.apply(el('environmentModal'));
  let frame=0;
  const sessionObserver=new MutationObserver(()=>{
    cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{
      if(['environmentModal','envChoiceModal','envMapModal','envSelectModal','appPickerSheet'].some(id=>el(id)?.classList.contains('open')))return;
      sessionObserver.disconnect();EnvironmentPlaces.dispose();
      for(const id of ['environmentModal','envChoiceModal','envMapModal','envSelectModal'])el(id)?.remove();openEditor=null;
    });});
  });
  for(const id of ['environmentModal','envChoiceModal','envMapModal','envSelectModal','appPickerSheet'])sessionObserver.observe(el(id),{attributes:true,attributeFilter:['class']});
  Gestures.init();
  }
  w.AppEnvironment={open(...args){if(pendingSave){showToast(I18N.t('place_saving'));return;}if(!openEditor)mount();openEditor(...args);}};
  document.getElementById('libEnvironmentBtn').addEventListener('click',()=>w.AppEnvironment.open());
})(window);
