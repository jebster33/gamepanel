'use strict';

// The settings tabs, the custom dropdowns and the demo locks.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const os = require('os');

// The panel's scripts are browser modules; copied to .mjs, Node loads them as modules too.
function tabs() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gp-tabs-')), 'settings-tabs.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/js/pages/settings-tabs.js'), file);
  return import(pathToFileURL(file).href);
}

test('settings: every card on the page has a tab, and System sits outside them', async () => {
  const { CARD_TAB, SETTINGS_TABS } = await tabs();
  const ids = new Set(SETTINGS_TABS.map(([id]) => id));
  for (const tab of Object.values(CARD_TAB)) assert.ok(ids.has(tab), `unknown tab ${tab}`);
  const sources = ['public/js/pages/settings.js', 'public/js/pages/ext-settings.js'].map(read).join('\n');
  // infra2.js also draws a server's Storage tab; only the card it adds to Settings counts here.
  const cards = [...sources.matchAll(/class="card[^"]*" id="([^"$]+)"/g), ...read('public/js/pages/infra2.js').matchAll(/box\.id = '([^']+)'/g)].map((m) => m[1]);
  assert.ok(cards.length > 20, 'found the settings cards');
  for (const id of cards) if (id !== 'system') assert.ok(CARD_TAB[id], `settings card #${id} has no tab`);
  const html = read('public/js/pages/settings.js');
  const body = html.indexOf('id="settings-body"');
  const end = html.indexOf('<!-- Stays at the bottom of every tab. -->');
  assert.ok(body > 0 && end > html.indexOf('id="password"') && html.indexOf('id="system"') > end, 'System comes after the tabbed cards');
});

test('settings: links from elsewhere (palette, other pages) open the right tab', async () => {
  const { CARD_TAB, tabFor } = await tabs();
  const palette = read('public/js/ui/palette.js');
  const ids = [...palette.matchAll(/\['([a-z0-9-]+)', '[^']+'\],/g)].map((m) => m[1]).filter((id) => /^[a-z]/.test(id));
  for (const id of ['notifications', 'https', 'integrations', 'discord-bot', 'cloud']) {
    assert.ok(ids.includes(id), `palette lists ${id}`);
    assert.ok(CARD_TAB[id]);
  }
  assert.strictEqual(tabFor('integrations'), 'integrations');
  assert.strictEqual(tabFor('discord-bot'), 'alerts');
  assert.strictEqual(tabFor('something-new'), 'general');
});

test('dropdowns: started once, skip multi-selects, keep the real select in step', () => {
  const main = read('public/js/main.js');
  assert.match(main, /import \{ enhanceSelects \} from '\.\/ui\/select\.js';/);
  assert.match(main, /\nenhanceSelects\(\);/);
  const src = read('public/js/ui/select.js');
  assert.match(src, /select\.multiple \|\| select\.size > 1/);
  for (const prop of ['value', 'selectedIndex', 'disabled']) assert.ok(src.includes(`'${prop}'`), `follows .${prop}`);
  assert.match(src, /new Event\('change', \{ bubbles: true \}\)/);
  const css = read('public/css/style.css');
  assert.match(css, /select\.gp-select-native \{/);
  assert.match(css, /\.gp-select-menu \{/);
});

test('de-bloat: no Live pill, the connection note only shows when it drops', () => {
  const css = read('public/css/style.css');
  assert.doesNotMatch(css, /content: "Live"/);
  assert.match(css, /\.conn-dot\.offline \{\n  display: inline-flex;/);
  const live = read('public/js/core/live.js');
  assert.match(live, /classList\.add\('offline'\)/);
  assert.doesNotMatch(read('public/index.html'), /Panel online/);
});

test('demo: ports and sensitive settings are locked', () => {
  const mock = read('demo/mock.js');
  for (const id of ['https', 'sftp', 'integrations', 'oauth', 'password']) assert.ok(mock.includes(`'${id}'`), `locks #${id}`);
  assert.match(mock, /#s-port-start, #s-port-end, \[data-port\]/);
  assert.match(read('demo/demo.css'), /\.demo-lock \{/);
});
