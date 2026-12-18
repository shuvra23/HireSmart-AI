const { matchResume } = require('./match');

const verbs = {
  developing: 'Developed', building: 'Built', creating: 'Created',
  managing: 'Managed', leading: 'Led', designing: 'Designed',
  implementing: 'Implemented', testing: 'Tested', maintaining: 'Maintained',
};

function improvementSuggestions(text, job) {
  const lines = text.split(/\r?\n/);
  const suggestions = [];
  const guidance = [];
  const cleanText = text.trim();
  const words = cleanText ? cleanText.split(/\s+/).length : 0;
  const hasEmail = /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(text);
  const headings = lines.filter((line) => /^(summary|profile|objective|experience|work experience|employment|education|skills|technical skills|projects|certifications)\b/i.test(line.trim())).length;
  const bullets = lines.filter((line) => /^\s*[-•*▪]/.test(line)).length;
  const measurable = /\b\d+(?:\.\d+)?\s*(?:%|percent|x|k|m|million|thousand|hours?|days?|users?|customers?|projects?)\b/i.test(text);
  if (!hasEmail) guidance.push({ id: 'contact', priority: 'high', title: 'Add contact information', detail: 'Include a professional email address and one location or portfolio link so recruiters can reach you.' });
  if (headings < 2) guidance.push({ id: 'headings', priority: 'high', title: 'Add clear section headings', detail: 'Use headings such as Summary, Experience, Education, and Skills to make your CV easier to scan.' });
  if (bullets < 2) guidance.push({ id: 'bullets', priority: 'medium', title: 'Use concise bullet points', detail: 'Break long paragraphs into short bullets that start with an action and explain the result.' });
  if (words < 80) guidance.push({ id: 'readable-text', priority: 'high', title: 'Add more readable detail', detail: 'The extracted CV contains little text. Check the upload, then add enough context for each recent role.' });
  if (!measurable) guidance.push({ id: 'evidence', priority: 'medium', title: 'Show evidence of impact', detail: 'Add a measurable result when it is true, such as time saved, users supported, or work completed.' });
  if (job) {
    const report = matchResume(job, text);
    const missing = [...report.required, ...report.preferred].filter((item) => !item.evidence).map((item) => item.skill);
    if (missing.length) guidance.push({ id: 'job-match', priority: 'high', title: 'Review missing job phrases', detail: `${missing.slice(0, 5).join(', ')} ${missing.length === 1 ? 'does' : 'do'} not appear in your CV. Add them only when they reflect real experience.` });
  }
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
  return { suggestions, guidance, missingSkills, report, health: { words, hasEmail, headings, bullets, measurable } };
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
