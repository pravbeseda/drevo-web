/**
 * Guards the shape of the Pages deploy in coverage.yml.
 *
 * "Re-run failed jobs" repeats every step of the failed job. When the job that
 * deploys also uploads the `github-pages` artifact, the re-run uploads a second
 * one, and `actions/deploy-pages` then fails on the duplicate — so a failed
 * deploy could never be retried without rerunning the whole suite (#610).
 *
 * Usage: node scripts/check-pages-workflow.js [path-to-workflow]
 */

const fs = require('fs');
const yaml = require('js-yaml');
const path = require('path');

const workflowPath = process.argv[2] ?? path.join(__dirname, '..', '.github', 'workflows', 'coverage.yml');

const jobs = yaml.load(fs.readFileSync(workflowPath, 'utf8')).jobs;
const failures = [];

const check = (description, condition) => {
    if (!condition) {
        failures.push(description);
    }
};

const usesAction = (job, action) => (job.steps ?? []).some(step => (step.uses ?? '').startsWith(`${action}@`));
const jobIdsUsing = action => Object.keys(jobs).filter(id => usesAction(jobs[id], action));

const uploadJobs = jobIdsUsing('actions/upload-pages-artifact');
const deployJobs = jobIdsUsing('actions/deploy-pages');

check('exactly one job uploads the Pages artifact', uploadJobs.length === 1);
check('exactly one job deploys to Pages', deployJobs.length === 1);

if (uploadJobs.length === 1 && deployJobs.length === 1) {
    const [uploadJob] = uploadJobs;
    const [deployJob] = deployJobs;

    check(
        `the deploy job \`${deployJob}\` does not upload the artifact itself, so re-running it finds a single one`,
        deployJob !== uploadJob,
    );
    check(
        `the deploy job \`${deployJob}\` needs \`${uploadJob}\`, so the artifact exists before it runs`,
        [jobs[deployJob].needs ?? []].flat().includes(uploadJob),
    );
}

if (failures.length > 0) {
    console.error(`${workflowPath}: the Pages deploy lost an invariant\n`);
    for (const failure of failures) {
        console.error(`  ✗ ${failure}`);
    }
    process.exit(1);
}

console.log(`${workflowPath}: the Pages deploy is a separate job`);
