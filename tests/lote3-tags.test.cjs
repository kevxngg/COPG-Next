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
test('cell and playsrc use the original tag format', async () => {
 const c = await loaded();
 save(c, { cell: { on: true, lac: '12345', ci: '123456789' }, playsrc: true }, null);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:cell=12345,123456789:playsrc');
 const p = c.COPG.listPackages()[0];
 assert.equal(p.playsrc, true);
 assert.deepEqual({ ...p.cell }, { on: true, lac: '12345', ci: '123456789', mcc: '', mnc: '' });
 save(c, { cell: { on: true, lac: '1', ci: '2', mcc: '214', mnc: '07' } });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:cell=1,2,214,07');
 assert.equal(c.COPG.listPackages()[0].cell.mnc, '07');
 save(c, {});
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app');
});
test('invalid cell values fail before any change', async () => {
 const c = await loaded();
 save(c, { playsrc: true }, null);
 const before = JSON.stringify(c.COPG.config);
 for (const bad of [{ lac: '', ci: '1' }, { lac: '16777216', ci: '1' }, { lac: '1', ci: '68719476736' }, { lac: '1', ci: '1', mcc: '21' }, { lac: '1', ci: '1', mnc: '07' }, { lac: '1a', ci: '1' }])
  assert.throws(() => save(c, { cell: { on: true, ...bad } }), JSON.stringify(bad));
 assert.equal(JSON.stringify(c.COPG.config), before);
});
test('cell and playsrc stay device-only and keep unknown tags', async () => {
 const c = await loaded();
 c.COPG.config.PACKAGES_T.push('com.example.app:future=1:cell=9,9');
 save(c, { playsrc: true });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:future=1:playsrc');
 c.COPG.upsertPackage({ pkg: 'com.other.app', type: 'cpu_only', playsrc: true, cell: { on: true, lac: '1', ci: '1' } }, null);
 assert.ok(!/cell|playsrc/.test(c.COPG.config.cpu_spoof.cpu_only_packages[0]));
});
