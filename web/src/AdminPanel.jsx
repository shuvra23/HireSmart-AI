import React, { useState, useEffect } from 'react';
import { UsersRound, BriefcaseBusiness, FileText, ArrowUpRight, ArrowRight, RefreshCw, Search, ShieldCheck, ChevronRight, Download, X, CalendarDays, Mail, Clock, StickyNote, Activity, ExternalLink, BarChart3, TrendingUp } from 'lucide-react';
import { Sidebar } from './Identity';
import './admin.css';

const nav = [['overview', 'Overview'], ['users', 'Users'], ['jobs', 'Jobs'], ['applications', 'Applications']];
const icons = { users: UsersRound, jobs: BriefcaseBusiness, applications: FileText };
const date = value => new Date(value).toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' });

function Metric({ kind, label, data, navigate }) {
  const Icon = icons[kind];
  const days = data.daily || [];
  const peak = Math.max(1, ...days.map(day => day[kind]));
  const context = kind === 'users' ? 'Candidate and recruiter accounts' : kind === 'jobs' ? 'Roles published by recruiters' : `${data.counts.applicants} unique ${data.counts.applicants === 1 ? 'applicant' : 'applicants'} in the pipeline`;
  return <button className="ad-metric" data-kind={kind} onClick={() => navigate(kind)}>
    <span className="ad-line"><span className="ad-icon"><Icon size={22}/></span><span className="ad-metric-label">{kind === 'jobs' ? 'Job posts' : label}</span><ArrowUpRight size={20}/></span>
    <span className="ad-line"><strong>{data.counts[kind].toLocaleString()}</strong>
      {days.length > 0 && <span className="ad-bars" aria-hidden="true">{days.map(day =>
        <i key={day.label} title={day.label + ' UTC · ' + day[kind]} style={{height: Math.max(5, day[kind] / peak * 100) + '%', opacity: day[kind] ? 1 : .2}}/>
      )}</span>}
    </span>
    <span className="ad-caption"><b>{days.reduce((sum, day) => sum + day[kind], 0)} new</b> this week <span aria-hidden="true">·</span> {context}
    </span>
  </button>;
}

const columns = {
  jobs: [['Job title','title'], ['Company','company'], ['Recruiter','recruiter_name'],
    ['Location','location'], ['Posted','created_at'], ['Status','status'], ['Applications','application_count']],
  applications: [['Applicant','candidate_name'], ['Email','candidate_email'], ['Job title','title'],
    ['Company','company'], ['Stage','status'], ['Applied','created_at']],
  users: [['Name','name'], ['Email','email'], ['Role','role'], ['Joined','created_at'], ['Account','account_disabled']],
};

function AdminTable({ kind, rows, showApplicants, openApplication }) {
  const fields = columns[kind];
  function cell(item, key) {
    if (key === 'created_at') return <time dateTime={item.created_at}>{date(item.created_at)}</time>;
    if (key === 'account_disabled') return <span className="ad-badge" data-state={item.account_disabled ? 'closed' : 'open'}>{item.account_disabled ? 'Suspended' : 'Active'}</span>;
    if (key === 'status' || key === 'role') return <span className="ad-badge" data-state={item[key]}>{item[key]}</span>;
    if (key === 'application_count') {
      const count = item.application_count;
      if (!count) return <span className="ad-no-applicants"><UsersRound size={18} aria-hidden="true"/>No applicants</span>;
      const label = count.toLocaleString() + (count === 1 ? ' applicant' : ' applicants');
      return <button className="ad-applicants"
        aria-label={`View ${label} for ${item.title} at ${item.company}`}
        onClick={() => showApplicants(item)}>
        <UsersRound size={18} aria-hidden="true"/>{label}<ChevronRight size={17} aria-hidden="true"/>
      </button>;
    }
    if (kind === 'jobs' && key === 'title' && item.application_count > 0) {
      return <button className="ad-title" onClick={() => showApplicants(item)}>{item.title}</button>;
    }
    if (kind === 'applications' && key === 'candidate_name') {
      return <button className="ad-title" onClick={() => openApplication(item.id)}>{item.candidate_name}</button>;
    }
    return item[key] || '—';
  }
  return <table className="ad-table" aria-label={kind === 'jobs' ? 'Applications by job' : kind}>
    <thead><tr>{fields.map(([label,key]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
    <tbody>{rows.map(item => <tr key={item.id}>
      {fields.map(([label,key]) => <td key={key} data-label={label}>{cell(item,key)}</td>)}
    </tr>)}</tbody>
  </table>;
}

function AdminApplicationDetail({ detail, onClose }) {
  if (!detail) return null;
  const { application, notes, events } = detail;
  const report = application.match_report;
  return <div className="ad-detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <aside className="ad-detail-drawer" role="dialog" aria-modal="true" aria-labelledby="admin-application-title">
      <header className="ad-detail-header"><div><span className="ad-kicker">APPLICATION REVIEW</span><h2 id="admin-application-title">{application.candidate_name}</h2><p>{application.title} · {application.company}</p></div><button className="ad-close" type="button" aria-label="Close applicant details" onClick={onClose}><X size={21}/></button></header>
      <div className="ad-detail-body">
        <div className="ad-detail-summary"><div className="ad-detail-score"><strong>{application.match_report.score}%</strong><span>Documented match</span></div><div><span className="ad-badge" data-state={application.status}>{application.status}</span><p className="ad-detail-meta"><Clock size={15}/>{new Date(application.created_at).toLocaleString()}</p></div></div>
        <section className="ad-detail-section"><h3>Candidate details</h3><p><Mail size={16}/><a href={`mailto:${application.candidate_email}`}>{application.candidate_email}</a></p><p><BriefcaseBusiness size={16}/>{application.recruiter_name} · {application.location}</p><p><FileText size={16}/>{application.resume_name}{application.share_resume ? ' · CV shared' : ' · Match evidence only'}</p></section>
        {application.interview_at && <section className="ad-detail-section ad-detail-interview"><h3>Interview scheduled</h3><p><CalendarDays size={16}/>{new Intl.DateTimeFormat(undefined, { dateStyle:'full', timeStyle:'short', timeZone:application.interview_timezone || undefined }).format(new Date(application.interview_at))}</p>{application.interview_interviewer&&<p><UsersRound size={16}/>{application.interview_interviewer}</p>}{application.interview_link&&<a href={application.interview_link} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/>Open meeting link</a>}</section>}
        {report && <section className="ad-detail-section"><h3>Skill evidence</h3><p className="ad-detail-note">{report.method}</p><div className="ad-evidence-list">{[...report.required, ...report.preferred].map(item => <div key={item.skill}><span className={item.evidence ? 'evidence-found' : 'evidence-missing'}>{item.evidence ? '✓' : '—'} {item.skill}</span><small>{item.evidence || 'Not found in the uploaded CV'}</small></div>)}</div></section>}
        {application.resume_text && <section className="ad-detail-section"><details><summary>Read shared CV text</summary><pre className="ad-resume-preview">{application.resume_text}</pre></details></section>}
        <section className="ad-detail-section"><h3><StickyNote size={17}/> Recruiter notes <span>{notes.length}</span></h3>{notes.length ? notes.map(note => <article className="ad-note" key={note.id}><p>{note.note}</p><small>{note.author_name} · {new Date(note.created_at).toLocaleString()}</small></article>) : <p className="ad-empty-inline">No recruiter notes yet.</p>}</section>
        <section className="ad-detail-section"><h3><Activity size={17}/> Activity history</h3>{events.length ? <div className="ad-event-list">{events.map(event => <div className="ad-event" key={event.id}><i/><div><strong>{event.detail}</strong><small>{event.actor_name || 'System'} · {new Date(event.created_at).toLocaleString()}</small></div></div>)}</div> : <p className="ad-empty-inline">No activity recorded yet.</p>}</section>
      </div>
    </aside>
  </div>;
}

function AdminAnalytics({ data }) {
  const stageLabels = { applied: 'Applied', reviewing: 'In review', interview: 'Interview', shortlisted: 'Shortlisted', rejected: 'Not selected', withdrawn: 'Withdrawn' };
  const stageRows = Object.fromEntries((data.stages || []).map((item) => [item.status, item.count]));
  const maxDaily = Math.max(1, ...(data.daily || []).map((item) => item.applications));
  const totalApplications = data.counts.applications || 0;
  const interviewed = stageRows.interview || 0;
  const shortlisted = stageRows.shortlisted || 0;
  return <section className="ad-analytics">
    <header className="ad-analytics-heading"><div><span className="ad-kicker"><BarChart3 size={15}/> OPERATIONS SIGNALS</span><h2>Hiring analytics</h2><p>See where applications are moving and which roles need attention.</p></div><span className="ad-analytics-updated"><TrendingUp size={16}/> Live from your workspace</span></header>
    <div className="ad-analytics-grid">
      <article className="ad-analytics-card ad-funnel-card"><div className="ad-analytics-card-heading"><div><span>Application funnel</span><strong>{totalApplications ? `${Math.round((shortlisted / totalApplications) * 100)}%` : '—'}</strong></div><small>shortlisted rate</small></div><div className="ad-funnel-list">{Object.entries(stageLabels).map(([key, label]) => <div className="ad-funnel-row" key={key}><span>{label}</span><i><b style={{ width: `${totalApplications ? Math.max(4, (stageRows[key] || 0) / totalApplications * 100) : 4}%` }}/></i><strong>{stageRows[key] || 0}</strong></div>)}</div></article>
      <article className="ad-analytics-card"><div className="ad-analytics-card-heading"><div><span>Application activity</span><strong>{interviewed}</strong></div><small>interviews scheduled</small></div><p className="ad-report-stat">{data.conversion?.avg_days_to_interview ?? '—'} days average to interview</p><div className="ad-daily-bars" aria-label="Applications received over the last seven days">{(data.daily || []).map((item) => <div key={item.label}><i style={{ height: `${Math.max(8, item.applications / maxDaily * 100)}%` }} title={`${item.label}: ${item.applications} applications`}/><small>{item.label.split(' ')[1]}</small></div>)}</div></article>
      <article className="ad-analytics-card ad-top-jobs"><div className="ad-analytics-card-heading"><div><span>Roles by demand</span><strong>{data.topJobs?.length || 0}</strong></div><small>published roles</small></div><div className="ad-top-job-list">{(data.topJobs || []).slice(0, 4).map((job) => <div key={job.id}><span><strong>{job.title}</strong><small>{job.company} · {job.applications} {job.applications === 1 ? 'application' : 'applications'}</small></span><b>{job.interviews} interviews</b></div>)}</div></article>
    </div>
  </section>;
}

function Record({ kind, item, open, activity }) {
  const Icon = icons[kind];
  const state = item.role || item.status;
  const Tag = open ? 'button' : 'article';
  const detail = kind === 'users' ? item.email : kind === 'jobs'
    ? [item.company, item.location, 'Posted by ' + item.recruiter_name].filter(Boolean).join(' · ')
    : item.title + ' · ' + item.company;
  return <Tag className="ad-record" data-kind={kind} onClick={open}>
    <span className="ad-icon" aria-hidden="true">{item.name ? item.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase() : <Icon size={20}/>}</span>
    <span className="ad-copy">
      {activity && <span>{kind === 'jobs' ? 'Job posted' : 'Application received'}</span>}
      <strong>{item.name || item.candidate_name || item.title}</strong>
      <span>{detail}</span>
      {kind === 'applications' && !activity && <span>{item.candidate_email}</span>}
      {kind === 'jobs' && <b className="ad-count">{item.application_count} {item.application_count === 1 ? 'application' : 'applications'} <ArrowRight size={15}/></b>}
    </span>
    <span className="ad-meta"><span className="ad-badge" data-state={state}>{state}</span><time dateTime={item.created_at}>{date(item.created_at)}</time></span>
    {open && <ChevronRight size={17}/>}
  </Tag>;
}

export default function AdminPanel({ user, onLogout, api, TextSizeControl }) {
  const [view, setView] = useState('overview');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [updated, setUpdated] = useState('');
  const [detailId, setDetailId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState('');
  const [audit, setAudit] = useState([]);
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setData(await api('/admin/overview'));
      setUpdated(new Date().toLocaleTimeString(undefined, { hour:'numeric', minute:'2-digit' }));
    } catch (cause) { setError(cause.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  useEffect(() => { if (view === 'users') api('/admin/audit-log').then(result=>setAudit(result.events)).catch(()=>setAudit([])); }, [view, data]);
  useEffect(() => {
    if (!detailId) { setDetail(null); return undefined; }
    let active = true;
    setDetail(null); setDetailError('');
    api(`/admin/applications/${detailId}`).then(result => { if (active) setDetail(result); }).catch(cause => { if (active) setDetailError(cause.message); });
    return () => { active = false; };
  }, [detailId]);
  const [job, setJob] = useState(null);
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState(null);
  const [directoryError, setDirectoryError] = useState('');
  const directory = view === 'jobs' || view === 'applications';
  useEffect(() => {
    setDirectoryError('');
    setRecords(null);
    if (!directory || !data) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ kind:view, search:query, status:filter, page, job:job?.id || '', from, to });
    const timer = setTimeout(async () => {
      try {
        const result = await api('/admin/records?' + params, { signal:controller.signal });
        if (controller.signal.aborted) return;
        if (!result.items.length && page > 1) setPage(1);
        else setRecords(result);
      } catch (cause) {
        if (!controller.signal.aborted) setDirectoryError(cause.message);
      }
    }, query ? 200 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [data, view, directory, query, filter, page, job, from, to]);
  function resetPage(next = 1) {
    setPage(next);
  }
  function navigate(next, search = '', selectedJob = null) {
    setView(next);
    setQuery(search);
    setJob(selectedJob);
    setFilter('');
    setFrom(''); setTo('');
    resetPage();
    window.scrollTo(0, 0);
  }
  const showApplicants = item => navigate('applications', '', { id:item.job_id || item.id, title:item.title, company:item.company });
  const openApplication = id => setDetailId(id);
  async function toggleUser(user) {
    const action = user.account_disabled ? 'restore' : 'suspend';
    if (!window.confirm(`${action === 'suspend' ? 'Suspend' : 'Restore'} ${user.name}'s account? This will sign out all active sessions.`)) return;
    try { await api(`/admin/users/${user.id}/status`, { method:'PATCH', body:JSON.stringify({ disabled:!user.account_disabled }) }); await refresh(); }
    catch (cause) { setDirectoryError(cause.message); }
  }
  const overview = view === 'overview';
  const title = nav.find(([key]) => key === view)[1];
  const items = data?.users || [];
  const states = view === 'jobs' ? ['open','closed'] : view === 'applications'
    ? ['applied','reviewing','interview','shortlisted','rejected','withdrawn'] : ['candidate','recruiter'];
  const matches = directory ? records?.items || [] : items.filter(item => (!filter || item.role === filter) &&
    [item.name,item.email,item.role].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const total = directory ? records?.total || 0 : matches.length;
  const pending = directory && !records;
  return <div className={`ad-shell${overview ? ' ad-overview' : ''}`}><a className="skip-link" href="#main-content">Skip to content</a>
    <Sidebar nav={nav} view={view} navigate={navigate} user={user} logout={onLogout}/>
    <main id="main-content" className="main-area">
      <header className="ad-top"><ShieldCheck size={21}/> Admin <ChevronRight size={16}/><strong>{title}</strong><TextSizeControl/></header>
      <div className="ad-body">
        <div className={`ad-heading${overview ? ' ad-overview-heading' : ''}`}>
          <div>{overview && <div className="ad-kicker"><span>Operations center</span><span className="ad-live"><i/> Live data</span></div>}<h1>{overview ? 'Hiring overview' : title}</h1>
            <p>{overview ? 'A clear view of jobs, applicants, and team activity.' : view === 'users' ? 'Candidate and recruiter accounts' : view === 'jobs' ? 'Job postings by company and recruiter' : 'Candidate submissions by hiring stage'}</p>
          </div>
          <button className="ad-refresh" onClick={refresh} disabled={loading}><RefreshCw size={17}/>{loading ? 'Updating…' : 'Refresh'}</button>
        </div>
        {error && <p className="error banner" role="alert">{error}</p>}
        {data && (overview ? <>
          <div className="ad-metrics">{nav.slice(1).map(([kind,label]) => <Metric key={kind} {...{kind,label,data,navigate}}/>)}</div>
          <AdminAnalytics data={data}/>
          <section className="ad-jobs-section">
            <header><div><h2>Job performance</h2><p>{data.counts.jobs} published {data.counts.jobs === 1 ? 'role' : 'roles'} · Applications received for each role</p></div><button onClick={() => navigate('jobs')}>View all jobs <ArrowRight size={17}/></button></header>
            {data.jobs.length > 0 && <AdminTable kind="jobs" rows={data.jobs} showApplicants={showApplicants} openApplication={openApplication}/>}
            {!data.jobs.length && <p>No jobs posted yet.</p>}
          </section>
        </> : <section>
          {job && <header className="ad-job"><div><h2>{job.title}</h2><span>{job.company}</span></div>
            <button onClick={() => navigate('jobs')}>All job posts <ArrowRight size={17}/></button>
            <button onClick={() => navigate('applications')}>All applications <ArrowRight size={17}/></button>
          </header>}
          <header className="ad-tools">
            <label><Search size={19}/><input type="search" aria-label={'Search '+view} maxLength={500} placeholder={view === 'applications' ? 'Search applicants, emails or jobs' : 'Search '+view} value={query} onChange={e => { setQuery(e.target.value); resetPage(); }}/></label>
            <select aria-label={view === 'users' ? 'Filter by role' : 'Filter by status'} value={filter} onChange={e => { setFilter(e.target.value); resetPage(); }}>
              <option value="">{view === 'users' ? 'All roles' : 'All statuses'}</option>
              {states.map(state => <option key={state} value={state}>{state[0].toUpperCase()+state.slice(1)}</option>)}
            </select>
            {directory && <><label className="ad-date-filter"><CalendarDays size={17}/><input type="date" aria-label="From date" value={from} onChange={e => { setFrom(e.target.value); resetPage(); }}/><span>to</span><input type="date" aria-label="To date" value={to} onChange={e => { setTo(e.target.value); resetPage(); }}/></label><a className="ad-export" href={`/api/admin/export?kind=${view}&search=${encodeURIComponent(query)}&status=${encodeURIComponent(filter)}&job=${encodeURIComponent(job?.id || '')}&from=${from}&to=${to}`}><Download size={16}/> Export CSV</a></>}
            <span aria-live="polite">{directory ? pending ? '' : total + ' ' + (total === 1 ? view.slice(0,-1) : view) : matches.length + ' of ' + items.length + (data.counts.users > items.length ? ' most recent' : '')}</span>
          </header>
          {directoryError && <p role="alert">{directoryError}</p>}
          {pending && !directoryError && <p>Loading {view}…</p>}
          {matches.length > 0 && <AdminTable kind={view} rows={matches} showApplicants={showApplicants} openApplication={openApplication}/>}
          {view === 'users' && <section className="ad-user-controls"><h2>Account access</h2><p>Suspend or restore candidate and recruiter access. Existing sessions are signed out when an account is suspended.</p><div className="ad-user-actions">{matches.map(account=><article key={account.id}><span><strong>{account.name}</strong><small>{account.email} · {account.role}</small></span><button className={account.account_disabled?'ad-restore':'ad-suspend'} onClick={()=>toggleUser(account)}>{account.account_disabled?'Restore access':'Suspend access'}</button></article>)}</div><h3>Recent admin actions</h3>{audit.length?audit.slice(0,8).map(event=><p className="ad-audit-row" key={event.id}><strong>{event.action.replaceAll('_',' ')}</strong><span>{event.detail}</span><time>{date(event.created_at)}</time></p>):<p className="ad-empty-inline">No admin actions recorded yet.</p>}</section>}
          {!pending && !matches.length && <p>{query || filter ? 'No matching records.' : 'No '+view+' yet.'}</p>}
          {(query || filter || from || to) && <button className="ad-clear" onClick={() => navigate(view,'',job)}>Clear filters</button>}
          {directory && total > 20 && <header className="ad-pages">
            <button disabled={page === 1} onClick={() => resetPage(page-1)}>Previous</button>
            <span>Page {page} of {Math.ceil(total/20)}</span>
            <button disabled={page*20 >= total} onClick={() => resetPage(page+1)}>Next</button>
          </header>}
        </section>)}
        {updated && <footer>Updated at {updated}{overview && data.daily && ' · Daily counts use UTC'}</footer>}
      </div>
    </main>
    {detailError && <div className="ad-detail-error" role="alert">{detailError}<button onClick={() => setDetailError('')}><X size={16}/></button></div>}
    <AdminApplicationDetail detail={detail} onClose={() => setDetailId(null)}/>
  </div>;
}
