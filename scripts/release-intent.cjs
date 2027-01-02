'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync, appendFileSync} = require('node:fs');
const {isBump} = require('../.github/scripts/release.cjs');
// Generated artifacts are also publication inputs: a manual edit must not
// silently replace a same-version file. Tests and documentation alone may change.
const buildInputs = ['src', 'app.config.json', 'dependencies.json', 'build-standalone.ps1',
  'build-standalone.bat', 'scripts/expand-app-info.ps1', 'LICENSE',
  'THIRD_PARTY_NOTICES.md', 'dist', 'document-scanner.html'];
function shouldPublish(previous, current, inputsChanged) {
  if (isBump(previous, current)) return true;
  assert.ok(!inputsChanged, 'App build or distribution inputs changed; increase app.config.json version.');
  return false;
}
function changedInputs(before, after) {
  for (const ref of [before, after]) assert.match(ref, /^(?!0{40})[a-f0-9]{40}$/, 'Missing exact comparison SHA');
  return Boolean(execFileSync('git', ['diff', '--name-only', before, after, '--', ...buildInputs], {encoding:'utf8'}).trim());
}
function run() {
  const env = process.env;
  const {version} = JSON.parse(readFileSync('app.config.json', 'utf8'));
  // Manual runs validate/package only. Retry the original push to retain exact bytes.
  let publish = false;
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch') {
    assert.ok(['push', 'pull_request'].includes(env.GITHUB_EVENT_NAME), 'Unexpected release event');
    const before = env.RELEASE_BEFORE;
    const changed = changedInputs(before, env.GITHUB_SHA);
    const previous = JSON.parse(execFileSync('git', ['show', before + ':app.config.json'], {encoding:'utf8'})).version;
    publish = shouldPublish(previous, version, changed);
  } else {
    isBump(version, version);
  }
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, 'publish=' + publish + '\n');
  console.log(publish ? 'Version increased.' : 'No new publication required.');
}
if (require.main === module) run();
module.exports = {buildInputs, changedInputs, shouldPublish};
