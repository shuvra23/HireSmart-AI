const test = require('node:test');
const assert = require('node:assert/strict');
const { improvementSuggestions, applySuggestions } = require('../api/improve');

test('suggestions rewrite only claims present in the source CV', () => {
  const original = 'Responsible for building APIs with Node.js.\nUtilized SQL for reports.\nNo experience with Docker.';
  const { suggestions, missingSkills } = improvementSuggestions(original, { required_skills: ['Node.js', 'Docker'], preferred_skills: [] });
  assert.equal(suggestions[0].replacement, 'Built APIs with Node.js.');
  assert.equal(suggestions[1].replacement, 'Used SQL for reports.');
  assert.deepEqual(missingSkills, ['Docker']);
  assert.equal(applySuggestions(original, suggestions, [suggestions[0].id]), 'Built APIs with Node.js.\nUtilized SQL for reports.\nNo experience with Docker.');
});

test('unknown or unaccepted suggestions do not change a CV', () => {
  const original = 'Responsible for testing web apps.';
  const { suggestions } = improvementSuggestions(original);
  assert.equal(applySuggestions(original, suggestions, ['unknown']), original);
  assert.equal(applySuggestions(original, suggestions, []), original);
});
