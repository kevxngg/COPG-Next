/* Lazy, country-scoped catalogs. No network request until a selector opens. */
(function(w){
  const cache=new Map(),index=new Map();
  const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
  function json(path){if(!cache.has(path))cache.set(path,fetch(path).then(r=>{if(!r.ok)throw Error('Catalog unavailable');return r.json();}).catch(e=>{cache.delete(path);throw e;}));return cache.get(path);}
  function valid(code){if(!/^[A-Z]{2}$/.test(code))throw Error('Invalid country');return code;}
  const countries=()=>json('data/places/countries.json').then(rows=>{for(const row of rows)index.set(row.code,row);return rows;});
  function region(code){const c=index.get(code);if(!c)return null;return {code:c.code,locale:c.languages[0],languages:c.languages,zones:c.zones,timezone:c.timezone,center:c.center};}
  function regionForLocale(locale,timezone){let code='';try{code=new Intl.Locale(locale).region||'';}catch(e){}return {...(region(code)||{}),code,locale,timezone};}
  const cityCache=new Map();
  async function cities(code){valid(code);if(!cityCache.has(code))cityCache.set(code,(async()=>{const rows=await json('data/places/cities/'+code+'.json');for(let i=0;i<rows.length;i++){rows[i]._q=fold(rows[i].name+' '+rows[i].area);if(i&&i%1000===0)await new Promise(r=>setTimeout(r,0));}return rows;})().catch(e=>{cityCache.delete(code);throw e;}));return cityCache.get(code);}
  async function operators(code){valid(code);const all=await json('data/places/operators.json');const rows=all[code]||[];for(const r of rows)if(!r._q)r._q=fold(r.label+' '+r.operator);return rows;}
  function search(rows,query,limit=60){const words=fold(query).trim().split(/\s+/).filter(Boolean),found=[];for(const r of rows){if(words.every(q=>(r._q||fold(r.name)).includes(q))){found.push(r);if(found.length>=Math.min(100,limit))break;}}return found;}
  w.PlaceData={countries,region,regionForLocale,cities,operators,search,fold};
})(window);
