// Verify the generated standalone UI without requesting camera access.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'app.config.json'), 'utf8'));
const evidence = path.resolve(root, 'test-results/header-ui');
const url = process.env.SCANNER_TEST_URL || pathToFileURL(path.join(root, 'dist/index.html')).href;
const sizes = [[320,420],[320,568],[360,640],[390,844],[735,370],[1360,900]];
async function main() {
  fs.mkdirSync(evidence, {recursive: true});
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    for (const language of ['ja', 'en']) for (const [width, height] of sizes) {
      const phone = width <= 600, compact = width <= 820;
      const context = await browser.newContext({viewport:{width,height}, locale:language, hasTouch:compact, reducedMotion:'reduce'});
      const page = await context.newPage(), errors = [], requests = [];
      const label = [language,width,height].join('-');
      page.setDefaultTimeout(5000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('request', r => { if (/^https?:/.test(r.url()) && !r.isNavigationRequest()) requests.push(r.url()); });
      try {
        await page.goto(url);
        const languageButton = page.locator(phone ? '#mobileLangBtn' : '#langBtn');
        await languageButton.waitFor();
        assert.equal(await page.locator('html').getAttribute('lang'), language);
        const title = page.locator(phone ? '.mobile-camera-title' : '.brand-name');
        const actions = page.locator(phone ? '.mobile-camera-actions' : '.header-actions');
        assert.equal((await title.innerText()).trim(), language === 'ja' ? config.nameJa : config.name);
        const tr = await title.boundingBox(), ar = await actions.boundingBox();
        assert.ok(tr.x + tr.width <= ar.x + 1 && ar.x + ar.width <= width + 1, label + ': header fits');
        assert.ok(await title.evaluate(el => [el, ...el.children].every(n => n.scrollWidth <= n.clientWidth + 1)), label + ': full title');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ': no page overflow');
        for (const selector of ['.local-badge', 'footer', '.drop-prompt']) {
          assert.equal(await page.locator(selector).isVisible(), !compact, label + ': ' + selector);
        }
        assert.equal(await page.locator('#footerVersion').textContent(), 'v' + config.version);
        await page.screenshot({path:path.join(evidence, label + '.png')});
        if (compact) {
          const fallback = page.locator('.file-fallback:visible');
          for (const button of [fallback, page.locator(phone ? '#importRoundBtn' : '#importBtn'),
            page.locator(phone ? '#mobileStartCameraBtn' : '#desktopStartCameraBtn')]) {
            assert.ok(await button.evaluate(el => {
              const r = el.getBoundingClientRect();
              return r.top >= 0 && r.bottom <= innerHeight && r.height >= 44 &&
                el.contains(document.elementFromPoint(r.left + r.width/2, r.bottom - 1));
            }), label + ': picker and camera controls are fully reachable');
          }
          for (const [button, accept] of [[fallback, null], [page.locator(phone ? '#importRoundBtn' : '#importBtn'), 'image/*']]) {
            const picker = page.waitForEvent('filechooser');
            await button.click();
            const chooser = await picker;
            assert.ok(chooser.isMultiple());
            assert.equal(await chooser.element().getAttribute('accept'), accept);
            await chooser.setFiles([]);
          }
        }
        const help = page.locator(phone ? '#mobileHelpBtn' : '#helpBtn');
        const dialog = page.locator('#helpDialog');
        const summary = dialog.locator('.build-details > summary');
        const build = JSON.parse(await page.locator('#buildManifest').textContent());
        const utc = new Date(build.generatedAtUtc).toISOString().slice(0,16).replace('T', ' ') + ' UTC';
        await help.click();
        assert.ok(await dialog.isVisible());
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden');
        assert.equal((await summary.innerText()).trim(), language === 'ja' ? 'アプリ情報' : 'About this app');
        assert.equal(await dialog.locator('#buildVersion').isVisible(), false);
        await summary.click();
        assert.equal(await dialog.locator('#buildVersion').innerText(), config.version);
        assert.equal(await dialog.locator('#builtAt').innerText(), utc);
        await dialog.locator('.license-details > summary').click();
        assert.match(await dialog.locator('#appLicenseText').innerText(), /Copyright \(c\) 2026 ttomohisa/);
        assert.ok(await dialog.locator('.dialog-body').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        assert.ok(await help.evaluate(el => document.activeElement === el));
        await languageButton.click();
        await help.click();
        assert.equal((await summary.innerText()).trim(), language === 'en' ? 'アプリ情報' : 'About this app');
        assert.equal(await dialog.locator('.dialog-body').evaluate(el => el.scrollTop), 0);
        await dialog.locator('.dialog-close').click();
        await languageButton.click();
        await help.click();
        await page.mouse.click(1, 1);
        await dialog.waitFor({state:'hidden'});
        assert.equal(await page.locator('#video').evaluate(v => v.srcObject), null);
        assert.deepEqual(errors, [], label + ': no runtime errors');
        assert.deepEqual(requests, [], label + ': no external requests');
        console.log('PASS ' + label);
      } catch (error) {
        await page.screenshot({path:path.join(evidence, 'failure-' + label + '.png')}).catch(() => {});
        throw error;
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
