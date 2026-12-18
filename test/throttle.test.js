const test = require('node:test');
const assert = require('node:assert/strict');
const { createThrottle } = require('../api/throttle');

test('failed attempts reach the limit and successful login clears it', () => {
  const throttle = createThrottle({ limit: 2, windowMs: 1000 });
  assert.equal(throttle.check('user'), true);
  throttle.record('user');
  throttle.record('user');
  assert.equal(throttle.check('user'), false);
  assert.equal(throttle.check('other'), true);
  throttle.clear('user');
  assert.equal(throttle.check('user'), true);
});
