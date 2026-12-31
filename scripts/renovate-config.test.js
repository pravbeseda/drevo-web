/**
 * Tests that Renovate offers patches of Angular and Nx while their minors and majors are off (#692).
 *
 * Renovate offers the newest version only, so a new minor hides the patches of the current one unless
 * `separateMinorPatch` is set. It reads that before it looks versions up, when no update has a type yet:
 * in a rule with `matchUpdateTypes` the setting is accepted and does nothing.
 *
 * Usage: pnpm test:scripts   (node --test scripts/)
 */

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { describe, it } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(path.join(__dirname, '..', 'renovate.json5'), 'utf8');
/** JSON5 is a subset of JavaScript, so it takes no parser of its own. */
const { packageRules } = runInNewContext(`(${source})`);

const rulesFor = name =>
    packageRules.filter(rule => rule.matchPackageNames?.some(pattern => path.matchesGlob(name, pattern)));

const isSeparatedBeforeLookup = name =>
    rulesFor(name).some(rule => rule.separateMinorPatch === true && !rule.matchUpdateTypes);

const isOff = (name, updateType) =>
    rulesFor(name).some(
        rule =>
            rule[updateType]?.enabled === false ||
            (rule.enabled === false && (rule.matchUpdateTypes?.includes(updateType) ?? true)),
    );

describe('Renovate rules for Angular and Nx', () => {
    for (const name of ['@angular/core', '@angular/cli', '@angular-devkit/build-angular', 'nx', '@nx/angular']) {
        it(`offers patches of ${name}, whatever minor is out`, () => {
            assert.equal(isSeparatedBeforeLookup(name), true);
            assert.equal(isOff(name, 'patch'), false);
        });

        it(`leaves minors and majors of ${name} to nx migrate`, () => {
            assert.equal(isOff(name, 'minor'), true);
            assert.equal(isOff(name, 'major'), true);
        });
    }
});
