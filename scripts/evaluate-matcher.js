const cases = require('../test/fixtures/match-cases.json');
const { evaluate } = require('../api/evaluate');

console.log(evaluate(cases));
