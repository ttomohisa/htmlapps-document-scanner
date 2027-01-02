'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {setTimeout:sleep} = require('node:timers/promises');

// A successful deploy action is not proof of byte parity. Wait briefly for
// the public CDN; never publish a Release with different Pages HTML.
async function verifyPages(dir, {request = fetch, wait = sleep} = {}) {
  const base = 'https://ttomohisa.github.io/htmlapps-document-scanner/';
  const names = ['index.html', 'index.self-extract.html'];
  const expected = names.map(name => readFileSync(join(dir, name)));
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const files = await Promise.all(names.map(async name => {
        const response = await request(base + name, {cache:'no-store', signal:AbortSignal.timeout(15000)});
        assert.equal(response.status, 200, 'GitHub Pages did not serve ' + name);
        return Buffer.from(await response.arrayBuffer());
      }));
      assert.ok(files.every((file,index) => file.equals(expected[index])), 'Live Pages HTML differs from verified build');
      return;
    } catch (error) {
      if (attempt === 6) throw new Error('Unable to confirm live Pages bytes. Retry the original failed job; do not change tags or assets.', {cause:error});
      await wait(5000);
    }
  }
}
if (require.main === module) verifyPages(process.argv[2]).catch(error => {
  console.error(error.message, error.cause?.message || ''); process.exitCode = 1;
});
module.exports = {verifyPages};
