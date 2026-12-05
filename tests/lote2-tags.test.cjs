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
test('mock, gsf and gaid use the original tag shapes', async () => {
 const c = await loaded();
 save(c, { mock: true, gsf: { on: true }, gaid: { on: true } }, null);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:mock:gsf:gaid');
 const p = c.COPG.listPackages()[0];
 assert.equal(p.mock, true);
 assert.deepEqual({ ...p.gsf }, { on: true, literal: '' });
 assert.deepEqual({ ...p.gaid }, { on: true, literal: '' });
 save(c, { gsf: { on: true, literal: '3812345678901234567' }, gaid: { on: true, literal: '38400000-8CF0-41BD-B23E-10B96E40000D' } });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:gsf=3812345678901234567:gaid=38400000-8cf0-41bd-b23e-10b96e40000d');
 assert.equal(c.COPG.listPackages()[0].gaid.literal, '38400000-8cf0-41bd-b23e-10b96e40000d');
 save(c, {});
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app');
});
test('invalid literals fail before any change', async () => {
 const c = await loaded();
 save(c, { mock: true }, null);
 const before = JSON.stringify(c.COPG.config);
 for (const bad of ['0123', '9223372036854775808', '12a', '-5']) assert.throws(() => save(c, { gsf: { on: true, literal: bad } }), bad);
 assert.throws(() => save(c, { gaid: { on: true, literal: 'not-a-uuid' } }));
 assert.equal(JSON.stringify(c.COPG.config), before);
 assert.equal(c.COPG.validGsfId('9223372036854775807'), true);
 assert.equal(c.COPG.validGsfId('9223372036854775808'), false);
});
test('google identifier tags keep unknown tags and stay device-only', async () => {
 const c = await loaded();
 c.COPG.config.PACKAGES_T.push('com.example.app:future=1:gsf=77');
 save(c, { mock: true });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:future=1:mock');
 c.COPG.upsertPackage({ pkg: 'com.other.app', type: 'cpu_only', mock: true, gsf: { on: true }, gaid: { on: true } }, null);
 assert.ok(!/mock|gsf|gaid/.test(c.COPG.config.cpu_spoof.cpu_only_packages[0]));
});
