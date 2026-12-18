import AdminPanel from './AdminPanel';
import '@fontsource-variable/manrope/index.css';
import '@fontsource-variable/dm-sans/index.css';
import { ArrowRight, BriefcaseBusiness, FileText, UsersRound, Plus, Search, Funnel, MoreVertical, CalendarDays, Monitor, MapPin, Bell, Sparkles, CircleCheck, CircleAlert, Target, Upload, Download, ArrowUpRight, ClipboardList, X } from 'lucide-react';
import { Brand, Sidebar, AccountField } from './Identity';
import React, { useEffect, useState } from 'react';
import CvImprovementStudio from './CvImprovementStudio';

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers: options.body instanceof FormData ? options.headers : { 'Content-Type': 'application/json', ...options.headers },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}
const send = (path, body, method = 'POST') => api(path, { method, body: JSON.stringify(body) });
const fmtDate = (value) => new Date(value).toLocaleDateString();
function formatInterviewDate(value, timezone) {
  try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short', timeZone: timezone || undefined }).format(new Date(value)); }
  catch { return new Date(value).toLocaleString(); }
}
function localDateTimeValue(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function dateTimeValueForZone(value, timezone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
function suggestedInterviewDateTime() {
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(10, 0, 0, 0);
  return localDateTimeValue(tomorrow);
}

function SkillField({ label, value, onChange, placeholder }) {
  const [draft, setDraft] = useState('');
  function addSkill() {
    const skill = draft.trim();
    if (!skill || skill.length > 60 || value.length >= 30 || value.some((item) => item.toLowerCase() === skill.toLowerCase())) return;
    onChange([...value, skill]);
    setDraft('');
  }
  return <div className="skill-field">
    <label htmlFor={`skill-${label}`}>{label}</label>
    <div className="skill-entry"><input id={`skill-${label}`} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addSkill(); } }} maxLength="60" placeholder={placeholder} /><button type="button" onClick={addSkill} disabled={!draft.trim() || value.length >= 30} aria-label={`Add ${label.toLowerCase()}`}><Plus size={20}/> <span>Add skill</span></button></div>
    <div className="skill-chip-list">{value.map((skill) => <span className="skill-chip" key={skill}>{skill}<button type="button" onClick={() => onChange(value.filter((item) => item !== skill))} aria-label={`Remove ${skill}`}>×</button></span>)}{!value.length && <span className="skill-empty">No skills added yet</span>}</div>
  </div>;
}

function Auth({ onSuccess }) {
  const [mode, setMode] = useState(new URLSearchParams(window.location.search).has('reset') ? 'reset' : 'login');
  const [resetToken] = useState(new URLSearchParams(window.location.search).get('reset') || '');
  const [role, setRole] = useState('candidate');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [resetUrl, setResetUrl] = useState('');
  const [busy, setBusy] = useState(false);
  function switchMode(next) { if (mode === 'reset' && next !== 'reset') window.history.replaceState({}, '', window.location.pathname); setMode(next); setError(''); setMessage(''); setResetUrl(''); }
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(''); setMessage('');
    try {
      if (mode === 'forgot') {
        const data = await send('/auth/forgot-password', { email: form.get('email') });
        setMessage(data.message);
        setResetUrl(data.resetUrl || '');
        return;
      }
      if (mode === 'reset') {
        await send('/auth/reset-password', { token: resetToken, password: form.get('password') });
        window.history.replaceState({}, '', window.location.pathname);
        switchMode('login'); setMessage('Password updated. Sign in with your new password.');
        return;
      }
      const data = await send(`/auth/${mode}`, {
        ...(mode === 'register' ? { name: form.get('name'), role } : {}),
        email: form.get('email'), password: form.get('password'),
      });
      onSuccess(data.user);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <div className="auth-page"><aside className="landscape" aria-label="HireSmart">
      <Brand />
      <div className="hero-kicker"><i/> Evidence-led hiring platform</div>
      <div className="pitch">Find your way<br/><em>forward.</em></div>
      <p className="pitch-note">Sharper CVs for candidates. Clearer decisions for recruiters.</p>
    </aside>
    <main className="auth-card">
    <Brand />
    <h1>{mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Choose a new password'}</h1>
    <p className="muted">{mode === 'forgot' ? 'Enter your account email to get a reset link.' : mode === 'reset' ? 'Your new password must have at least 10 characters.' : mode === 'login' ? 'Sign in to your HireSmart workspace.' : 'Choose your role to get started with HireSmart.'}</p>
    {(mode === 'login' || mode === 'register') && <div className="segmented"><button type="button" aria-pressed={mode === 'login'} className={mode === 'login' ? 'selected' : ''} onClick={() => switchMode('login')}>Sign in</button><button type="button" aria-pressed={mode === 'register'} className={mode === 'register' ? 'selected' : ''} onClick={() => switchMode('register')}>Register</button></div>}
    <form onSubmit={submit} className="form-stack">
      {mode === 'register' && <><AccountField label="Full name" name="name" placeholder="Your full name" minLength="2" maxLength="100" autoComplete="name" /><label>Account type<select value={role} onChange={(event) => setRole(event.target.value)}><option value="candidate">Candidate</option><option value="recruiter">Recruiter</option></select></label></>}
      {mode !== 'reset' && <AccountField label="Email" type="email" name="email" autoComplete="email" placeholder="you@example.com" />}
      {mode !== 'forgot' && <AccountField label={mode === 'reset' ? 'New password' : 'Password'} type="password" name="password" placeholder={mode === 'login' ? 'Enter your password' : 'Choose a password'} minLength={mode === 'login' ? undefined : 10} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
      {mode === 'login' && <button type="button" className="auth-link forgot" onClick={() => switchMode('forgot')}>Forgot password?</button>}
      {mode === 'register' && <p className="hint">Use at least 10 characters.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="success" role="status">{message}</p>}
      {resetUrl && <a className="auth-link" href={resetUrl}>Open local reset link →</a>}
      <button className="button button-dark" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Update password'} <ArrowRight size={22}/></button>
    </form>

    {(mode === 'forgot' || mode === 'reset') && <button className="auth-link auth-link-button" type="button" onClick={() => switchMode('login')}>← Back to sign in</button>}
  </main></div>;
}

function Report({ report }) {
  if (!report) return null;
  return <section className="panel report-panel">
    <div className="report-score"><strong>{report.score}%</strong><div><h3>Documented skill match</h3><p>{report.method}</p></div></div>
    <div className="report-columns">{[['Required skills', report.required], ['Preferred skills', report.preferred]].map(([title, items]) => <div key={title}><h4>{title}</h4>{items.length ? items.map((item) => <div className="evidence" key={item.skill}><strong className={item.evidence ? 'found' : 'missing'}>{item.evidence ? '✓' : '—'} {item.skill}</strong><p>{item.evidence || 'Not found in the uploaded CV'}</p></div>) : <p className="muted">None specified</p>}</div>)}</div>
    <p className="hint">Weights: required {report.weights.required}%, preferred {report.weights.preferred}%. {report.limitations}</p>
  </section>;
}

function TextSizeControl() {
  const steps = ['standard', 'large', 'larger'];
  const [size, setSize] = useState(() => {
    const saved = window.localStorage.getItem('hiresmart-text-size');
    return steps.includes(saved) ? saved : 'large';
  });
  useEffect(() => { document.documentElement.dataset.fontSize = size; }, [size]);
  function changeSize(offset) {
    const next = steps[Math.max(0, Math.min(steps.length - 1, steps.indexOf(size) + offset))];
    setSize(next); window.localStorage.setItem('hiresmart-text-size', next);
  }
  return <div className="text-size-control" role="group" aria-label="Text size">
    <span>Text</span>
    <button type="button" aria-label="Decrease text size" title="Decrease text size" disabled={size === 'standard'} onClick={() => changeSize(-1)}>A−</button>
    <button type="button" aria-label="Increase text size" title="Increase text size" disabled={size === 'larger'} onClick={() => changeSize(1)}>A+</button>
  </div>;
}

function ApplicationTimeline({ status }) {
  const stages = [['applied', 'Applied'], ['reviewing', 'In review'], ['interview', 'Interview'], ['shortlisted', 'Shortlisted']];
  const current = stages.findIndex(([key]) => key === status);
  const rejected = status === 'rejected';
  const withdrawn = status === 'withdrawn';
  return <div className={`candidate-status-timeline${rejected ? ' is-rejected' : ''}`} aria-label={`Application status: ${withdrawn ? 'Withdrawn' : rejected ? 'Not selected' : stages[current]?.[1] || 'Applied'}`}>
    {stages.map(([key, label], index) => <div className={`candidate-status-step ${!rejected && index <= current ? 'is-complete' : ''} ${!rejected && index === current ? 'is-current' : ''}`} key={key}><i/><span>{label}</span></div>)}
    {(rejected || withdrawn) && <div className="candidate-status-step is-current"><i/><span>{withdrawn ? 'Withdrawn' : 'Not selected'}</span></div>}
  </div>;
}

function CandidateDashboard({ user, jobs, applications, resumes, selectedResume, setSelectedResume, selectedJob, setSelectedJob, setView }) {
  const [analysis, setAnalysis] = useState(null);
  const [analysisError, setAnalysisError] = useState('');
  const resumeId = selectedResume || resumes[0]?.id || '';
  const jobId = selectedJob || jobs[0]?.id || '';
  useEffect(() => {
    let active = true;
    setAnalysis(null); setAnalysisError('');
    if (!resumeId) return () => { active = false; };
    api(`/resumes/${resumeId}/improvement${jobId ? `?jobId=${encodeURIComponent(jobId)}` : ''}`)
      .then((result) => { if (active) setAnalysis(result); })
      .catch((cause) => { if (active) setAnalysisError(cause.message); });
    return () => { active = false; };
  }, [resumeId, jobId]);
  useEffect(() => {
    if (!selectedResume && resumes[0]) setSelectedResume(resumes[0].id);
    if (!selectedJob && jobs[0]) setSelectedJob(jobs[0].id);
  }, [resumes, jobs, selectedResume, selectedJob, setSelectedResume, setSelectedJob]);

  const text = analysis?.originalText || '';
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const hasEmail = /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(text);
  const headings = lines.filter((line) => /^(summary|profile|objective|experience|work experience|employment|education|skills|technical skills|projects|certifications)\b/i.test(line)).length;
  const bullets = lines.filter((line) => /^[-•*▪]/.test(line)).length;
  const structureChecks = [hasEmail, headings >= 2, bullets >= 2, words >= 80];
  const structureScore = structureChecks.filter(Boolean).length * 25;
  const matchScore = analysis?.baselineReport?.score;
  const displayedScore = Number.isFinite(matchScore) ? matchScore : structureScore;
  const scoreLabel = Number.isFinite(matchScore) ? `Skill match · ${jobs.find((job) => job.id === jobId)?.title || 'selected role'}` : 'CV structure check';
  const statuses = [
    ['Applied', applications.filter((item) => item.status === 'applied').length, 'applied'],
    ['In review', applications.filter((item) => item.status === 'reviewing').length, 'reviewing'],
    ['Interview', applications.filter((item) => item.status === 'interview').length, 'interview'],
    ['Shortlisted', applications.filter((item) => item.status === 'shortlisted').length, 'shortlisted'],
    ['Not selected', applications.filter((item) => item.status === 'rejected').length, 'rejected'],
    ['Withdrawn', applications.filter((item) => item.status === 'withdrawn').length, 'withdrawn'],
  ];
  const foundSkills = analysis?.baselineReport ? [...analysis.baselineReport.required, ...analysis.baselineReport.preferred].filter((item) => item.evidence).map((item) => item.skill) : [];
  const missingSkills = analysis?.missingSkills || [];
  const skillsHeading = foundSkills.length ? 'Skills found in this CV' : missingSkills.length ? 'Job skills to review' : 'Skills in this CV';
  const checks = [
    [hasEmail, 'Contact information', hasEmail ? 'An email address was found in the extracted text.' : 'Add a professional email address to your CV.'],
    [headings >= 2, 'Section headings', headings >= 2 ? `${headings} familiar section headings were found.` : 'Use clear headings such as Experience, Education, and Skills.'],
    [bullets >= 2, 'Readable bullet points', bullets >= 2 ? `${bullets} bullet points were found.` : 'Use short bullet points to make responsibilities easier to scan.'],
    [words >= 80, 'Enough readable text', words >= 80 ? `${words.toLocaleString()} words were extracted.` : 'This CV has little extracted text. Check the upload is a text based PDF or DOCX.'],
  ];
  function downloadReport() {
    if (!analysis) return;
    const contents = [
      `HireSmart CV review: ${resumes.find((resume) => resume.id === resumeId)?.original_name || 'CV'}`,
      `Date: ${new Date().toLocaleDateString()}`,
      `${scoreLabel}: ${displayedScore}%`,
      '', 'Structure checks:', ...checks.map(([ok, label, detail]) => `${ok ? 'PASS' : 'CHECK'} · ${label} — ${detail}`),
      ...(Number.isFinite(matchScore) ? ['', 'Skill match note: the score counts exact skill phrases in your CV. It does not assess the quality of your experience or predict hiring outcomes.', `Missing phrases: ${missingSkills.length ? missingSkills.join(', ') : 'None found'}`] : []),
    ].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([contents], { type: 'text/plain;charset=utf-8' }));
    link.download = 'hiresmart-cv-review.txt'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const openImprove = () => { if (resumeId) setSelectedResume(resumeId); if (jobId) setSelectedJob(jobId); setView(resumeId ? 'improve' : 'profile'); };
  const openJobs = () => setView('jobs');

  return <div className="candidate-dashboard">
    <section className="candidate-welcome"><div><span>YOUR CAREER WORKSPACE</span><h1>Good to see you, {user.name.split(' ')[0]}</h1><p>Your CV, applications, and next steps in one place.</p></div><button className="button button-dark" onClick={resumes.length ? openImprove : () => setView('profile')}>{resumes.length ? <FileSearchIcon/> : <Upload size={19}/>} {resumes.length ? 'Review my CV' : 'Upload a CV'}</button></section>
    <section className="candidate-metrics" aria-label="Your activity">
      {[[UsersRound, 'Applications', applications.length, 'Track your progress', () => setView('applications')], [BriefcaseBusiness, 'Open jobs', jobs.length, 'Find a role', openJobs], [CalendarDays, 'Interviews', applications.filter((item) => item.status === 'interview').length, 'View your applications', () => setView('applications')], [FileText, 'CVs uploaded', resumes.length, resumes.length ? 'Manage your CVs' : 'Upload your first CV', () => setView('profile')]].map(([Icon, label, count, hint, onClick], index) => <button className={`candidate-metric candidate-metric-${index}`} key={label} onClick={onClick}><span className="candidate-metric-icon"><Icon size={21}/></span><span className="candidate-metric-label">{label}</span><strong>{count}</strong><small>{hint}<ArrowUpRight size={15}/></small></button>)}
    </section>
    <section className="candidate-analysis-grid">
      <article className="candidate-resume-card">
        <div className="candidate-panel-heading"><div><span className="section-eyebrow">RESUME ANALYZER</span><h2>Your CV, at a glance</h2><p>Practical checks from the text we could read.</p></div><label className="candidate-resume-select"><span>CV</span><select aria-label="Choose a CV to analyze" value={resumeId} onChange={(event) => setSelectedResume(event.target.value)}><option value="">Choose a CV</option>{resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.original_name}</option>)}</select></label></div>
        {!resumes.length ? <div className="candidate-no-resume"><span className="candidate-empty-icon"><Upload size={25}/></span><h3>Start with a CV</h3><p>Upload a PDF or DOCX to see readable text checks and compare its skills with a job.</p><button className="button button-dark" onClick={() => setView('profile')}>Upload your CV <ArrowRight size={17}/></button></div> : analysisError ? <p className="error" role="alert">{analysisError}</p> : !analysis ? <div className="candidate-loading">Reading your CV…</div> : <>
        <div className="candidate-score-layout"><div className="candidate-gauge" style={{'--score': `${displayedScore}%`}} role="img" aria-label={`${displayedScore}% ${scoreLabel}`}><div><strong>{displayedScore}<small>%</small></strong><span>{Number.isFinite(matchScore) ? 'skill match' : 'structure'}</span></div></div><div className="candidate-score-copy"><span className="candidate-score-label"><Target size={17}/>{scoreLabel}</span><h3>{resumes.find((resume) => resume.id === resumeId)?.original_name || 'Your CV'}</h3><p>{Number.isFinite(matchScore) ? `${foundSkills.length} listed skill phrases found for this role.` : `${words.toLocaleString()} words extracted from your CV.`}</p><label className="candidate-job-select">Compare with a job<select aria-label="Compare CV with a job" value={jobId} onChange={(event) => setSelectedJob(event.target.value)}>{jobs.length ? jobs.map((job) => <option key={job.id} value={job.id}>{job.title} · {job.company}</option>) : <option value="">No open jobs yet</option>}</select></label><div className="candidate-actions"><button className="button button-outline" onClick={downloadReport}><Download size={17}/> Download review</button><button className="button button-outline" onClick={() => setView('profile')}><Upload size={17}/> Upload new CV</button></div></div></div>
          <p className="candidate-score-note">{Number.isFinite(matchScore) ? 'This score checks exact skill phrases against the selected job. It is not a hiring recommendation.' : 'This is a simple text and structure check, not an ATS score or a prediction of hiring outcomes.'}</p>
        </>}
      </article>
      <aside className="candidate-review-card">
        <div className="candidate-panel-heading"><div><span className="section-eyebrow">CV CHECKLIST</span><h2>Formatting feedback</h2><p>Small improvements that help people scan your CV.</p></div><span className="candidate-check-count">{checks.filter(([ok]) => ok).length}/{checks.length}</span></div>
        {!resumes.length || !analysis ? <p className="candidate-check-empty">Upload a CV to see its formatting and readability checks here.</p> : <div className="candidate-checks">{checks.map(([ok, label, detail]) => <div className={`candidate-check ${ok ? 'is-good' : 'needs-review'}`} key={label}><span>{ok ? <CircleCheck size={18}/> : <CircleAlert size={18}/>}</span><div><strong>{label}</strong><p>{detail}</p></div></div>)}</div>}
        {resumes.length > 0 && analysis && <><div className="candidate-skills"><div><h3>{skillsHeading}</h3>{jobId && <span>{jobs.find((job) => job.id === jobId)?.title}</span>}</div><div className="candidate-skill-chips">{foundSkills.slice(0, 8).map((skill) => <span className="skill-found" key={skill}><CircleCheck size={13}/>{skill}</span>)}{missingSkills.slice(0, 5).map((skill) => <span className="skill-missing" key={skill}><Plus size={13}/>{skill}</span>)}{!foundSkills.length && !missingSkills.length && <p>Choose a job to compare your CV with its listed skills.</p>}</div></div><p className="candidate-disclaimer">Add a missing skill only when it reflects experience you can support.</p></>}
      </aside>
    </section>
    <section className="candidate-lower-grid">
      <article className="candidate-progress-card"><div className="candidate-panel-heading"><div><span className="section-eyebrow">APPLICATIONS</span><h2>Your application progress</h2><p>{applications.length} {applications.length === 1 ? 'application' : 'applications'} submitted so far</p></div><button className="text-link" onClick={() => setView('applications')}>View all <ArrowRight size={16}/></button></div>{applications.length ? <><div className="candidate-progress-bar">{statuses.map(([label, count, key]) => <span key={key} className={`progress-${key}`} style={{width:`${count / applications.length * 100}%`}} title={`${label}: ${count}`}/>)}</div><div className="candidate-stage-list">{statuses.map(([label, count, key]) => <button className="candidate-stage" key={key} onClick={() => setView('applications')}><i className={`stage-dot progress-${key}`}/><span>{label}</span><strong>{count}</strong></button>)}</div></> : <div className="candidate-no-applications"><p>When you apply to a role, you can track its progress here.</p><button className="button button-outline" onClick={openJobs}>Explore open jobs <ArrowRight size={16}/></button></div>}</article>
      <aside className="candidate-coach-card"><div className="candidate-coach-title"><span><Sparkles size={20}/></span><div><h2>CV coach</h2><p>Next steps based on your CV</p></div></div>{!resumes.length ? <div className="coach-suggestion"><strong>Build your starting point</strong><p>Upload a CV to get useful checks and role-specific skill comparisons.</p><button onClick={() => setView('profile')}>Upload a CV <ArrowRight size={16}/></button></div> : <><div className="coach-suggestion"><strong>{missingSkills.length ? 'Review these job skills' : analysis ? 'Your CV is ready to refine' : 'Review your CV'}</strong><p>{missingSkills.length ? `We did not find ${missingSkills.slice(0, 3).join(', ')} in the extracted text. Add examples only if they are true.` : 'Check the suggestions, then save your own edited CV as a separate version.'}</p><button onClick={openImprove}>Open CV improvement <ArrowRight size={16}/></button></div><div className="coach-prompt-list"><button onClick={openJobs}><BriefcaseBusiness size={16}/> Find roles that fit your skills <ArrowRight size={15}/></button><button onClick={openImprove}><FileText size={16}/> Make my CV easier to scan <ArrowRight size={15}/></button></div></>}</aside>
    </section>
  </div>;
}

function CandidateJobs({ jobs, applications, resumes, search, setSearch, selectedResume, setSelectedResume, setSelectedJob, setReport, setView }) {
  const companies = new Set(jobs.map((job) => job.company.trim().toLowerCase()).filter(Boolean)).size;
  const appliedIds = new Set(applications.map((application) => application.job_id));
  const matching = jobs.filter((job) => `${job.title} ${job.company} ${job.location} ${job.description} ${job.required_skills.join(' ')} ${job.preferred_skills.join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  function analyze(job) {
    setSelectedJob(job.id); setReport(null);
    if (resumes.length) {
      if (!selectedResume) setSelectedResume(resumes[0].id);
      setView('match');
    } else setView('profile');
  }
  function reviewCv() {
    if (!resumes.length) { setView('profile'); return; }
    if (!selectedResume) setSelectedResume(resumes[0].id);
    if (jobs[0]) setSelectedJob(jobs[0].id);
    setView('improve');
  }
  return <div className="candidate-jobs-page">
    <header className="jobs-page-header"><div><span className="section-eyebrow">CAREER OPPORTUNITIES</span><h1>Explore jobs</h1><p>Find a role and compare it with your CV.</p></div><button className="button button-dark" onClick={reviewCv}><FileText size={19}/>{resumes.length ? 'Review my CV' : 'Upload a CV'}</button></header>
    <section className="jobs-overview-stats" aria-label="Job search overview">
      <article className="jobs-overview-stat"><span><BriefcaseBusiness size={20}/></span><div><small>Open positions</small><strong>{jobs.length}</strong><p>Roles accepting applications</p></div></article>
      <article className="jobs-overview-stat stat-violet"><span><UsersRound size={20}/></span><div><small>Companies</small><strong>{companies}</strong><p>Hiring across {companies} {companies === 1 ? 'employer' : 'employers'}</p></div></article>
      <button className="jobs-overview-stat stat-green" onClick={() => setView('applications')}><span><ClipboardList size={20}/></span><div><small>My applications</small><strong>{applications.length}</strong><p>View your application progress <ArrowRight size={14}/></p></div></button>
      <button className="jobs-overview-stat stat-amber" onClick={reviewCv}><span><FileText size={20}/></span><div><small>CV status</small><strong>{resumes.length ? 'Ready' : 'Add one'}</strong><p>{resumes.length ? 'Compare your skills with a role' : 'Upload a CV to check job matches'} <ArrowRight size={14}/></p></div></button>
    </section>
    <section className="candidate-jobs-grid">
      <div className="jobs-list-panel"><div className="jobs-list-header"><div><h2>Open positions</h2><p>{matching.length} {matching.length === 1 ? 'role' : 'roles'}{search ? ' match your search' : ' to explore'}</p></div><label className="jobs-search"><Search size={19}/><input aria-label="Search jobs" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search jobs, companies, or skills" /></label></div>
        {matching.length ? <div className="candidate-job-list">{matching.map((job) => {
          const alreadyApplied = appliedIds.has(job.id);
          return <article className="candidate-job-card" key={job.id}><div className="candidate-job-main"><span className="candidate-job-company">{job.company}</span><h3>{job.title}</h3><p className="candidate-job-location"><MapPin size={16}/>{job.location}</p><p className="candidate-job-description">{job.description}</p><div className="candidate-job-skills">{job.required_skills.slice(0, 6).map((skill) => <span key={skill}>{skill}</span>)}{job.required_skills.length > 6 && <span>+{job.required_skills.length - 6} more</span>}</div><small>Posted {fmtDate(job.created_at)}</small></div><div className="candidate-job-actions">{alreadyApplied && <span className="job-applied-pill">Application sent</span>}<button className={`button ${alreadyApplied ? 'button-outline' : 'button-dark'}`} onClick={() => alreadyApplied ? setView('applications') : analyze(job)}>{alreadyApplied ? 'View application' : resumes.length ? 'Analyze match' : 'Upload CV to match'} <ArrowRight size={17}/></button></div></article>;
        })}</div> : <div className="jobs-empty"><span><Search size={24}/></span><h3>{jobs.length ? 'No jobs match that search' : 'No open jobs yet'}</h3><p>{jobs.length ? 'Try another job title, company, location, or skill.' : 'New openings from recruiters will appear here.'}</p>{search && <button className="button button-outline" onClick={() => setSearch('')}>Clear search</button>}</div>}
      </div>
      <aside className="jobs-side-panel"><section className="jobs-match-card"><span className="jobs-side-icon"><Target size={20}/></span><span className="section-eyebrow">MAKE A CLEARER MATCH</span><h2>Compare a role with your CV</h2><p>See which required and preferred skill phrases appear in your uploaded CV, with the source lines for each match.</p><button className="button button-dark" onClick={() => jobs[0] ? analyze(jobs[0]) : reviewCv()}>{resumes.length ? 'Open CV match studio' : 'Upload your CV'} <ArrowRight size={17}/></button></section>
        <section className="jobs-side-note"><h3>How matching works</h3><p>HireSmart checks the skill phrases listed by each recruiter. The score does not judge your experience or predict a hiring decision.</p><button className="text-link" onClick={reviewCv}>Improve my CV <ArrowRight size={16}/></button></section>
        <button className="jobs-application-link" onClick={() => setView('applications')}><span><ClipboardList size={19}/></span><span><strong>Track your applications</strong><small>{applications.length ? `${applications.length} submitted so far` : 'Your submitted applications will appear here'}</small></span><ArrowRight size={18}/></button>
      </aside>
    </section>
  </div>;
}

function FileSearchIcon() { return <FileText size={19}/>; }

function RecruiterPipeline({ api, jobs, applications, busy, setBusy, setError, refresh, send, viewApplicationResume, applicationDetail, setApplicationDetail, onPostJob }) {
  const [query, setQuery] = useState('');
  const [job, setJob] = useState('all');
  const [stage, setStage] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [notice, setNotice] = useState('');
  const [scoreFilter, setScoreFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkStatus, setBulkStatus] = useState('reviewing');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [draggedId, setDraggedId] = useState(null);
  const [dropStage, setDropStage] = useState('');
  const [selected, setSelected] = useState(null);
  const [scheduleTarget, setScheduleTarget] = useState(null);
  const [scheduleLocalTime, setScheduleLocalTime] = useState('');
  const [scheduleTimezone, setScheduleTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [scheduleLink, setScheduleLink] = useState('');
  const [scheduleInterviewer, setScheduleInterviewer] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [applicationActivity, setApplicationActivity] = useState({ notes: [], events: [] });
  const [noteDraft, setNoteDraft] = useState('');
  const [activityBusy, setActivityBusy] = useState(false);
  const stageGroups = [
    ['Applied Job', 'applied', BriefcaseBusiness],
    ['Screen Round', 'reviewing', Monitor],
    ['Interview stage', 'interview', CalendarDays],
    ['Hired Candidate', 'shortlisted', UsersRound],
  ];
  const filtered = applications.filter(item =>
    (job === 'all' || item.job_id === job) &&
    (stage === 'all' || item.status === stage) &&
    (!scoreFilter || item.match_report.score >= Number(scoreFilter)) &&
    `${item.candidate_name} ${item.title} ${item.company} ${item.location || ''}`.toLowerCase().includes(query.toLowerCase()));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const timezones = [...new Set([scheduleTimezone, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', 'Asia/Dhaka', 'Asia/Kolkata', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'UTC', 'America/New_York', 'America/Chicago', 'America/Los_Angeles'])].sort();
  useEffect(() => setPage(1), [query, job, stage, pageSize, scoreFilter]);
  useEffect(() => setSelectedIds((previous) => new Set([...previous].filter((id) => filtered.some((item) => item.id === id)))), [applications, query, job, stage, scoreFilter]);
  useEffect(() => {
    if (!selected) { setApplicationActivity({ notes: [], events: [] }); return undefined; }
    let active = true;
    api(`/applications/${selected.id}/activity`).then(result => { if (active) setApplicationActivity(result); }).catch(() => { if (active) setApplicationActivity({ notes: [], events: [] }); });
    return () => { active = false; };
  }, [api, selected]);
  async function addNote(event) {
    event.preventDefault();
    if (!selected || !noteDraft.trim()) return;
    setActivityBusy(true); setError('');
    try {
      const result = await api(`/applications/${selected.id}/notes`, { method: 'POST', body: JSON.stringify({ note: noteDraft }) });
      setApplicationActivity(previous => ({ ...previous, notes: [result.note, ...previous.notes], events: [{ id: `note-${result.note.id}`, event_type: 'note_added', detail: 'Recruiter added a note', actor_name: 'You', created_at: result.note.created_at }, ...previous.events] }));
      setNoteDraft('');
    } catch (cause) { setError(cause.message); }
    finally { setActivityBusy(false); }
  }
  async function update(application, status) {
    if (status === 'interview') { openSchedule(application); return; }
    setBusy(true); setNotice(''); setError('');
    try {
      await send(`/applications/${application.id}`, { status }, 'PATCH');
      await refresh();
      setNotice('Candidate stage updated.');
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  function toggleSelected(id) {
    setSelectedIds((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  function toggleVisible() {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      const allSelected = visible.length > 0 && visible.every((item) => next.has(item.id));
      visible.forEach((item) => allSelected ? next.delete(item.id) : next.add(item.id));
      return next;
    });
  }
  async function bulkUpdate() {
    const targets = applications.filter((item) => selectedIds.has(item.id));
    if (!targets.length) return;
    setBulkBusy(true); setBusy(true); setError('');
    try {
      await Promise.all(targets.map((item) => send(`/applications/${item.id}`, { status: bulkStatus }, 'PATCH')));
      await refresh(); setSelectedIds(new Set()); setNotice(`${targets.length} ${targets.length === 1 ? 'candidate' : 'candidates'} moved to ${bulkStatus}.`);
    } catch (cause) { setError(cause.message); }
    finally { setBulkBusy(false); setBusy(false); }
  }
  function dropCandidate(status) {
    if (!draggedId) return;
    const application = applications.find((item) => item.id === draggedId);
    setDraggedId(null); setDropStage('');
    if (application && application.status !== status) update(application, status);
  }
  function openSchedule(application) {
    setSelected(application);
    const timezone = application.interview_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    setScheduleTarget(application); setScheduleTimezone(timezone);
    setScheduleLocalTime(application.interview_at ? dateTimeValueForZone(application.interview_at, timezone) : suggestedInterviewDateTime());
    setScheduleLink(application.interview_link || ''); setScheduleInterviewer(application.interview_interviewer || ''); setScheduleError('');
  }
  async function saveInterview(event) {
    event.preventDefault(); if (!scheduleTarget) return;
    setBusy(true); setScheduleError(''); setNotice(''); setError('');
    try {
      const { application, emailSent } = await send(`/applications/${scheduleTarget.id}/interview`, { scheduledAt: scheduleLocalTime, timezone: scheduleTimezone, meetingLink: scheduleLink, interviewer: scheduleInterviewer }, 'PUT');
      await refresh(); setSelected({ ...scheduleTarget, ...application }); setScheduleTarget(null);
      setNotice(`Interview details saved for ${application.candidate_name}. ${emailSent ? 'A notification email was sent.' : 'They can see the schedule in Applications; add SMTP settings to send email notifications.'}`);
    } catch (cause) { setScheduleError(cause.message); }
    finally { setBusy(false); }
  }
  return <div className="pipeline-page">
    <div className="pipeline-header"><div><h2>Candidate Pipeline</h2><p>Manage your candidates efficiently</p></div><TextSizeControl/><button className="button button-dark" onClick={onPostJob}><Plus size={19}/> Post a job</button><button className="pipeline-bell" aria-label="Notifications" onClick={() => setNotice(`${applications.filter(item => item.status === 'applied').length} applications are awaiting review.`)}><Bell size={20}/></button></div>
    <div className="pipeline-stats">{stageGroups.map(([label, key, Icon], i) => {
      const count = applications.filter(item => item.status === key).length;
      const total = Math.max(1, ...stageGroups.map(([,k]) => applications.filter(item => item.status === k).length));
      return <button key={key} className={`pipeline-stat tone-${i}${dropStage === key ? ' is-drop-target' : ''}`} onClick={() => setStage(stage === key ? 'all' : key)} onDragOver={(event) => { event.preventDefault(); setDropStage(key); }} onDragLeave={() => setDropStage('')} onDrop={() => dropCandidate(key)} aria-pressed={stage === key}><span>{label}</span><strong>{count}</strong><span className="pipeline-bar"><i style={{width:`${Math.max(8, count / total * 100)}%`}}/></span><Icon size={24}/></button>;
    })}</div>
    <div className="pipeline-columns"><section className="pipeline-table panel"><div className="pipeline-table-head"><div><h3>Interview candidates</h3><p>{applications.filter(item => item.status === 'interview' && item.interview_at).length} interviews scheduled</p></div><label className="pipeline-search"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search candidates or roles" /></label><label className="pipeline-filter"><Funnel size={18}/><select aria-label="Filter by job" value={job} onChange={e=>setJob(e.target.value)}><option value="all">All jobs</option>{jobs.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="pipeline-score-filter"><span>Min match</span><input type="number" min="0" max="100" value={scoreFilter} onChange={e=>setScoreFilter(e.target.value)} placeholder="0%" aria-label="Minimum match score"/></label><button className="pipeline-more" aria-label="More candidate actions" onClick={() => setNotice('Select candidates to apply a bulk stage update.') }><MoreVertical size={20}/></button></div>
      {notice && <p className="success pipeline-notice" role="status">{notice}</p>}
      {selectedIds.size > 0 && <div className="pipeline-bulk-bar"><strong>{selectedIds.size} selected</strong><label>Move to<select value={bulkStatus} onChange={e=>setBulkStatus(e.target.value)}><option value="reviewing">In review</option><option value="shortlisted">Shortlisted</option><option value="rejected">Not selected</option></select></label><button className="button button-dark" disabled={bulkBusy} onClick={bulkUpdate}>{bulkBusy ? 'Updating…' : 'Apply to selected'}</button><button className="text-link" onClick={() => setSelectedIds(new Set())}>Clear</button></div>}
      <div className="pipeline-table-scroll"><table><thead><tr><th className="pipeline-select-cell"><input type="checkbox" checked={visible.length > 0 && visible.every((item) => selectedIds.has(item.id))} onChange={toggleVisible} aria-label="Select visible candidates"/></th><th>Candidate Name</th><th>Role</th><th>Stage</th><th>Match</th><th>Rating</th><th>Applied</th><th>Location</th><th>Actions</th></tr></thead><tbody>{visible.map(application=><tr key={application.id} draggable onDragStart={() => setDraggedId(application.id)} onDragEnd={() => { setDraggedId(null); setDropStage(''); }}><td className="pipeline-select-cell"><input type="checkbox" checked={selectedIds.has(application.id)} onChange={() => toggleSelected(application.id)} aria-label={`Select ${application.candidate_name}`}/></td><td><button className="candidate-name" onClick={()=>{setSelected(application); if(application.share_resume) viewApplicationResume(application);}}>{application.candidate_name}</button></td><td>{application.title}</td><td><select className="pipeline-stage" value={application.status} disabled={busy} aria-label={`Stage for ${application.candidate_name}`} onChange={e=>update(application,e.target.value)}>{['applied','reviewing','interview','shortlisted','rejected'].map(value=><option key={value} value={value}>{value === 'applied' ? 'Applied' : value === 'reviewing' ? 'Screening' : value === 'interview' ? 'Interview' : value === 'shortlisted' ? 'Hired' : 'Rejected'}</option>)}</select></td><td><span className="pipeline-score">{application.match_report.score}%</span></td><td className="pipeline-stars" aria-label="Match score rating">{'★'.repeat(Math.max(1,Math.min(5,Math.round(application.match_report.score/20))))}<span>{'★'.repeat(5-Math.max(1,Math.min(5,Math.round(application.match_report.score/20))))}</span></td><td>{fmtDate(application.created_at)}</td><td><span className="pipeline-location"><MapPin size={14}/>{application.location || application.company}</span></td><td><button className="pipeline-action" disabled={busy} onClick={()=>openSchedule(application)}>{application.status === 'interview' && application.interview_at ? 'Reschedule' : 'Schedule'}</button></td></tr>)}</tbody></table></div>
      {!visible.length && <div className="pipeline-empty">No candidates match these filters.</div>}
      <div className="pipeline-pagination"><label>Rows<select value={pageSize} onChange={e=>setPageSize(Number(e.target.value))}>{[10,20,50].map(n=><option key={n}>{n}</option>)}</select></label><span>Showing {filtered.length ? (page-1)*pageSize+1 : 0}–{Math.min(page*pageSize,filtered.length)} of {filtered.length}</span><div><button disabled={page<=1} onClick={()=>setPage(page-1)}>‹</button><strong>{page}</strong><button disabled={page>=pages} onClick={()=>setPage(page+1)}>›</button><span>of {pages}</span></div></div>
      </section><aside className="pipeline-assistant panel"><h3>AI Assistant</h3><p>Evidence based recommendations</p><h4>Top candidate matches</h4>{[...applications].sort((a,b)=>b.match_report.score-a.match_report.score).slice(0,3).map(application=><article className="recommendation" key={application.id}><span className="recommendation-priority">{application.match_report.score >= 85 ? 'Strong match' : application.match_report.score >= 65 ? 'Good match' : 'Review'}</span><strong>{application.candidate_name}</strong><p>{application.match_report.score}% documented skill match for {application.title}.</p>{application.interview_at && <small className="recommendation-date">{formatInterviewDate(application.interview_at, application.interview_timezone)}</small>}<button className="button button-dark" disabled={busy} onClick={()=>openSchedule(application)}>{application.status === 'interview' && application.interview_at ? 'Reschedule interview' : 'Schedule interview'}</button></article>)}{!applications.length&&<p className="pipeline-empty">Recommendations appear when candidates apply.</p>}{selected&&<section className="pipeline-selected"><h4>Application evidence</h4><p>{selected.candidate_name} · {selected.title}</p>{selected.interview_at&&<p className="selected-interview-date"><CalendarDays size={16}/>{formatInterviewDate(selected.interview_at,selected.interview_timezone)}</p>}<Report report={selected.match_report}/>{selected.share_resume&&<button className="button button-outline" onClick={()=>viewApplicationResume(selected)}>Review shared CV</button>}<section className="pipeline-notes"><h4>Recruiter notes</h4><form onSubmit={addNote}><textarea value={noteDraft} onChange={event=>setNoteDraft(event.target.value)} maxLength={2000} placeholder="Add a private note about this candidate…"/><button className="button button-outline" disabled={activityBusy || !noteDraft.trim()}>{activityBusy?'Saving…':'Add note'}</button></form>{applicationActivity.notes.map(note=><article className="pipeline-note" key={note.id}><p>{note.note}</p><small>{note.author_name || 'You'} · {fmtDate(note.created_at)}</small></article>)}<h4>Activity history</h4><div className="pipeline-events">{applicationActivity.events.slice(0,8).map(event=><div key={event.id}><i/><span><strong>{event.detail}</strong><small>{event.actor_name || 'System'} · {fmtDate(event.created_at)}</small></span></div>)}</div></section></section>}{applicationDetail&&<section className="pipeline-cv"><h4>{applicationDetail.name}</h4><pre>{applicationDetail.text}</pre><button className="text-link" onClick={()=>setApplicationDetail(null)}>Close CV preview</button></section>}</aside></div>
    {scheduleTarget&&<div className="interview-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setScheduleTarget(null)}}><section className="interview-modal panel" role="dialog" aria-modal="true" aria-labelledby="interview-dialog-title"><header className="interview-modal-header"><div><span className="section-eyebrow">{scheduleTarget.title}</span><h2 id="interview-dialog-title">{scheduleTarget.interview_at?'Reschedule interview':'Schedule an interview'}</h2><p>For {scheduleTarget.candidate_name}</p></div><button type="button" className="pipeline-more" aria-label="Close schedule dialog" onClick={()=>setScheduleTarget(null)}><X size={20}/></button></header><form className="form-stack" onSubmit={saveInterview}><div className="form-grid"><label>Date and time<input type="datetime-local" required value={scheduleLocalTime} onChange={event=>setScheduleLocalTime(event.target.value)}/></label><label>Timezone<select required value={scheduleTimezone} onChange={event=>setScheduleTimezone(event.target.value)}>{timezones.map(zone=><option key={zone} value={zone}>{zone}</option>)}</select></label></div><p className="hint">The candidate will see this time in the selected timezone.</p><label>Meeting link (optional)<input type="url" maxLength="2048" placeholder="https://meet.example.com/..." value={scheduleLink} onChange={event=>setScheduleLink(event.target.value)}/></label><label>Interviewer (optional)<input maxLength="120" placeholder="Name of interviewer" value={scheduleInterviewer} onChange={event=>setScheduleInterviewer(event.target.value)}/></label>{scheduleError&&<p className="error" role="alert">{scheduleError}</p>}<div className="action-row interview-modal-actions"><button className="button button-dark" disabled={busy}>{busy?'Saving…':scheduleTarget.interview_at?'Save new time':'Schedule interview'}</button><button type="button" className="button button-outline" onClick={()=>setScheduleTarget(null)}>Cancel</button></div></form></section></div>}
  </div>;
}

function StatCard({ icon: Icon, label, count, onClick }) {
  return <button type="button" className="stat-card" onClick={onClick}>
    <span className="stat-label"><Icon aria-hidden="true"/>{label}</span>
    <span className="stat-main"><strong>{count}</strong></span>
  </button>;
}



function App() {
  const [user, setUser] = useState(undefined);
  const [view, setView] = useState('overview');
  const [jobs, setJobs] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [applications, setApplications] = useState([]);
  const [selectedJob, setSelectedJob] = useState('');
  const [selectedResume, setSelectedResume] = useState('');
  const [report, setReport] = useState(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [requiredSkills, setRequiredSkills] = useState([]);
  const [preferredSkills, setPreferredSkills] = useState([]);
  const [editingJob, setEditingJob] = useState(null);
  const [pipelineStatus, setPipelineStatus] = useState('all');
  const [reviewId, setReviewId] = useState(null);
  useEffect(() => {
    if (reviewId && view === 'applications') {
      const summary = document.getElementById('review-' + reviewId);
      summary?.focus();
      summary?.scrollIntoView({ block: 'center' });
    }
  }, [reviewId, view]);
  const [pipelineJob, setPipelineJob] = useState('all');
  const [applicationDetail, setApplicationDetail] = useState(null);
  const [shareResume, setShareResume] = useState(false);
  const [profile, setProfile] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationOpen, setNotificationOpen] = useState(false);

  useEffect(() => { if (new URLSearchParams(window.location.search).has('reset')) { setUser(null); return; } api('/auth/me').then((data) => setUser(data.user)).catch(() => setUser(null)); }, []);
  useEffect(() => { if (user && user.role !== 'admin') refresh(user).catch((cause) => setError(cause.message)); }, [user]);
  useEffect(() => {
    if (!user || user.role === 'admin') return;
    let active = true;
    const loadNotifications = () => api('/notifications').then((result) => { if (active) setNotifications(result.notifications); }).catch(() => {});
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 30000);
    if (user.role === 'candidate') api('/profile').then((result) => setProfile(result.profile)).catch(() => {});
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);
  async function markNotification(notification) {
    if (!notification.read_at) {
      await api(`/notifications/${notification.id}/read`, { method: 'PATCH' });
      setNotifications((items) => items.map((item) => item.id === notification.id ? { ...item, read_at: new Date().toISOString() } : item));
    }
    if (notification.application_id) setView('applications');
    setNotificationOpen(false);
  }
  async function markAllNotifications() {
    await api('/notifications/read-all', { method: 'POST' });
    setNotifications((items) => items.map((item) => ({ ...item, read_at: item.read_at || new Date().toISOString() })));
  }
  async function refresh(current = user) {
    const requests = [api(current.role === 'recruiter' ? '/jobs?mine=1' : '/jobs'), api('/applications'), api('/notifications')];
    if (current.role === 'candidate') requests.push(api('/resumes'));
    const [jobData, appData, notificationData, resumeData] = await Promise.all(requests);
    setJobs(jobData.jobs); setApplications(appData.applications);
    setNotifications(notificationData.notifications);
    if (current.role === 'recruiter') setApplicationDetail((previous) => previous && appData.applications.some((item) => item.id === previous.id && item.share_resume) ? previous : null);
    if (resumeData) setResumes(resumeData.resumes);
  }
  async function action(callback, success) {
    setBusy(true); setError(''); setMessage('');
    try { await callback(); await refresh(); if (success) setMessage(success); return true; }
    catch (cause) { setError(cause.message); return false; }
    finally { setBusy(false); }
  }
  async function logout() {
    try { await api('/auth/logout', { method: 'POST' }); } finally { setUser(null); setJobs([]); setResumes([]); setApplications([]); setReport(null); setNotifications([]); setProfile(null); }
  }
  async function createJob(event) {
    event.preventDefault();
    const jobForm = event.currentTarget;
    const form = new FormData(jobForm);
    const body = Object.fromEntries(form);
    if (!requiredSkills.length) { setError('Add at least one required skill'); return; }
    body.requiredSkills = requiredSkills;
    body.preferredSkills = preferredSkills;
    if (await action(() => send(editingJob ? `/jobs/${editingJob.id}` : '/jobs', body, editingJob ? 'PUT' : 'POST'), editingJob ? 'Job updated.' : 'Job published.')) { jobForm.reset(); setRequiredSkills([]); setPreferredSkills([]); setEditingJob(null); setView('jobs'); }
  }
  function editJob(job) { setEditingJob(job); setRequiredSkills(job.required_skills); setPreferredSkills(job.preferred_skills); setView('new-job'); setError(''); }
  async function uploadResume(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await action(async () => {
      const { resume } = await api('/resumes', { method: 'POST', body: form });
      setSelectedResume(resume.id);
      setPreview(resume.extracted_text.slice(0, 1500));
    }, 'CV uploaded and text extracted.');
  }
  async function analyze() {
    await action(async () => {
      const { report: result } = await send('/matches', { jobId: selectedJob, resumeId: selectedResume });
      setReport(result);
    });
  }
  async function apply() {
    await action(() => send('/applications', { jobId: selectedJob, resumeId: selectedResume, shareResume }), 'Application sent. We notified the recruiter. You can follow its progress in Applications.');
  }
  async function viewApplicationResume(application) {
    setError('');
    try { const { resume } = await api(`/applications/${application.id}/resume-text`); setApplicationDetail({ id: application.id, name: resume.original_name, text: resume.extracted_text }); }
    catch (cause) { setError(cause.message); }
  }
  async function deleteResume(resume) {
    if (!window.confirm(`Delete ${resume.original_name}? This permanently removes the file, extracted text and all saved versions.`)) return;
    if (await action(() => api(`/resumes/${resume.id}`, { method: 'DELETE' }), 'CV deleted.')) {
      if (selectedResume === resume.id) { setSelectedResume(''); setReport(null); setPreview(''); }
    }
  }
  async function withdraw(application) {
    if (!window.confirm(`Withdraw your application for ${application.title}? The recruiter will no longer see it.`)) return;
    await action(() => api(`/applications/${application.id}/withdraw`, { method: 'PATCH' }), 'Application withdrawn. The recruiter has been notified.');
  }
  if (user === undefined) return <div className="loading-page">Loading HireSmart…</div>;
  if (!user) return <Auth onSuccess={(account) => { setUser(account); setView('overview'); setError(''); }} />;
  if (user.role === 'admin') return <AdminPanel api={api} TextSizeControl={TextSizeControl} user={user} onLogout={logout} />;
  const recruiter = user.role === 'recruiter';
  const nav = recruiter ? [['overview', 'Dashboard'], ['jobs', 'My jobs'], ['new-job', 'Post a job'], ['applications', 'Candidate pipeline']] : [['overview', 'Overview'], ['jobs', 'Explore jobs'], ['match', 'CV match studio'], ['improve', 'Improve my CV'], ['applications', 'Applications'], ['profile', 'My CVs']];
  const filteredJobs = jobs.filter((job) => `${job.title} ${job.company} ${job.location}`.toLowerCase().includes(search.toLowerCase()));
  function openPipeline(stage = 'all', applicationId = null) {
    setPipelineJob('all');
    setPipelineStatus(stage);
    setReviewId(applicationId);
    setApplicationDetail(null);
    setView('applications');
  }
  function openJobs() {
    setSearch('');
    setView('jobs');
  }
  function openRecent(item) {
    if (recruiter) return openPipeline('all', item.id);
    setSelectedJob(item.id);
    setReport(null);
    setView('match');
  }
  const filteredApplications = applications.filter((item) => (!recruiter || pipelineStatus === 'all' || item.status === pipelineStatus) && (!recruiter || pipelineJob === 'all' || item.job_id === pipelineJob));
  return <div className="app-shell"><a className="skip-link" href="#main-content">Skip to content</a>
    <Sidebar nav={nav} view={view} user={user} logout={logout} navigate={(key) => {
      if (key === 'new-job') { setEditingJob(null); setRequiredSkills([]); setPreferredSkills([]); }
      setReviewId(null);
      setView(key); setError(''); setMessage('');
    }}/>
    <main className="main-area"><header className="topbar"><div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{nav.find(([key]) => key === view)?.[1]}</strong></div>{!(recruiter && view === 'applications') && <TextSizeControl/>}<div className="notification-control"><button type="button" className="notification-trigger" aria-label={`Notifications, ${notifications.filter(item => !item.read_at).length} unread`} aria-expanded={notificationOpen} onClick={() => setNotificationOpen(!notificationOpen)}><Bell size={19}/>{notifications.some(item => !item.read_at) && <i>{notifications.filter(item => !item.read_at).length}</i>}</button>{notificationOpen && <section className="notification-menu" aria-label="Notifications"><header><strong>Notifications</strong><button type="button" onClick={markAllNotifications}>Mark all read</button></header>{notifications.length ? notifications.slice(0,12).map(item=><button type="button" className={`notification-item${item.read_at?'':' is-unread'}`} key={item.id} onClick={()=>markNotification(item)}><strong>{item.title}</strong><span>{item.body}</span><small>{fmtDate(item.created_at)}</small></button>) : <p className="notification-empty">Updates will appear here.</p>}</section>}</div><span className="avatar avatar-lilac small-avatar">{user.name.slice(0, 2).toUpperCase()}</span></header><div id="main-content" className={`page-content app-content ${recruiter && view === 'applications' ? 'pipeline-content' : !recruiter && view === 'overview' ? 'candidate-content' : !recruiter && view === 'jobs' ? 'jobs-content' : ''}`}>
      {!(recruiter && view === 'applications') && !(view === 'overview' && !recruiter) && !(view === 'jobs' && !recruiter) && <section className={view === 'overview' ? 'greeting-row scenic' : 'greeting-row'}><div><h1>{view === 'overview' ? `Hello, ${user.name.split(' ')[0]}` : view === 'new-job' && editingJob ? 'Edit job' : nav.find(([key]) => key === view)?.[1]}</h1><p className="subheading">{{overview: recruiter ? 'Here’s a look at your hiring activity.' : 'Here’s your job search at a glance.', jobs: recruiter ? 'Manage your listings and decide which roles are open.' : 'Find a role and compare it with your CV.', 'new-job': 'Tell candidates what the role involves and which skills matter.', match: 'See how your experience fits a role before you apply.', improve: 'Refine your wording and save a separate version.', applications: recruiter ? 'Review evidence and update each candidate’s stage.' : 'Track your progress and manage CV access.', profile: 'Manage your uploads and choose a CV to improve.'}[view]}</p></div></section>}
      {error && <p className="error banner" role="alert">{error}</p>}{message && <p className="success banner" role="status">{message}</p>}
      {view === 'improve' && !recruiter && <CvImprovementStudio api={api} send={send} jobs={jobs} resumes={resumes} selectedJob={selectedJob} setSelectedJob={setSelectedJob} selectedResume={selectedResume} setSelectedResume={setSelectedResume} />}
      {view === 'overview' && !recruiter && <CandidateDashboard user={user} jobs={jobs} applications={applications} resumes={resumes} selectedResume={selectedResume} setSelectedResume={setSelectedResume} selectedJob={selectedJob} setSelectedJob={setSelectedJob} setView={setView} />}
      {view === 'overview' && recruiter && <><div className="stats-grid">
        <StatCard icon={BriefcaseBusiness} label={recruiter ? 'Jobs posted' : 'Open jobs'} count={jobs.length} onClick={openJobs}/>
        <StatCard icon={UsersRound} label={recruiter ? 'Applications received' : 'My applications'} count={applications.length} onClick={() => openPipeline()}/>
        {recruiter
          ? <StatCard icon={FileText} label="Awaiting review" count={applications.filter(item => item.status === 'applied').length} onClick={() => openPipeline('applied')}/>
          : <StatCard icon={FileText} label="CVs uploaded" count={resumes.length} onClick={() => setView('profile')}/>}
      </div><section className="panel">
        <h3>{recruiter ? 'Recent applications' : 'Latest openings'}</h3>
        {(recruiter ? applications : jobs).slice(0,3).map(item =>
          <button className="list-row dashboard-row" key={item.id} onClick={() => openRecent(item)}>
            <span>{item.title}<small className="row-subtitle">{recruiter ? item.candidate_name : item.company}</small></span>
            {recruiter && <span className="status-pill" data-stage={item.status}>{item.status}</span>}
            <span className="text-link">{recruiter ? 'Review application' : 'Analyze match'} <ArrowRight size={18}/></span>
          </button>)}
        {!(recruiter ? applications : jobs).length && <p>{recruiter ? 'New applications will appear here as candidates apply.' : 'New jobs will appear here as recruiters publish them.'}</p>}
        <div className="action-row">
          {recruiter ? <>
            <button className="button button-dark" onClick={() => openPipeline()}>Candidate pipeline</button>
            <button className="button button-outline" onClick={() => { setEditingJob(null); setRequiredSkills([]); setPreferredSkills([]); setView('new-job'); }}><Plus size={20}/> Post a job</button>
          </> : <>
            <button className="button button-dark" onClick={openJobs}>Explore jobs</button>
            <button className="button button-outline" onClick={() => setView(resumes.length ? 'improve' : 'profile')}>{resumes.length ? 'Improve my CV' : 'Upload my CV'}</button>
          </>}
        </div>
      </section></>}
      {view === 'new-job' && recruiter && <section className="panel job-form-panel"><form key={editingJob?.id || 'new'} className="form-stack" onSubmit={createJob}><div className="form-grid"><label>Job title<input name="title" defaultValue={editingJob?.title || ''} required maxLength="160" placeholder="Backend Developer" /></label><label>Company<input name="company" defaultValue={editingJob?.company || ''} required maxLength="160" placeholder="Your company" /></label><label>Location<input name="location" defaultValue={editingJob?.location || ''} required maxLength="160" placeholder="Dhaka · Hybrid" /></label></div><label>Description<textarea name="description" defaultValue={editingJob?.description || ''} required rows="5" maxLength="10000" placeholder="Describe the responsibilities, team, and experience needed." /></label><div className="form-grid skill-fields"><SkillField label="Required skills" value={requiredSkills} onChange={setRequiredSkills} placeholder="e.g. JavaScript" /><SkillField label="Preferred skills" value={preferredSkills} onChange={setPreferredSkills} placeholder="e.g. Docker" /></div>{editingJob && <p className="hint">Skill requirements stay fixed once someone has applied. You can still update the job details.</p>}<div className="action-row"><button className="button button-dark publish-button" disabled={busy}>{editingJob ? 'Save changes' : 'Publish job'}</button>{editingJob && <button type="button" className="button button-outline" onClick={() => { setEditingJob(null); setView('jobs'); }}>Cancel</button>}</div></form></section>}
      {view === 'jobs' && !recruiter && <CandidateJobs jobs={jobs} applications={applications} resumes={resumes} search={search} setSearch={setSearch} selectedResume={selectedResume} setSelectedResume={setSelectedResume} setSelectedJob={setSelectedJob} setReport={setReport} setView={setView}/>}
      {view === 'jobs' && recruiter && <><div className="section-heading"><h3>Your posted jobs</h3>{!recruiter && <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search jobs" aria-label="Search jobs" />}</div>{filteredJobs.length ? <div className="cards-list">{filteredJobs.map((job) => <article className="panel job-card" key={job.id}><div><span className="section-eyebrow">{job.company} · {job.location}</span><h3>{job.title}</h3><p>{job.description}</p><div className="skills">{job.required_skills.map((skill) => <span key={skill}>{skill}</span>)}</div><small className="muted">Posted {fmtDate(job.created_at)} · {job.status}</small></div><div className="job-actions"><button className="button button-outline" onClick={() => editJob(job)}>Edit job</button><button className="button button-outline" disabled={busy} onClick={() => action(() => send(`/jobs/${job.id}`, { status: job.status === 'open' ? 'closed' : 'open' }, 'PATCH'))}>{job.status === 'open' ? 'Close job' : 'Reopen job'}</button></div></article>)}</div> : <div className="panel empty">No jobs yet. Post your first role.</div>}</>}
      {view === 'profile' && !recruiter && <><section className="panel"><h3>Candidate profile</h3><p className="muted">Add the details you want recruiters to see when reviewing your application.</p><form className="form-stack" onSubmit={async event=>{event.preventDefault();const form=new FormData(event.currentTarget);await action(async()=>{const result=await send('/profile',{headline:form.get('headline'),phone:form.get('phone'),location:form.get('location'),portfolioUrl:form.get('portfolioUrl')},'PUT');setProfile(result.profile);},'Profile saved.')}}><div className="form-grid"><label>Professional headline<input name="headline" maxLength="160" defaultValue={profile?.headline||''} placeholder="Product designer · 5 years"/></label><label>Phone<input name="phone" maxLength="40" defaultValue={profile?.phone||''} placeholder="+880…"/></label><label>Location<input name="location" maxLength="120" defaultValue={profile?.location||''} placeholder="Dhaka, Bangladesh"/></label><label>Portfolio or LinkedIn URL<input name="portfolioUrl" type="url" maxLength="500" defaultValue={profile?.portfolio_url||''} placeholder="https://…"/></label></div><button className="button button-dark" disabled={busy}>Save profile</button></form></section><section className="panel"><h3>Upload a CV</h3><p className="muted">Readable PDF or DOCX, up to 5 MB. The file stays private and is never served from the website.</p><form className="form-stack" onSubmit={uploadResume}><input type="file" name="resume" accept=".pdf,.docx" required /><button className="button button-dark" disabled={busy}>Upload and extract text</button></form></section><section className="panel"><h3>My CVs</h3>{resumes.length ? resumes.map((resume) => <div className="list-row" key={resume.id}><span>{resume.original_name}</span><small>{fmtDate(resume.created_at)}</small><button className="text-link" onClick={() => { setSelectedResume(resume.id); setView('match'); }}>Use for matching →</button><button className="text-link" onClick={() => { setSelectedResume(resume.id); setView('improve'); }}>Improve CV →</button><button className="text-link danger" disabled={busy || resume.used_in_application} title={resume.used_in_application ? 'Withdraw applications using this CV first' : 'Delete CV'} onClick={() => deleteResume(resume)}>Delete</button>{resume.used_in_application && <small>Withdraw linked applications before deleting</small>}</div>) : <p className="muted">No CV uploaded yet.</p>}</section>{preview && <section className="panel"><h3>Extracted text preview</h3><pre className="preview">{preview}</pre><p className="hint">Check that the extraction is readable before relying on a report.</p></section>}</>}
      {view === 'match' && !recruiter && <><section className="panel"><h3>CV match studio</h3><p className="muted">Select a job and uploaded CV. Matching checks exact skill phrases and shows the source line for each match.</p><div className="form-grid"><label>Job<select value={selectedJob} onChange={(event) => { setSelectedJob(event.target.value); setReport(null); }}><option value="">Select a job</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title} · {job.company}</option>)}</select></label><label>CV<select value={selectedResume} onChange={(event) => { setSelectedResume(event.target.value); setReport(null); }}><option value="">Select a CV</option>{resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.original_name}</option>)}</select></label></div><label className="consent-control"><input type="checkbox" checked={shareResume} onChange={(event) => setShareResume(event.target.checked)} /><span><strong>Share this CV with the recruiter</strong><small>The recruiter can read and download this CV only while you allow access. You can change this later.</small></span></label><div className="action-row"><button className="button button-dark" disabled={busy || !selectedJob || !selectedResume} onClick={analyze}>Analyze CV</button><button className="button button-outline" disabled={busy || !selectedJob || !selectedResume} onClick={apply}>Apply to job</button><button className="button button-outline" disabled={!selectedResume} onClick={() => setView('improve')}>Improve this CV →</button></div>{!resumes.length && <p className="hint">Upload a CV in My CVs first.</p>}</section><Report report={report} /></>}
      {view === 'applications' && recruiter && <RecruiterPipeline api={api} jobs={jobs} applications={applications} busy={busy} setBusy={setBusy} setError={setError} refresh={refresh} send={send} viewApplicationResume={viewApplicationResume} applicationDetail={applicationDetail} setApplicationDetail={setApplicationDetail} onPostJob={() => { setEditingJob(null); setRequiredSkills([]); setPreferredSkills([]); setView('new-job'); }} />}
      {view === 'applications' && !recruiter && <>
        <div className="section-heading"><h3>{recruiter ? 'Candidate pipeline' : 'My applications'}</h3></div>
        {recruiter && <div className="pipeline-filters"><label>Job<select value={pipelineJob} onChange={(event) => setPipelineJob(event.target.value)}><option value="all">All jobs</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}</select></label><label>Stage<select value={pipelineStatus} onChange={(event) => setPipelineStatus(event.target.value)}><option value="all">All stages</option>{['applied', 'reviewing', 'interview', 'shortlisted', 'rejected'].map((status) => <option key={status} value={status}>{status}</option>)}</select></label><span>{filteredApplications.length} shown</span></div>}
        {filteredApplications.length ? <div className="cards-list">{filteredApplications.map((application) => <article className="panel application-card" key={application.id}>
          <div className="application-top"><div><span className="section-eyebrow">{application.company} · {fmtDate(application.created_at)}</span><h3>{application.title}</h3><p className="muted">{recruiter ? application.candidate_name : application.resume_name}</p>{recruiter&&application.candidate_headline&&<p className="candidate-profile-summary">{application.candidate_headline}{application.candidate_location?` · ${application.candidate_location}`:''}{application.candidate_portfolio_url&&<> · <a href={application.candidate_portfolio_url} target="_blank" rel="noopener noreferrer">Portfolio <ArrowUpRight size={14}/></a></>}</p>}</div><span className="status-pill" data-stage={application.status}>{application.status}</span></div>
          {!recruiter && application.status === 'interview' && application.interview_at && <section className="candidate-interview-details"><div className="candidate-interview-heading"><span className="candidate-interview-icon"><CalendarDays size={20}/></span><div><h4>Interview scheduled</h4><p>{formatInterviewDate(application.interview_at, application.interview_timezone)}</p></div></div><p className="candidate-interview-timezone">Timezone: {application.interview_timezone || 'Your local timezone'}</p>{application.interview_interviewer&&<p className="candidate-interviewer"><strong>Interviewer</strong>{application.interview_interviewer}</p>}{application.interview_link?<a className="button button-dark" href={application.interview_link} target="_blank" rel="noopener noreferrer">Join interview<ArrowUpRight size={16}/></a>:<p className="candidate-interview-note">The recruiter has not added a meeting link yet.</p>}</section>}
          {!recruiter && <ApplicationTimeline status={application.status}/>}
          <details className="report-disclosure" open={reviewId === application.id}><summary id={'review-' + application.id}><span className="mini-score">{application.match_report.score}%</span><strong>Skill evidence</strong><span className="summary-hint">View report</span></summary><Report report={application.match_report} /></details>
          {recruiter ? <><div className="review-actions">{application.share_resume ? <><button className="button button-outline" onClick={() => viewApplicationResume(application)}>Review shared CV</button><a className="button button-outline" href={`/api/applications/${application.id}/resume-file`}>Download CV</a></> : <p className="hint">The candidate has not shared their CV file. Review the skill evidence above.</p>}</div><label className="stage-control">Update stage<select value={application.status} disabled={busy} onChange={(event) => action(() => send(`/applications/${application.id}`, { status: event.target.value }, 'PATCH'), 'Application stage updated.')}><option value="applied">Applied</option><option value="reviewing">Reviewing</option><option value="interview">Interview</option><option value="shortlisted">Shortlisted</option><option value="rejected">Rejected</option></select></label>{applicationDetail?.id === application.id && <section className="resume-detail"><div className="section-heading"><h4>{applicationDetail.name}</h4><button className="text-link" onClick={() => setApplicationDetail(null)}>Close</button></div><pre>{applicationDetail.text}</pre></section>}</> : <><label className="consent-control"><input type="checkbox" checked={application.share_resume} disabled={busy} onChange={(event) => action(() => send(`/applications/${application.id}/share`, { shareResume: event.target.checked }, 'PATCH'), event.target.checked ? 'CV sharing enabled.' : 'CV sharing stopped.')} /><span><strong>Share CV with this recruiter</strong><small>{application.share_resume ? 'The recruiter can review and download your CV.' : 'Only the match report is visible to the recruiter.'}</small></span></label><button className="text-link danger" disabled={busy} onClick={() => withdraw(application)}>Withdraw application</button></>}
        </article>)}</div> : <div className="panel empty">{applications.length ? 'No applications match these filters.' : 'No applications yet.'}</div>}
      </>}
      <footer className="footer-note">Match scores describe documented skill evidence. Recruiters make all hiring decisions.</footer>
    </div></main>
  </div>;
}
export default App;
