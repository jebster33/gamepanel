'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.GP_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-eco-data-'));
const { ServerManager } = require('../../server/servers/manager');

const ecoTemplate = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'templates', 'eco.json'), 'utf8'));

/** Just enough of a manager for vars(): the Eco template and an empty store. */
function varsFor(serverVars) {
  const fake = {
    template: () => ecoTemplate,
    store: { state: {} },
    workDir: () => '/srv/eco',
  };
  const server = { id: 'eco1', name: 'Eco', templateId: 'eco', memory: 6144, ports: { game: 3000, web: 3001 }, vars: serverVars };
  return ServerManager.prototype.vars.call(fake, server);
}

test('Eco starts in offline mode when no server token is set', () => {
  assert.strictEqual(varsFor({}).ECO_AUTH_ARGS, '-offline');
  assert.strictEqual(varsFor({ ECO_TOKEN: '   ' }).ECO_AUTH_ARGS, '-offline');
});

test('Eco signs in with the server token when one is set', () => {
  assert.strictEqual(varsFor({ ECO_TOKEN: 'abcDEF123456-_.' }).ECO_AUTH_ARGS, '-userToken=abcDEF123456-_.');
});

test('a token with shell characters is not put on the launch line', () => {
  assert.strictEqual(varsFor({ ECO_TOKEN: 'abc12345; rm -rf /' }).ECO_AUTH_ARGS, '-offline');
  assert.strictEqual(varsFor({ ECO_TOKEN: 'abc12345$(id)' }).ECO_AUTH_ARGS, '-offline');
});

test('both Eco launch lines pass the sign-in arguments', () => {
  assert.match(ecoTemplate.startCommand, /\{\{ECO_AUTH_ARGS\}\}/);
  assert.match(ecoTemplate.windows.startCommand, /\{\{ECO_AUTH_ARGS\}\}/);
  assert.ok(ecoTemplate.variables.find((v) => v.name === 'ECO_TOKEN')?.secret);
});
