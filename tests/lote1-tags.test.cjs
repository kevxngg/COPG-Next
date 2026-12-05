const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
async function loaded(device = {}) {
 const c = { console, setTimeout, clearTimeout, btoa: s => Buffer.from(s).toString('base64') };
 c.window = c; vm.createContext(c);
 vm.runInContext(fs.readFileSync('webroot/js/copg-data.js', 'utf8'), c);
 c.fetch = async url => ({ ok: true, text: async () => url.includes('list.json') ? '{}' : JSON.stringify({ PACKAGES_T: [], PACKAGES_T_DEVICE: device }) });
 await c.COPG.loadAll(); return c;
}
const edit = { clean: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T' };
test('boot ID tags match the original format: stable, churn and pinned literal', async () => {
 const c = await loaded();
 c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T', bootid: { on: true } }, null);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:bootid');
 assert.deepEqual({ ...c.COPG.listPackages()[0].bootid }, { on: true, churn: false, literal: '' });
 c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T', bootid: { on: true, churn: true } }, edit);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:bootid=rnd');
 c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T', bootid: { on: true, literal: '0F1E2D3C-4B5A-4978-8695-A4B3C2D1E0F9' } }, edit);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:bootid=0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9');
 assert.equal(c.COPG.listPackages()[0].bootid.literal, '0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9');
 const before = JSON.stringify(c.COPG.config);
 assert.throws(() => c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T', bootid: { on: true, literal: 'not-a-uuid' } }, edit));
 assert.equal(JSON.stringify(c.COPG.config), before);
 c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T', bootid: { on: false } }, edit);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app');
});
test('hide developer options uses the original hidedev tag and keeps unknown tags', async () => {
 const c = await loaded();
 c.COPG.config.PACKAGES_T.push('com.example.app:future=1');
 c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T', hidedev: true }, edit);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:future=1:hidedev');
 assert.equal(c.COPG.listPackages()[0].hidedev, true);
 c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'device', deviceKey: 'PACKAGES_T', hidedev: false }, edit);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:future=1');
});
test('identity tags are device-type only', async () => {
 const c = await loaded();
 c.COPG.upsertPackage({ pkg: 'com.example.app', type: 'cpu_only', bootid: { on: true }, hidedev: true }, null);
 assert.ok(!c.COPG.config.cpu_spoof.cpu_only_packages[0].includes('bootid'));
 assert.ok(!c.COPG.config.cpu_spoof.cpu_only_packages[0].includes('hidedev'));
});
