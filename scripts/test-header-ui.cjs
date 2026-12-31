// Source/release contracts; native geometry is checked separately in browser QA.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'app.config.json'), 'utf8'));
const spec = fs.readFileSync(path.join(root, 'APP_SPEC.md'), 'utf8');
assert.equal(spec.match(/^- \*\*Version:\*\* `([^`]+)`/m)?.[1], config.version, 'specification version matches the application');
const targets = process.argv.includes('--source-only') ? ['src/index.template.html'] :
  ['src/index.template.html', 'dist/index.html', 'dist/index.self-extract.html', 'document-scanner.html'];
for (const target of targets) {
  let html = fs.readFileSync(path.join(root, target), 'utf8');
  if (target.includes('self-extract') && !html.includes('class="brand-name"')) {
    const payload = html.match(/<script\b[^>]*id="self-extract-payload"[^>]*>([\s\S]*?)<\/script>/)?.[1]
      || html.match(/['"](H4sI[A-Za-z0-9+/=]+)['"]/)?.[1];
    assert.ok(payload, target + ': gzip payload exists');
    html = zlib.gunzipSync(Buffer.from(payload.trim(), 'base64')).toString('utf8');
  }
  const header = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)[1];
  const overlay = html.match(/<div class="mobile-camera-top">([\s\S]*?)<div class="camera-error"/)[1];
  const help = html.match(/<!-- APP:HELP:BEGIN -->([\s\S]*?)<!-- APP:HELP:END -->/)[1];
  const footer = html.match(/<footer data-bk-footer>([\s\S]*?)<\/footer>/)[1];
  for (const bar of [header, overlay]) {
    assert.ok(!/version-badge|data-app-version|v\d+\.\d+\.\d+/i.test(bar), target + ': no version in the header');
    assert.match(bar, /data-i18n="appName"/);
    assert.match(bar, /data-i18n-aria="help"/);
  }
  assert.match(footer, /href="https:\/\/github\.com\/ttomohisa\/htmlapps-document-scanner" target="_blank" rel="noopener noreferrer"/);
  assert.match(footer, /MIT License/);
  assert.match(help, /<details data-bk-about class="build-details">[\s\S]*<svg class="about-icon"[\s\S]*?<\/details>\s*$/);
  assert.equal(help.match(/<pre [^>]*id="appLicenseText">([\s\S]*?)<\/pre>/)[1].trim().replace(/\r\n/g, '\n'),
    fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').trim().replace(/\r\n/g, '\n'), target + ': full offline license');
  if (target !== 'src/index.template.html') {
    const manifest = JSON.parse(html.match(/<script [^>]*id="buildManifest">([\s\S]*?)<\/script>/)[1]);
    const utc = new Date(manifest.generatedAtUtc).toISOString().slice(0,16).replace('T', ' ') + ' UTC';
    assert.equal(footer.match(/id="footerVersion">([^<]*)</)[1], 'v' + config.version);
    assert.equal(help.match(/id="buildVersion">([^<]*)</)[1], config.version);
    assert.equal(help.match(/id="builtAt">([^<]*)</)[1], utc);
  }

  console.log('PASS header UI: ' + target);
}
