'use strict';

// A 404 can also mean the token cannot see Pages. Only a readable repository
// that explicitly reports has_pages: false is grounds for a successful skip.
const { appendFileSync } = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');

async function pagesReady({ api, repository, token, request = fetch, wait = sleep }) {
  const base = `${api}/repos/${repository}`;
  async function get(path) {
    for (let attempt = 1; ; attempt++) {
      let response;
      try {
        response = await request(base + path, {
          headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(15000)
        });
      } catch (cause) {
        if (attempt === 3) throw new Error('GitHub Pages settings could not be reached after 3 attempts.', { cause });
      }
      if (response) {
        const { status, headers } = response;
        if (status === 200 || status === 404) return response;
        const limited = status === 403 && (headers.has('retry-after') || headers.get('x-ratelimit-remaining') === '0');
        if (attempt === 3 || !(limited || status === 408 || status === 429 || status >= 500))
          throw new Error(`GitHub API returned HTTP ${status} for ${base + path}; check permissions, rate limits and service status.`);
      }
      const delay = Number(response?.headers.get('retry-after')) || attempt;
      // Do not retry early when GitHub requests a longer delay than this probe allows.
      if (delay > 15) throw new Error(`GitHub API requested a retry after ${delay}s. Retry the job later.`);
      await wait(delay * 1000);
    }
  }
  const site = await get('/pages');
  if (site.status === 200) {
    const details = await site.json();
    if (typeof details?.html_url !== 'string' || !details.html_url.startsWith('https://')) {
      throw new Error('GitHub Pages returned malformed settings metadata.');
    }
    return true;
  }
  const repo = await get('');
  if (repo.status === 200 && (await repo.json()).has_pages === false) return false;
  throw new Error('GitHub Pages returned 404, but the repository did not confirm Pages is disabled. Check Pages settings and token permissions.');
}

if (require.main === module) {
  const env = process.env;
  pagesReady({ api: env.GITHUB_API_URL, repository: env.GITHUB_REPOSITORY, token: env.GH_TOKEN })
    .then(ready => {
      appendFileSync(env.GITHUB_OUTPUT, `ready=${ready}\n`);
      if (!ready) appendFileSync(env.GITHUB_STEP_SUMMARY,
        'GitHub Pages is disabled. Enable **Settings → Pages → Source → GitHub Actions**, then re-run the original main publication workflow while its verified artifact is retained. Never regenerate different same-version bytes.\n');
    }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { pagesReady };
