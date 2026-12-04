const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function element(attrs = {}) {
  const classes = new Set();
  return {attrs: {...attrs}, children: [], classList: {
    toggle(k, on) { on ? classes.add(k) : classes.delete(k); },
    contains(k) { return classes.has(k); },
  }, getAttribute(k) { return this.attrs[k] ?? null; },
  setAttribute(k,v) { this.attrs[k] = String(v); },
  removeAttribute(k) { delete this.attrs[k]; },
  querySelectorAll() { return this.children; },
  contains(el) { return this.children.includes(el); },
  focus() { this.focused = true; }};
}
function setup() {
  const devices = element(), packages = element();
  devices.id = 'libDevices'; packages.id = 'libPackages';
  const tabs = ['devices', 'packages'].map(key => {
    const e = element(); e.dataset = {libTab:key}; return e;
  });
  const doc = {activeElement:null, querySelectorAll(selector) {
    return selector === '.lib-panel' ? [devices,packages] : tabs;
  }};
  const ctx = {document:doc}; ctx.window=ctx; vm.createContext(ctx);
  const source='webroot/js/library-panels.js';
  if (fs.existsSync(source)) vm.runInContext(fs.readFileSync(source,'utf8'),ctx);
  assert.equal(typeof ctx.LibraryPanels?.activate, 'function', 'Library needs retained panels with focus management');
  return {devices,packages,tabs,doc,api:ctx.LibraryPanels};
}

test('inactive panel cannot be reached by keyboard and restores original tab order', () => {
  const {devices,packages,tabs,api}=setup();
  const normal=element(), custom=element({tabindex:'2'});
  packages.children.push(normal,custom);
  api.activate('devices'); api.activate('devices');
  assert.equal(normal.getAttribute('tabindex'),'-1');
  assert.equal(custom.getAttribute('tabindex'),'-1');
  assert.equal(packages.getAttribute('aria-hidden'),'true');
  assert.equal(packages.getAttribute('tabindex'),'-1', 'hidden scroll surface itself must not take Tab focus');
  api.activate('packages');
  assert.equal(normal.getAttribute('tabindex'),null);
  assert.equal(custom.getAttribute('tabindex'),'2');
  assert.equal(packages.classList.contains('active'),true);
  assert.equal(devices.classList.contains('active'),false);
  assert.equal(tabs[1].getAttribute('aria-pressed'),'true');
});

test('switching away from a focused control moves focus to the incoming tab', () => {
  const {devices,tabs,doc,api}=setup();
  const input=element();devices.children.push(input);doc.activeElement=input;
  api.activate('packages');
  assert.equal(tabs[1].focused,true);
  assert.equal(input.getAttribute('tabindex'),'-1');
});

test('controls added by a later list render are included on the next switch', () => {
  const {packages,api}=setup();api.activate('packages');
  const added=element();packages.children.push(added);
  api.activate('devices');assert.equal(added.getAttribute('tabindex'),'-1');
  api.activate('packages');assert.equal(added.getAttribute('tabindex'),null);
});
