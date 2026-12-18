const { matchResume } = require('./match');

const verbs = {
  developing: 'Developed', building: 'Built', creating: 'Created',
  managing: 'Managed', leading: 'Led', designing: 'Designed',
  implementing: 'Implemented', testing: 'Tested', maintaining: 'Maintained',
};

function improvementSuggestions(text, job) {
  const lines = text.split(/\r?\n/);
  const suggestions = [];
  lines.forEach((line, lineIndex) => {
    if (!line.trim() || suggestions.length >= 12) return;
    const action = line.match(/^(\s*(?:[-•]\s*)?)responsible for (developing|building|creating|managing|leading|designing|implementing|testing|maintaining)\s+(.+)$/i);
    let replacement;
    let reason;
    if (action) {
      replacement = `${action[1]}${verbs[action[2].toLowerCase()]} ${action[3]}`;
      reason = 'Lead with the action already described in your CV.';
    } else if (/\butilized\b/i.test(line)) {
      replacement = line.replace(/\butilized\b/gi, (word) => word[0] === 'U' ? 'Used' : 'used');
      reason = 'Use a simpler verb with the same meaning.';
    } else if (/\bin order to\b/i.test(line)) {
      replacement = line.replace(/\bin order to\b/gi, 'to');
      reason = 'Remove unnecessary words while keeping the claim.';
    } else if (/[ \t]{2,}|[ \t]+$/.test(line)) {
      replacement = line.replace(/[ \t]{2,}/g, ' ').trimEnd();
      reason = 'Make the spacing easier to read.';
    }
    if (replacement && replacement !== line) suggestions.push({ id: `line-${lineIndex}`, lineIndex, original: line, replacement, reason });
  });
  const report = job ? matchResume(job, text) : null;
  const missingSkills = report ? [...report.required, ...report.preferred].filter((item) => !item.evidence).map((item) => item.skill) : [];
  return { suggestions, missingSkills, report };
}

function applySuggestions(text, suggestions, acceptedIds) {
  const selected = new Set(acceptedIds);
  const lines = text.split(/\r?\n/);
  for (const suggestion of suggestions) {
    if (selected.has(suggestion.id) && lines[suggestion.lineIndex] === suggestion.original) {
      lines[suggestion.lineIndex] = suggestion.replacement;
    }
  }
  return lines.join('\n');
}

module.exports = { improvementSuggestions, applySuggestions };
