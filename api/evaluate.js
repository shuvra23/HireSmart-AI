const { skillEvidence } = require('./match');

function evaluate(cases) {
  const counts = { truePositive: 0, trueNegative: 0, falsePositive: 0, falseNegative: 0 };
  for (const item of cases) {
    const found = Boolean(skillEvidence(item.cv, item.skill));
    const key = found ? (item.expected ? 'truePositive' : 'falsePositive') : (item.expected ? 'falseNegative' : 'trueNegative');
    counts[key]++;
  }
  const precision = counts.truePositive / (counts.truePositive + counts.falsePositive || 1);
  const recall = counts.truePositive / (counts.truePositive + counts.falseNegative || 1);
  return { cases: cases.length, ...counts, precision, recall };
}

module.exports = { evaluate };
