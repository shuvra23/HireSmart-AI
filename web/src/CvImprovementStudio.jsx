import React, { useEffect, useState } from 'react';

function previewText(original, suggestions, accepted) {
  const lines = original.split(/\r?\n/);
  for (const suggestion of suggestions) if (accepted.includes(suggestion.id) && lines[suggestion.lineIndex] === suggestion.original) lines[suggestion.lineIndex] = suggestion.replacement;
  return lines.join('\n');
}

export default function CvImprovementStudio({ api, send, jobs, resumes, selectedJob, setSelectedJob, selectedResume, setSelectedResume }) {
  const [data, setData] = useState(null);
  const [accepted, setAccepted] = useState([]);
  const [draft, setDraft] = useState('');
  const [title, setTitle] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [saved, setSaved] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    setData(null); setAccepted([]); setDraft(''); setSaved(null); setComparison(null); setConfirmed(false); setError(''); setMessage('');
    if (!selectedResume) return () => { active = false; };
    api(`/resumes/${selectedResume}/improvement${selectedJob ? `?jobId=${encodeURIComponent(selectedJob)}` : ''}`)
      .then((result) => { if (active) { setData(result); setDraft(result.originalText); } })
      .catch((cause) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [selectedResume, selectedJob]);

  function choose(suggestion) {
    const next = accepted.includes(suggestion.id) ? accepted.filter((id) => id !== suggestion.id) : [...accepted, suggestion.id];
    setDraft(previewText(data.originalText, data.suggestions, next));
    setAccepted(next); setSaved(null); setComparison(null); setConfirmed(false); setMessage('');
  }
  async function save() {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await send(`/resumes/${selectedResume}/versions`, { jobId: selectedJob || null, title, acceptedIds: accepted, editedText: draft, confirmed });
      setSaved(result.version);
      setComparison(result.report);
      setData((previous) => ({ ...previous, versions: [result.version, ...previous.versions] }));
      setMessage('Draft saved. Your uploaded CV is unchanged.');
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  async function loadVersion(version) {
    setBusy(true); setError('');
    try {
      const result = await api(`/resume-versions/${version.id}`);
      setDraft(result.version.edited_text); setSaved(result.version); setTitle(result.version.title);
      setAccepted(result.version.accepted_ids); setConfirmed(false); setComparison(null); setMessage('Saved draft loaded.');
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  async function rerunMatch() {
    if (!saved || !selectedJob) return;
    setBusy(true); setError('');
    try { const result = await send('/matches', { jobId: selectedJob, resumeId: selectedResume, versionId: saved.id }); setComparison(result.report); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <div className="improve-studio">
    <section className="panel improve-intro"><div><span className="section-eyebrow">CANDIDATE CONTROLLED</span><h3>Make your experience easier to read</h3><p>Review suggestions based on words already in your CV. Edit the draft yourself, check every claim, then save a separate version.</p></div><div className="improve-step">01 <span>Choose CV</span> → 02 <span>Review</span> → 03 <span>Save and export</span></div></section>
    <section className="panel"><div className="form-grid"><label>CV to improve<select value={selectedResume} onChange={(event) => setSelectedResume(event.target.value)}><option value="">Select a CV</option>{resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.original_name}</option>)}</select></label><label>Compare with a job (optional)<select value={selectedJob} onChange={(event) => setSelectedJob(event.target.value)}><option value="">General improvements</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title} · {job.company}</option>)}</select></label></div>{!resumes.length && <p className="hint">Upload a CV in My CVs first.</p>}</section>
    {error && <p className="error banner" role="alert">{error}</p>}{message && <p className="success banner" role="status">{message}</p>}
    {selectedResume && !data && !error && <p className="muted">Reading your CV…</p>}
    {data && <>
      {selectedJob && <section className="panel improve-match"><div><span className="section-eyebrow">CURRENT MATCH</span><strong>{data.baselineReport?.score ?? '—'}%</strong><p>Evidence found in your original CV</p></div><div><h3>Skills to check yourself</h3>{data.missingSkills.length ? <><p>These phrases were not found. Add an example only if it is true of your experience.</p><div className="skills">{data.missingSkills.map((skill) => <span key={skill}>{skill}</span>)}</div></> : <p>All listed skill phrases were found in the extracted text. Check their context before applying.</p>}</div></section>}
      {data.health && <section className="panel improve-health"><div className="section-heading"><div><span className="section-eyebrow">CV HEALTH</span><h3>Readable at a glance</h3><p className="muted">A quick structure check based on the text we could extract.</p></div><a className="button button-outline" download href={`/api/resumes/${selectedResume}/improvement-report${selectedJob ? `?jobId=${encodeURIComponent(selectedJob)}` : ''}`}>Download PDF review</a></div><div className="improve-health-grid">{[['Words extracted', data.health.words, Math.min(100, data.health.words / 5)], ['Contact details', data.health.hasEmail ? 'Found' : 'Review', data.health.hasEmail ? 100 : 25], ['Section headings', data.health.headings, Math.min(100, data.health.headings / 4 * 100)], ['Bullet points', data.health.bullets, Math.min(100, data.health.bullets / 6 * 100)], ['Measurable evidence', data.health.measurable ? 'Found' : 'Review', data.health.measurable ? 100 : 25]].map(([label, value, width]) => <div className="improve-health-item" key={label}><div><strong>{label}</strong><span>{value}</span></div><i><b style={{ width: `${Math.max(8, width)}%` }}/></i></div>)}</div></section>}
      {data.guidance?.length > 0 && <section className="panel improve-guidance"><div className="section-heading"><div><span className="section-eyebrow">NEXT STEPS</span><h3>What to improve next</h3><p className="muted">Practical checks based on the text we could read. Add details only when they are true.</p></div><span className="status-pill">{data.guidance.length} suggestions</span></div><div className="improve-guidance-list">{data.guidance.map(item => <article key={item.id} className={`improve-guidance-item priority-${item.priority}`}><span>{item.priority === 'high' ? '!' : '•'}</span><div><strong>{item.title}</strong><p>{item.detail}</p></div></article>)}</div></section>}
      <section className="panel"><div className="section-heading"><div><h3>Suggested edits</h3><p className="muted">Accept only edits you want. Suggestions never add new skills, numbers, or achievements.</p></div><span className="status-pill">{accepted.length} accepted</span></div>{data.suggestions.length ? <div className="improve-suggestions">{data.suggestions.map((suggestion) => <article className="improve-suggestion" key={suggestion.id}><div><small>LINE {suggestion.lineIndex + 1} · {suggestion.reason}</small><p className="improve-before">{suggestion.original}</p><p className="improve-after">{suggestion.replacement}</p></div><button type="button" className={`button ${accepted.includes(suggestion.id) ? 'button-dark' : 'button-outline'}`} onClick={() => choose(suggestion)}>{accepted.includes(suggestion.id) ? '✓ Accepted' : '+ Accept edit'}</button></article>)}</div> : <p className="muted">No automatic wording edits found. You can still refine the draft below and save it.</p>}</section>
      <section className="panel"><div className="section-heading"><div><h3>Review side by side</h3><p className="muted">The original is read only. Edit the draft before saving.</p></div></div><div className="improve-columns"><div><h4>Original CV text</h4><pre className="improve-original">{data.originalText}</pre></div><div><label htmlFor="improved-draft">Your draft</label><textarea id="improved-draft" className="improve-draft" value={draft} onChange={(event) => { setDraft(event.target.value); setSaved(null); setComparison(null); setConfirmed(false); }} maxLength="100000" /></div></div><p className="hint">Export creates a clean text layout. Review its appearance before sending it.</p></section>
      <section className="panel improve-save"><div><h3>Save your version</h3><p className="muted">Your original upload and existing applications stay as they are.</p><label>Version name<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength="120" placeholder="Backend role CV" /></label><label className="consent-control"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span><strong>I checked this draft and every claim is accurate.</strong><small>Only include skills and results you can support.</small></span></label><button className="button button-dark" disabled={busy || !confirmed || draft.trim().length < 50} onClick={save}>Save new version</button></div>{saved && <div className="improve-saved"><strong>{saved.title}</strong><p>Saved {fmtDate(saved.created_at)}</p><div className="action-row">{['pdf', 'docx', 'txt'].map((format) => <a key={format} className="button button-outline" href={`/api/resume-versions/${saved.id}/export?format=${format}`}>Download {format.toUpperCase()}</a>)}</div>{selectedJob && <button className="button button-outline" disabled={busy} onClick={rerunMatch}>Rerun job match</button>}</div>}</section>
      {comparison && <section className="panel improve-comparison"><h3>Match comparison</h3><div><strong>{data.baselineReport?.score}%</strong><span>original</span><span>→</span><strong>{comparison.score}%</strong><span>saved version</span></div><p className="hint">This score checks written skill phrases. It does not judge experience quality or guarantee a result.</p></section>}
      <section className="panel"><h3>Saved versions</h3>{data.versions.length ? <div className="improve-versions">{data.versions.map((version) => <div className="list-row" key={version.id}><strong>{version.title}</strong><small>{fmtDate(version.created_at)}</small><button className="text-link" onClick={() => loadVersion(version)}>Open</button><a className="text-link" href={`/api/resume-versions/${version.id}/export?format=pdf`}>PDF</a><a className="text-link" href={`/api/resume-versions/${version.id}/export?format=docx`}>DOCX</a></div>)}</div> : <p className="muted">No saved versions yet.</p>}</section>
    </>}
  </div>;
}

const fmtDate = (value) => new Date(value).toLocaleDateString();
