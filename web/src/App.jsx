import React, { useEffect, useState } from 'react';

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
const splitSkills = (text) => text.split(',').map((value) => value.trim()).filter(Boolean);
const fmtDate = (value) => new Date(value).toLocaleDateString();

function Auth({ onSuccess }) {
  const [mode, setMode] = useState('login');
  const [role, setRole] = useState('candidate');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      const data = await send(`/auth/${mode}`, {
        ...(mode === 'register' ? { name: form.get('name'), role } : {}),
        email: form.get('email'), password: form.get('password'),
      });
      onSuccess(data.user);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <div className="auth-page"><div className="auth-card">
    <div className="auth-brand"><span className="brand-mark">✦</span> hire<span>smart</span></div>
    <p className="eyebrow">EXPLAINABLE RECRUITMENT</p>
    <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
    <p className="muted">Find the right role or review applicants with clear evidence.</p>
    <div className="segmented"><button className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setError(''); }}>Sign in</button><button className={mode === 'register' ? 'selected' : ''} onClick={() => { setMode('register'); setError(''); }}>Register</button></div>
    <form onSubmit={submit} className="form-stack">
      {mode === 'register' && <><label>Full name<input name="name" required minLength="2" maxLength="100" autoComplete="name" /></label><label>Account type<select value={role} onChange={(event) => setRole(event.target.value)}><option value="candidate">Candidate</option><option value="recruiter">Recruiter</option></select></label></>}
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={mode === 'register' ? 10 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
      {mode === 'register' && <p className="hint">Use at least 10 characters.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button button-dark" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
  </div></div>;
}

function Report({ report }) {
  if (!report) return null;
  return <section className="panel report-panel">
    <div className="report-score"><strong>{report.score}%</strong><div><h3>Documented skill match</h3><p>{report.method}</p></div></div>
    <div className="report-columns">{[['Required skills', report.required], ['Preferred skills', report.preferred]].map(([title, items]) => <div key={title}><h4>{title}</h4>{items.length ? items.map((item) => <div className="evidence" key={item.skill}><strong className={item.evidence ? 'found' : 'missing'}>{item.evidence ? '✓' : '—'} {item.skill}</strong><p>{item.evidence || 'Not found in the uploaded CV'}</p></div>) : <p className="muted">None specified</p>}</div>)}</div>
    <p className="hint">Weights: required {report.weights.required}%, preferred {report.weights.preferred}%. {report.limitations}</p>
  </section>;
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

  useEffect(() => { api('/auth/me').then((data) => setUser(data.user)).catch(() => setUser(null)); }, []);
  useEffect(() => { if (user) refresh(user).catch((cause) => setError(cause.message)); }, [user]);
  async function refresh(current = user) {
    const requests = [api(current.role === 'recruiter' ? '/jobs?mine=1' : '/jobs'), api('/applications')];
    if (current.role === 'candidate') requests.push(api('/resumes'));
    const [jobData, appData, resumeData] = await Promise.all(requests);
    setJobs(jobData.jobs); setApplications(appData.applications);
    if (resumeData) setResumes(resumeData.resumes);
  }
  async function action(callback, success) {
    setBusy(true); setError(''); setMessage('');
    try { await callback(); await refresh(); if (success) setMessage(success); return true; }
    catch (cause) { setError(cause.message); return false; }
    finally { setBusy(false); }
  }
  async function logout() {
    try { await api('/auth/logout', { method: 'POST' }); } finally { setUser(null); setJobs([]); setResumes([]); setApplications([]); setReport(null); }
  }
  async function createJob(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form);
    body.requiredSkills = splitSkills(body.requiredSkills);
    body.preferredSkills = splitSkills(body.preferredSkills);
    if (await action(() => send('/jobs', body), 'Job published.')) event.currentTarget.reset();
  }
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
    await action(() => send('/applications', { jobId: selectedJob, resumeId: selectedResume }), 'Application submitted. The recruiter can now review it.');
  }
  async function deleteResume(resume) {
    if (!window.confirm(`Delete ${resume.original_name}? This permanently removes its stored file and extracted text.`)) return;
    if (await action(() => api(`/resumes/${resume.id}`, { method: 'DELETE' }), 'CV deleted.')) {
      if (selectedResume === resume.id) { setSelectedResume(''); setReport(null); setPreview(''); }
    }
  }
  async function withdraw(application) {
    if (!window.confirm(`Withdraw your application for ${application.title}? The recruiter will no longer see it.`)) return;
    await action(() => api(`/applications/${application.id}`, { method: 'DELETE' }), 'Application withdrawn.');
  }
  if (user === undefined) return <div className="loading-page">Loading HireSmart…</div>;
  if (!user) return <Auth onSuccess={(account) => { setUser(account); setView('overview'); setError(''); }} />;
  const recruiter = user.role === 'recruiter';
  const nav = recruiter ? [['overview', 'Dashboard'], ['jobs', 'My jobs'], ['new-job', 'Post a job'], ['applications', 'Candidate pipeline']] : [['overview', 'Overview'], ['jobs', 'Explore jobs'], ['match', 'CV match studio'], ['applications', 'Applications'], ['profile', 'My CVs']];
  const filteredJobs = jobs.filter((job) => `${job.title} ${job.company} ${job.location}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="app-shell">
    <aside className="sidebar" aria-label="Main navigation"><div className="brand"><span className="brand-mark">✦</span><span>hire<span className="brand-accent">smart</span></span></div><div className="workspace-label">{recruiter ? 'RECRUITER WORKSPACE' : 'CANDIDATE WORKSPACE'}</div><nav className="nav-list">{nav.map(([key, label]) => <button key={key} className={`nav-item ${view === key ? 'active' : ''}`} onClick={() => { setView(key); setError(''); setMessage(''); }}><span className="nav-icon">{key === 'overview' ? '◫' : key === 'jobs' ? '⌕' : key === 'applications' ? '▤' : '✳'}</span>{label}</button>)}</nav><div className="sidebar-spacer" /><div className="sidebar-tip"><div className="tip-icon">✦</div><strong>Evidence before assumptions.</strong><p>Match reports describe what is documented in a CV. People make hiring decisions.</p></div><button className="profile-button" onClick={logout}><span className="avatar avatar-lilac">{user.name.slice(0, 2).toUpperCase()}</span><span className="profile-copy"><strong>{user.name}</strong><small>{recruiter ? 'Recruiter' : 'Candidate'} · Sign out</small></span></button></aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{nav.find(([key]) => key === view)?.[1]}</strong></div><span className="avatar avatar-lilac small-avatar">{user.name.slice(0, 2).toUpperCase()}</span></header><div className="page-content app-content">
      <section className="greeting-row"><div><div className="eyebrow"><span className="live-dot" /> HIRESMART WORKSPACE</div><h1>{view === 'overview' ? `Hello, ${user.name.split(' ')[0]}` : nav.find(([key]) => key === view)?.[1]}</h1><p className="subheading">{recruiter ? 'Manage jobs and review every application with the candidate’s evidence.' : 'Explore roles, review your CV evidence, and track applications.'}</p></div></section>
      {error && <p className="error banner" role="alert">{error}</p>}{message && <p className="success banner" role="status">{message}</p>}
      {view === 'overview' && <><div className="stats-grid"><article className="stat-card"><div className="stat-label">{recruiter ? 'JOBS POSTED' : 'OPEN JOBS'}</div><div className="stat-main"><strong>{jobs.length}</strong></div></article><article className="stat-card"><div className="stat-label">{recruiter ? 'APPLICATIONS RECEIVED' : 'MY APPLICATIONS'}</div><div className="stat-main"><strong>{applications.length}</strong></div></article><article className="stat-card"><div className="stat-label">{recruiter ? 'AWAITING REVIEW' : 'CVS UPLOADED'}</div><div className="stat-main"><strong>{recruiter ? applications.filter((item) => item.status === 'applied').length : resumes.length}</strong></div></article></div><div className="panel"><h3>{recruiter ? 'Your next step' : 'Get started'}</h3><p className="muted">{recruiter ? 'Publish a job with required skills, then review applications in the candidate pipeline.' : 'Upload a readable PDF or DOCX CV, browse open jobs, and see a documented skill match before you apply.'}</p><button className="button button-dark" onClick={() => setView(recruiter ? 'new-job' : 'profile')}>{recruiter ? 'Post a job' : 'Upload my CV'} →</button></div></>}
      {view === 'new-job' && recruiter && <section className="panel"><h3>Publish a job</h3><form className="form-stack" onSubmit={createJob}><div className="form-grid"><label>Job title<input name="title" required maxLength="160" placeholder="Backend Developer" /></label><label>Company<input name="company" required maxLength="160" /></label><label>Location<input name="location" required maxLength="160" placeholder="Dhaka · Hybrid" /></label></div><label>Description<textarea name="description" required rows="5" maxLength="10000" /></label><div className="form-grid"><label>Required skills, comma separated<input name="requiredSkills" required placeholder="JavaScript, Node.js, SQL" /></label><label>Preferred skills, comma separated<input name="preferredSkills" placeholder="Docker, PostgreSQL" /></label></div><button className="button button-dark" disabled={busy}>Publish job</button></form></section>}
      {view === 'jobs' && <><div className="section-heading"><h3>{recruiter ? 'Your posted jobs' : 'Open jobs'}</h3>{!recruiter && <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search jobs" aria-label="Search jobs" />}</div>{filteredJobs.length ? <div className="cards-list">{filteredJobs.map((job) => <article className="panel job-card" key={job.id}><div><span className="section-eyebrow">{job.company} · {job.location}</span><h3>{job.title}</h3><p>{job.description}</p><div className="skills">{job.required_skills.map((skill) => <span key={skill}>{skill}</span>)}</div><small className="muted">Posted {fmtDate(job.created_at)} · {job.status}</small></div>{recruiter ? <button className="button button-outline" disabled={busy} onClick={() => action(() => send(`/jobs/${job.id}`, { status: job.status === 'open' ? 'closed' : 'open' }, 'PATCH'))}>{job.status === 'open' ? 'Close job' : 'Reopen job'}</button> : <button className="button button-outline" onClick={() => { setSelectedJob(job.id); setReport(null); setView('match'); }}>Analyze match →</button>}</article>)}</div> : <div className="panel empty">{recruiter ? 'No jobs yet. Post your first role.' : 'No open jobs yet.'}</div>}</>}
      {view === 'profile' && !recruiter && <><section className="panel"><h3>Upload a CV</h3><p className="muted">Readable PDF or DOCX, up to 5 MB. The file stays private and is never served from the website.</p><form className="form-stack" onSubmit={uploadResume}><input type="file" name="resume" accept=".pdf,.docx" required /><button className="button button-dark" disabled={busy}>Upload and extract text</button></form></section><section className="panel"><h3>My CVs</h3>{resumes.length ? resumes.map((resume) => <div className="list-row" key={resume.id}><span>{resume.original_name}</span><small>{fmtDate(resume.created_at)}</small><button className="text-link" onClick={() => { setSelectedResume(resume.id); setView('match'); }}>Use for matching →</button><button className="text-link" disabled={busy || resume.used_in_application} title={resume.used_in_application ? 'Withdraw applications using this CV first' : 'Delete CV'} onClick={() => deleteResume(resume)}>Delete</button>{resume.used_in_application && <small>Withdraw linked applications before deleting</small>}</div>) : <p className="muted">No CV uploaded yet.</p>}</section>{preview && <section className="panel"><h3>Extracted text preview</h3><pre className="preview">{preview}</pre><p className="hint">Check that the extraction is readable before relying on a report.</p></section>}</>}
      {view === 'match' && !recruiter && <><section className="panel"><h3>CV match studio</h3><p className="muted">Select a job and uploaded CV. Matching checks exact skill phrases and shows the source line for each match.</p><div className="form-grid"><label>Job<select value={selectedJob} onChange={(event) => { setSelectedJob(event.target.value); setReport(null); }}><option value="">Select a job</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title} · {job.company}</option>)}</select></label><label>CV<select value={selectedResume} onChange={(event) => { setSelectedResume(event.target.value); setReport(null); }}><option value="">Select a CV</option>{resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.original_name}</option>)}</select></label></div><div className="action-row"><button className="button button-dark" disabled={busy || !selectedJob || !selectedResume} onClick={analyze}>Analyze CV</button><button className="button button-outline" disabled={busy || !selectedJob || !selectedResume} onClick={apply}>Apply to job</button></div>{!resumes.length && <p className="hint">Upload a CV in My CVs first.</p>}</section><Report report={report} /></>}
      {view === 'applications' && <><h3>{recruiter ? 'Candidate pipeline' : 'My applications'}</h3>{applications.length ? <div className="cards-list">{applications.map((application) => <article className="panel application-card" key={application.id}><div className="application-top"><div><span className="section-eyebrow">{application.company} · {fmtDate(application.created_at)}</span><h3>{application.title}</h3><p className="muted">{recruiter ? application.candidate_name : application.resume_name}</p></div><span className="status-pill">{application.status}</span></div><Report report={application.match_report} />{recruiter && <label className="stage-control">Update stage<select value={application.status} disabled={busy} onChange={(event) => action(() => send(`/applications/${application.id}`, { status: event.target.value }, 'PATCH'), 'Application stage updated.')}><option value="applied">Applied</option><option value="reviewing">Reviewing</option><option value="interview">Interview</option><option value="shortlisted">Shortlisted</option><option value="rejected">Rejected</option></select></label>}{!recruiter && <button className="text-link" disabled={busy} onClick={() => withdraw(application)}>Withdraw application</button>}</article>)}</div> : <div className="panel empty">No applications yet.</div>}</>}
      <footer className="footer-note">✦ Match scores describe documented skill evidence. Recruiters make all hiring decisions.</footer>
    </div></main>
  </div>;
}
export default App;
