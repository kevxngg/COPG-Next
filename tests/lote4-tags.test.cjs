const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
async function loaded() {
 const c = { console, setTimeout, clearTimeout, btoa: s => Buffer.from(s).toString('base64') };
 c.window = c; vm.createContext(c);
 vm.runInContext(fs.readFileSync('webroot/js/copg-data.js', 'utf8'), c);
 c.fetch = async url => ({ ok: true, text: async () => url.includes('list.json') ? '{}' : JSON.stringify({ PACKAGES_T: [], PACKAGES_T_DEVICE: {} }) });
 await c.COPG.loadAll(); return c;
}
const edit = { clean: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T' };
const save = (c, extra, editing = edit) => c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T', ...extra }, editing);
const ID = '00112233445566778899aabbccddeeff';
test('drm uses the original tag format (bare drm = L1)', async () => {
 const c = await loaded();
 save(c, { drm: { on: true, level: 'L1', id: '', sys: '' } }, null);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:drm');
 save(c, { drm: { on: true, level: 'l3', id: ID.toUpperCase(), sys: '12345' } });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:drm=L3:drmid=' + ID + ':drmsys=12345');
 assert.deepEqual({ ...c.COPG.listPackages()[0].drm }, { on: true, level: 'L3', id: ID, sys: '12345' });
 save(c, {});
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app');
});
test('drmid or drmsys alone still read as enabled, as in the original', async () => {
 const c = await loaded();
 c.COPG.config.PACKAGES_T.push('com.example.app:drmsys=777');
 const d = c.COPG.listPackages()[0].drm;
 assert.equal(d.on, true); assert.equal(d.level, 'L1'); assert.equal(d.sys, '777');
});
test('invalid drm values fail before any change', async () => {
 const c = await loaded();
 save(c, { drm: { on: true, level: 'L1' } }, null);
 const before = JSON.stringify(c.COPG.config);
 for (const bad of [{ level: 'L4' }, { id: 'abc' }, { id: 'zz' }, { id: 'a'.repeat(130) }, { sys: '12a' }, { sys: '12345678901' }])
  assert.throws(() => save(c, { drm: { on: true, level: 'L1', id: '', sys: '', ...bad } }), JSON.stringify(bad));
 assert.equal(JSON.stringify(c.COPG.config), before);
 assert.ok(c.COPG.validDrmId(ID) && !c.COPG.validDrmId('abc') && c.COPG.validDrmSys('31268') && !c.COPG.validDrmSys(''));
});
test('drm stays device-only and keeps unknown tags', async () => {
 const c = await loaded();
 c.COPG.config.PACKAGES_T.push('com.example.app:future=1:drm=L2:drmid=aa');
 save(c, { playsrc: true });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:future=1:playsrc');
 c.COPG.upsertPackage({ pkg: 'com.other.app', type: 'cpu_only', drm: { on: true, level: 'L1' } }, null);
 assert.ok(!/drm/.test(c.COPG.config.cpu_spoof.cpu_only_packages[0]));
});
