/**
 * Guards the first paint in the saved theme against critical-CSS inlining.
 *
 * Inlining keeps only the rules that match the served HTML. That HTML carries no theme class, so
 * `html.dark-theme` is left out and a dark page starts light until the full stylesheet arrives.
 * Playwright cannot see it: the dev server it runs against never inlines.
 *
 * Usage: pnpm test:scripts   (node --test scripts/)
 */

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');

const { targets } = require('../apps/client/project.json');

describe('Production styles', () => {
    it('load before the first paint instead of being inlined in part', () => {
        assert.equal(targets.build.configurations.production.optimization?.styles?.inlineCritical, false);
    });
});
