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
const ALL = { refresh: '120', dpi: '480', imei: '356938035643809', imsi: '214070123456789', iccid: '8934071234567890123', wifimac: '02:1a:7d:3c:9e:41', btmac: '02-5B-C2-18-6F-A0', proxy: 'my-proxy.lan:8080', hidevpn: true, allowss: true };
test('tweaks are written in the native tag format and read back', async () => {
 const c = await loaded();
 save(c, { tweaks: ALL }, null);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:refresh=120:dpi=480:imei=356938035643809:imsi=214070123456789:iccid=8934071234567890123:wifimac=02-1A-7D-3C-9E-41:btmac=02-5B-C2-18-6F-A0:proxy=my-proxy.lan-8080:hidevpn:allowss');
 const t = c.COPG.listPackages()[0].tweaks;
 assert.equal(t.wifimac, '02:1A:7D:3C:9E:41'); assert.equal(t.proxy, 'my-proxy.lan:8080'); assert.equal(t.hidevpn, true); assert.equal(t.refresh, '120');
 save(c, { tweaks: {} });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app');
});
test('older callers without form.tweaks keep the tags; invalid values are refused', async () => {
 const c = await loaded();
 c.COPG.config.PACKAGES_T.push('com.example.app:dpi=320:hidevpn');
 save(c, { cow: true });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:dpi=320:hidevpn:cow');
 for (const bad of [{ refresh: '500' }, { dpi: '90' }, { imei: '12ab' }, { wifimac: '02:1A' }, { proxy: 'host' }, { proxy: 'a b:80' }, { proxy: 'h:70000' }])
  assert.throws(() => save(c, { tweaks: bad }), /invalid_tweak/);
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:dpi=320:hidevpn:cow');
});
test('malformed tags are not shown as set', async () => {
 const c = await loaded();
 c.COPG.config.PACKAGES_T.push('com.example.app:refresh=999:imei=x:wifimac=zz');
 const t = c.COPG.listPackages()[0].tweaks;
 assert.equal(t.refresh, ''); assert.equal(t.imei, ''); assert.equal(t.wifimac, '');
});
test('ram=, nothermal, gamemode and hdr round-trip; unknown tags survive', async () => {
 const c = await loaded();
 c.COPG.config.PACKAGES_T.push('com.example.app:dpi=320:futuretag=7:ram=12:nothermal:gamemode:hdr:cow');
 const t = c.COPG.listPackages()[0].tweaks;
 assert.equal(t.ram, '12'); assert.equal(t.nothermal, true); assert.equal(t.gamemode, true); assert.equal(t.hdr, true);
 // the editor sends back what it read → same tags, unknown 'futuretag=7' kept
 save(c, { cow: true, tweaks: { ...t } });
 const line = c.COPG.config.PACKAGES_T[0];
 assert.equal(line, 'com.example.app:futuretag=7:cow:dpi=320:ram=12:nothermal:gamemode:hdr');
 const again = c.COPG.listPackages()[0].tweaks;
 assert.deepEqual([again.ram, again.nothermal, again.gamemode, again.hdr], ['12', true, true, true]);
 // turning them off removes only those tags
 save(c, { cow: true, tweaks: { ...again, ram: '', nothermal: false, gamemode: false, hdr: false } });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:futuretag=7:cow:dpi=320');
 // older callers (no form.tweaks) keep them untouched
 c.COPG.config.PACKAGES_T[0] = 'com.example.app:ram=6:hdr';
 save(c, { cow: true });
 assert.equal(c.COPG.config.PACKAGES_T[0], 'com.example.app:ram=6:hdr:cow');
});
test('ram must be a whole number of GB between 1 and 32', async () => {
 const c = await loaded();
 for (const ok of ['1', '4', '24', '32']) assert.deepEqual([...c.COPG.tweakTags({ ram: ok })], ['ram=' + ok]);
 for (const bad of ['0', '33', '012', '8.5', '-4', 'x']) assert.throws(() => c.COPG.tweakTags({ ram: bad }), /invalid_tweak:ram/);
 c.COPG.config.PACKAGES_T.push('com.example.app:ram=64');
 assert.equal(c.COPG.listPackages()[0].tweaks.ram, '');
});
test('package editor and lang files carry the new tweak rows', () => {
 const m = fs.readFileSync('webroot/js/modals.js', 'utf8');
 for (const id of ['Ram', 'Nothermal', 'Gamemode', 'Hdr']) { assert.ok(m.includes(`TW_ROW('${id}'`), id); assert.ok(m.includes(`'pf${id}Row'`), id + ' hidden for non-device types'); }
 assert.ok(m.includes("Ram: { ram: 'pfTwRam' }"));
 for (const f of fs.readdirSync('webroot/js/lang')) {
  const s = fs.readFileSync('webroot/js/lang/' + f, 'utf8');
  for (const k of ['pkg_t_ram', 'tw_ram', 'info_ram_msg', 'pkg_t_nothermal', 'info_nothermal_msg', 'pkg_t_gamemode', 'info_gamemode_msg', 'pkg_t_hdr', 'info_hdr_msg']) assert.match(s, new RegExp('\\n\\s*' + k + '\\s*:'), f + ' ' + k);
 }
});
