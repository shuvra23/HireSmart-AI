function normalizeSkill(skill) {
  return skill.trim().toLowerCase().replace(/\s+/g, ' ');
}

// These names are also ordinary words or letters. Require a technical context
// before treating them as evidence of a programming skill.
const ambiguousSkills = new Set(['go', 'r', 'c', 'react', 'excel']);
const technicalContext = /\b(skills?|technologies|tech stack|languages?|programming|programmed|software|developer|development|backend|frontend|engineer|engineering|embedded|code|coded|coding|built|api|microservices?|golang|statistical|analytics?|analysis|spreadsheet|financial|data science)\b/i;

function skillEvidence(text, skill) {
  const normalized = normalizeSkill(skill);
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const match = lines.find((line) => {
    const lower = line.toLowerCase();
    if (ambiguousSkills.has(normalized) && !technicalContext.test(line)) return false;
    let index = lower.indexOf(normalized);
    while (index !== -1) {
      const before = lower[index - 1] || '';
      const after = lower[index + normalized.length] || '';
      const following = lower.slice(index);
      const preceding = lower.slice(Math.max(0, index - 50), index);
      const commonUse = (normalized === 'go' && /^go\s+to\b/.test(following)) ||
        (normalized === 'react' && /^react\s+to\b/.test(following)) ||
        (normalized === 'excel' && /^excel\s+in\b/.test(following)) ||
        (normalized === 'r' && /^r\s*&\s*d\b/.test(following)) ||
        (normalized === 'c' && /^c\+\+/.test(following));
      const negated = /(?:no experience (?:with|in)|not experienced (?:with|in)|without experience (?:with|in))\s*$/.test(preceding);
      if (!commonUse && !negated && !/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) return true;
      index = lower.indexOf(normalized, index + 1);
    }
    return false;
  });
  return match ? match.slice(0, 240) : null;
}

function matchResume(job, text) {
  const required = job.required_skills.map((skill) => ({ skill, evidence: skillEvidence(text, skill) }));
  const preferred = job.preferred_skills.map((skill) => ({ skill, evidence: skillEvidence(text, skill) }));
  const requiredScore = required.length ? required.filter((item) => item.evidence).length / required.length : 0;
  const preferredScore = preferred.length ? preferred.filter((item) => item.evidence).length / preferred.length : 0;
  const score = Math.round(100 * (preferred.length ? requiredScore * 0.8 + preferredScore * 0.2 : requiredScore));
  return {
    score,
    method: 'Exact skill phrase evidence in extracted CV text',
    weights: preferred.length ? { required: 80, preferred: 20 } : { required: 100, preferred: 0 },
    required,
    preferred,
    limitations: 'This estimate checks written skill phrases and filters some common false matches. It does not assess proficiency, experience quality, or semantic equivalents. Not found means not found in the uploaded CV.',
  };
}

module.exports = { matchResume, skillEvidence };
