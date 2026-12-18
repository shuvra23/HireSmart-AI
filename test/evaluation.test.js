const test = require('node:test');
const assert = require('node:assert/strict');
const cases = require('./fixtures/match-cases.json');
const { evaluate } = require('../api/evaluate');

test('matcher handles representative skill evidence and false positives', () => {
  const result = evaluate(cases);
  assert.equal(result.cases, 14);
  assert.equal(result.falsePositive, 0, JSON.stringify(result));
  assert.equal(result.falseNegative, 0, JSON.stringify(result));
});
