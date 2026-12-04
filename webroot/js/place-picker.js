/* Selectors share the existing sheet system; the map is an optional lazy task. */
(function(w){
  const el=id=>document.getElementById(id),t=k=>I18N.t(k);
  let generation=0,choiceGeneration=0,mapGeneration=0,countryRows=[],choiceRows=[],choiceMode='',map=null,pin=null,point=null,leafletPromise=null,lastTrigger=null,observers=[],scope=null;
  const option=(value,label)=>new Option(label,value);
  function select(id,values,current){const e=el(id);e.replaceChildren(...values.map(v=>option(v.value,v.label)));if(current&&!values.some(v=>v.value===current))e.add(option(current,current));if(current)e.value=current;}
  function regionName(code){try{return new Intl.DisplayNames([I18N.current],{type:'region'}).of(code);}catch(e){return countryRows.find(c=>c.code===code)?.name||code;}}
  function languageName(code){try{return new Intl.DisplayNames([I18N.current],{type:'language'}).of(code);}catch(e){return code;}}
  function regionValues(code,locale,timezone){const r=PlaceData.region(code);if(!r)return;
    select('envLocale',r.languages.map(l=>({value:l,label:languageName(l)})),locale||r.locale);
    select('envTimezone',r.zones.map(z=>({value:z,label:z.replace(/_/g,' ').replace(/\//g,' / ')})),timezone||r.timezone);
  }
  function coordinates(){el('envCoordinates').textContent=Number(el('envLatitude').value).toFixed(5)+' , '+Number(el('envLongitude').value).toFixed(5);}
  function updatePoint(latitude,longitude,name){el('envLatitude').value=Number(latitude).toFixed(6);el('envLongitude').value=Number(longitude).toFixed(6);el('envCityPick').textContent=name||t('place_custom_point');coordinates();}
  async function load(profile){const g=++generation;
    // Populate imported select values before asynchronous catalogs arrive.
    select('envLocale',[],profile.region.locale);select('envTimezone',[],profile.region.timezone);coordinates();
    el('envCityPick').textContent=t('place_city');el('envOperatorPick').textContent=profile.sim.carrier||t('place_operator');
    for(const id of ['envRegionCountry','envLocationCountry','envSimCountry'])el(id).disabled=true;
    try{const rows=await PlaceData.countries();if(g!==generation)return;countryRows=rows;
      const display=new Intl.DisplayNames([I18N.current],{type:'region'});
      const values=rows.map(c=>({value:c.code,label:display.of(c.code)||c.name})).sort((a,b)=>a.label.localeCompare(b.label,I18N.current));
      const r=PlaceData.regionForLocale(profile.region.locale,profile.region.timezone),code=r.code&&PlaceData.region(r.code)?r.code:'';
      for(const id of ['envRegionCountry','envLocationCountry','envSimCountry']){select(id,[{value:'',label:t('place_choose_country')},...values]);el(id).disabled=false;}
      el('envRegionCountry').value=code;el('envLocationCountry').value=code;el('envSimCountry').value=profile.sim.country.toUpperCase();
      if(code)regionValues(code,profile.region.locale,profile.region.timezone);
    }catch(e){if(g===generation){el('envError').textContent=t('place_catalog_error');el('envError').hidden=false;}}
  }
  function returnToEnvironment(sheet){closeSheet(sheet);openSheet('environmentModal');requestAnimationFrame(()=>lastTrigger?.focus({preventScroll:true}));}
  function renderChoices(){const mode=choiceMode,g=choiceGeneration;const list=el('envChoiceList'),items=PlaceData.search(choiceRows,el('envChoiceSearch').value,60);list.replaceChildren();
    for(const r of items){const b=document.createElement('button');b.type='button';b.className='place-result';const name=document.createElement('span'),detail=document.createElement('small');name.textContent=mode==='city'?r.name:r.label;detail.textContent=mode==='city'?r.area:r.operator;b.append(name,detail);b.addEventListener('click',()=>{if(g!==choiceGeneration)return;
      if(mode==='city')updatePoint(r.latitude,r.longitude,r.name);
      else{el('envOperator').value=r.operator;el('envCarrier').value=r.name;el('envCountry').value=r.country;el('envOperatorPick').textContent=r.name+' · '+r.operator;}
      returnToEnvironment('envChoiceModal');
    });list.append(b);}
    el('envChoiceStatus').textContent=items.length?t('place_results').replace('{n}',items.length):t('place_empty');
  }
  async function choose(mode,trigger){const code=el(mode==='city'?'envLocationCountry':'envSimCountry').value;if(!code){showToast(t('place_choose_country'));el(mode==='city'?'envLocationCountry':'envSimCountry').focus();return;}
    lastTrigger=trigger;choiceMode=mode;choiceRows=[];el('envChoiceSearch').disabled=true;const g=++choiceGeneration;el('envChoiceTitle').textContent=(mode==='city'?t('place_city'):t('place_operator'))+' · '+regionName(code);el('envChoiceSearch').value='';el('envChoiceSearch').placeholder=t('place_search');el('envChoiceList').replaceChildren();el('envChoiceStatus').textContent=t('place_loading');I18N.apply(el('envChoiceModal'));closeSheet('environmentModal');openSheet('envChoiceModal');
    await new Promise(requestAnimationFrame);el('envChoiceTitle').setAttribute('tabindex','-1');el('envChoiceTitle').focus({preventScroll:true});
    try{const rows=await (mode==='city'?PlaceData.cities(code):PlaceData.operators(code));if(g!==choiceGeneration||!el('envChoiceModal').classList.contains('open'))return;choiceRows=rows;el('envChoiceSearch').disabled=false;renderChoices();}
    catch(e){if(g===choiceGeneration)el('envChoiceStatus').textContent=t('place_catalog_error');}
  }
  function loadLeaflet(){if(!leafletPromise)leafletPromise=new Promise((resolve,reject)=>{
    if(w.L){resolve(w.L);return;}const css=document.createElement('link');css.rel='stylesheet';css.href='vendor/leaflet/leaflet.css';document.head.append(css);
    const script=document.createElement('script');script.src='vendor/leaflet/leaflet.js';script.onload=()=>resolve(w.L);script.onerror=()=>{leafletPromise=null;script.remove();css.remove();reject(Error('Map library unavailable'));};document.head.append(script);
  });return leafletPromise;}
  function mapText(){el('envMapPoint').textContent=point.latitude.toFixed(5)+' , '+point.longitude.toFixed(5);}
  function setPin(lat,lng){point={latitude:Math.max(-85.051128,Math.min(85.051128,lat)),longitude:((lng+180)%360+360)%360-180};pin.setLatLng([point.latitude,point.longitude]);mapText();}
  async function openMap(trigger){lastTrigger=trigger;const g=++mapGeneration;point={latitude:Number(el('envLatitude').value)||0,longitude:Number(el('envLongitude').value)||0};
    el('envMapUse').disabled=true;el('envMapStatus').textContent=t('place_loading');el('envMapPoint').textContent='';I18N.apply(el('envMapModal'));closeSheet('environmentModal');openSheet('envMapModal');
    await new Promise(requestAnimationFrame);
    try{const L=await loadLeaflet();if(g!==mapGeneration||!el('envMapModal').classList.contains('open'))return;
      map=L.map('envMapCanvas',{zoomControl:false,attributionControl:true,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false,inertia:false}).setView([Math.max(-85,Math.min(85,point.latitude)),point.longitude],point.latitude||point.longitude?12:2);
      map.attributionControl.setPrefix(false);
      const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,updateWhenIdle:true,updateWhenZooming:false,keepBuffer:1,referrerPolicy:'strict-origin-when-cross-origin',attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'}).addTo(map);
      tiles.on('tileerror',()=>{if(g===mapGeneration)el('envMapStatus').textContent=t('place_map_error');});
      const icon=L.divIcon({className:'place-pin',html:'<svg viewBox="0 0 32 42" aria-hidden="true"><path d="M16 40S2 24 2 16a14 14 0 1 1 28 0c0 8-14 24-14 24Z"/><circle cx="16" cy="16" r="5"/></svg>',iconSize:[32,42],iconAnchor:[16,40]});
      pin=L.marker([point.latitude,point.longitude],{icon,draggable:true,autoPan:false,keyboard:true,title:t('place_pin')}).addTo(map);pin.on('dragend',()=>{const p=pin.getLatLng();setPin(p.lat,p.lng);});map.on('click',e=>setPin(e.latlng.lat,e.latlng.lng));mapText();el('envMapUse').disabled=false;el('envMapStatus').textContent=t('place_map_hint');
      requestAnimationFrame(()=>{if(map){map.invalidateSize();el('envMapCanvas').focus({preventScroll:true});}});
    }catch(e){if(g===mapGeneration)el('envMapStatus').textContent=t('place_map_error');}
  }
  function destroyMap(){++mapGeneration;if(map){map.remove();map=null;pin=null;}el('envMapCanvas').replaceChildren();}
  function init(){
    scope=new AbortController();
    for(const id of ['envCityPick','envOperatorPick'])el(id).removeAttribute('data-i18n');
    document.body.insertAdjacentHTML('beforeend',`<div class="bottom-sheet place-sheet" id="envChoiceModal" role="dialog" aria-modal="true" aria-labelledby="envChoiceTitle"><div class="sheet-handle"></div><div class="sheet-header"><span class="sheet-header__title" id="envChoiceTitle"></span><button class="sheet-header__close" id="envChoiceClose" type="button" data-i18n-attr="aria-label:env_close">×</button></div><div class="place-choice-body"><label class="field__label" for="envChoiceSearch" data-i18n="place_search"></label><input class="field__input" type="search" id="envChoiceSearch" autocomplete="off"><p class="env-help" id="envChoiceStatus" role="status"></p><div class="place-results" id="envChoiceList"></div><p class="place-credit">GeoNames · CC BY 4.0 / MCC-MNC table · MIT</p></div></div>
    <div class="bottom-sheet place-sheet place-map-sheet" id="envMapModal" role="dialog" aria-modal="true" aria-labelledby="envMapTitle"><div class="sheet-handle"></div><div class="sheet-header"><span class="sheet-header__title" id="envMapTitle" data-i18n="place_map_title"></span><button class="sheet-header__close" id="envMapClose" type="button" data-i18n-attr="aria-label:env_close">×</button></div><p class="env-help place-map-help" id="envMapStatus" role="status"></p><div class="place-map-wrap"><div id="envMapCanvas" tabindex="0" data-i18n-attr="aria-label:place_map_hint"></div><div class="place-map-tools"><button type="button" id="envMapZoomIn" aria-label="Zoom in">+</button><button type="button" id="envMapZoomOut" aria-label="Zoom out">−</button><button type="button" id="envMapCenter" data-i18n-attr="aria-label:place_center,title:place_center"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="6"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/></svg></button></div></div><div class="place-map-footer"><output id="envMapPoint" class="place-coordinates"></output><button class="btn btn--primary" id="envMapUse" type="button" data-i18n="place_use"></button></div></div>`);
    el('envRegionCountry').addEventListener('change',()=>regionValues(el('envRegionCountry').value));
    el('envLocationCountry').addEventListener('change',()=>{el('envCityPick').textContent=t('place_city');});
    el('envSimCountry').addEventListener('change',()=>{el('envOperatorPick').textContent=t('place_operator');el('envCountry').value=el('envSimCountry').value.toLowerCase();el('envOperator').value='';el('envCarrier').value='';});
    el('envCityPick').addEventListener('click',e=>choose('city',e.currentTarget));el('envOperatorPick').addEventListener('click',e=>choose('operator',e.currentTarget));el('envMapPick').addEventListener('click',e=>openMap(e.currentTarget));
    el('envChoiceSearch').addEventListener('input',renderChoices);el('envChoiceClose').addEventListener('click',()=>{++choiceGeneration;returnToEnvironment('envChoiceModal');});
    el('envMapClose').addEventListener('click',()=>returnToEnvironment('envMapModal'));el('envMapUse').addEventListener('click',()=>{if(!map||!point)return;updatePoint(point.latitude,point.longitude);returnToEnvironment('envMapModal');});
    el('envMapZoomIn').addEventListener('click',()=>map?.zoomIn());el('envMapZoomOut').addEventListener('click',()=>map?.zoomOut());el('envMapCenter').addEventListener('click',()=>{if(map){const p=map.getCenter();setPin(p.lat,p.lng);}});
    for(const id of ['envLatitude','envLongitude'])el(id).addEventListener('input',coordinates);
    for(const id of ['envChoiceModal','envMapModal']){const observer=new MutationObserver(()=>{if(!el(id).classList.contains('open')){if(id==='envMapModal')destroyMap();else ++choiceGeneration;}});observer.observe(el(id),{attributes:true,attributeFilter:['class']});observers.push(observer);}
    for(const id of ['envChoiceModal','envMapModal'])el(id).addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();returnToEnvironment(id);}else if(e.key==='Tab'){const nodes=[...el(id).querySelectorAll('button:not(:disabled),input:not(:disabled),a[href],[tabindex="0"]')].filter(n=>n.getClientRects().length);if(!nodes.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&(document.activeElement===first||!nodes.includes(document.activeElement))){e.preventDefault();last.focus();}else if(!e.shiftKey&&(document.activeElement===last||!nodes.includes(document.activeElement))){e.preventDefault();first.focus();}}});
    for(const id of ['envChoiceModal','envMapModal'])el(id).addEventListener('sheetdismiss',()=>returnToEnvironment(id));
    el('sheetOverlay').addEventListener('click',e=>{const active=['envChoiceModal','envMapModal'].find(id=>el(id).classList.contains('open'));if(active){e.stopImmediatePropagation();returnToEnvironment(active);}},{capture:true,signal:scope.signal});
    I18N.apply(el('envChoiceModal'));I18N.apply(el('envMapModal'));
  }
  function dispose(){++generation;++choiceGeneration;destroyMap();for(const observer of observers)observer.disconnect();observers=[];scope?.abort();scope=null;choiceRows=[];lastTrigger=null;}
  w.EnvironmentPlaces={init,load,dispose};
})(window);
