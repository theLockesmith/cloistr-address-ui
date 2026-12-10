'use strict';
// Smoke check, run after the shared smoke script in CI (see .gitlab-ci.yml).
//
// /version.json must name the commit this pipeline built, so a deploy can be
// verified by comparing it with the image's commit. It must be served
// uncached, or after a rollout it would still name the previous build.
const URL_ = process.env.SMOKE_URL || 'http://appundertest:8080';
const expected = process.env.CI_COMMIT_SHA;

(async () => {
  try {
    if (!expected) throw new Error('CI_COMMIT_SHA is not set; nothing to compare against');
    const res = await fetch(`${URL_}/version.json`);
    if (!res.ok) throw new Error(`/version.json returned HTTP ${res.status}`);
    const cache = res.headers.get('cache-control') || '';
    if (!/no-store/.test(cache)) throw new Error(`/version.json Cache-Control is "${cache}", expected no-store`);
    const v = await res.json();
    for (const k of ['commit', 'ref', 'pipeline', 'builtAt']) {
      if (typeof v[k] !== 'string' || v[k] === '') throw new Error(`/version.json has no ${k}`);
    }
    if (v.commit !== expected) throw new Error(`/version.json commit ${v.commit} != CI_COMMIT_SHA ${expected}`);
    console.log(`[smoke] PASS: /version.json names ${v.commit} (pipeline ${v.pipeline}), Cache-Control: ${cache}`);
  } catch (err) {
    console.error(`[smoke] FAIL: ${err.message}`);
    process.exitCode = 1;
  }
})();
