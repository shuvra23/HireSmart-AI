const test = require('node:test');
const assert = require('node:assert/strict');
const { matchResume, skillEvidence } = require('../api/match');

test('ordinary use of Go is not programming evidence', () => {
  assert.equal(skillEvidence('I plan to go to a programming course.', 'Go'), null);
  assert.equal(matchResume({ required_skills: ['Go'], preferred_skills: [] },
    'I plan to go to a programming course.').score, 0);
});

test('technical context supports short skill names', () => {
  assert.equal(skillEvidence('Built backend services in Go.', 'Go'), 'Built backend services in Go.');
  assert.equal(skillEvidence('Skills: R, Python, SQL', 'R'), 'Skills: R, Python, SQL');
});

test('skill boundaries and evidence are kept in the report', () => {
  const report = matchResume({ required_skills: ['Java', 'SQL'], preferred_skills: ['Docker'] },
    'Built JavaScript apps.\nUsed SQL for reporting.\nWorked with Docker.');
  assert.equal(report.score, 60);
  assert.equal(report.required[0].evidence, null);
  assert.equal(report.required[1].evidence, 'Used SQL for reporting.');
  assert.equal(report.preferred[0].evidence, 'Worked with Docker.');
});
