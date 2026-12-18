import React, { useState, useEffect } from 'react';
import { UsersRound, BriefcaseBusiness, FileText, ArrowUpRight, ArrowRight, RefreshCw, Search, ShieldCheck, ChevronRight } from 'lucide-react';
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
  users: [['Name','name'], ['Email','email'], ['Role','role'], ['Joined','created_at']],
};

function AdminTable({ kind, rows, showApplicants }) {
  const fields = columns[kind];
  function cell(item, key) {
    if (key === 'created_at') return <time dateTime={item.created_at}>{date(item.created_at)}</time>;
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
    return item[key] || '—';
  }
  return <table className="ad-table" aria-label={kind === 'jobs' ? 'Applications by job' : kind}>
    <thead><tr>{fields.map(([label,key]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
    <tbody>{rows.map(item => <tr key={item.id}>
      {fields.map(([label,key]) => <td key={key} data-label={label}>{cell(item,key)}</td>)}
    </tr>)}</tbody>
  </table>;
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
  const [updated, setUpdated] = useState('');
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
    const params = new URLSearchParams({ kind:view, search:query, status:filter, page, job:job?.id || '' });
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
  }, [data, view, directory, query, filter, page, job]);
  function resetPage(next = 1) {
    setPage(next);
  }
  function navigate(next, search = '', selectedJob = null) {
    setView(next);
    setQuery(search);
    setJob(selectedJob);
    setFilter('');
    resetPage();
    window.scrollTo(0, 0);
  }
  const showApplicants = item => navigate('applications', '', { id:item.job_id || item.id, title:item.title, company:item.company });
  const overview = view === 'overview';
  const title = nav.find(([key]) => key === view)[1];
  const items = data?.users || [];
  const states = view === 'jobs' ? ['open','closed'] : view === 'applications'
    ? ['applied','reviewing','interview','shortlisted','rejected'] : ['candidate','recruiter'];
  const matches = directory ? records?.items || [] : items.filter(item => (!filter || item.role === filter) &&
    [item.name,item.email,item.role].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const total = directory ? records?.total || 0 : matches.length;
  const pending = directory && !records;
  const activity = data && overview ? ['jobs','applications'].flatMap(kind => data[kind].map(item => ({kind,item})))
    .sort((a,b) => Date.parse(b.item.created_at) - Date.parse(a.item.created_at)).slice(0,5) : [];
  return <div className="ad-shell">
    <Sidebar nav={nav} view={view} navigate={navigate} user={user} logout={onLogout}/>
    <main className="main-area">
      <header className="ad-top"><ShieldCheck size={21}/> Admin <ChevronRight size={16}/><strong>{title}</strong><TextSizeControl/></header>
      <div className="ad-body">
        <div className="ad-heading">
          <div>{overview && <div className="ad-kicker"><span>Operations center</span><span className="ad-live"><i/> Live data</span></div>}<h1>{overview ? 'Hiring overview' : title}</h1>
            <p>{overview ? 'A clear view of jobs, applicants, and team activity.' : view === 'users' ? 'Candidate and recruiter accounts' : view === 'jobs' ? 'Job postings by company and recruiter' : 'Candidate submissions by hiring stage'}</p>
          </div>
          <button className="ad-refresh" onClick={refresh} disabled={loading}><RefreshCw size={17}/>{loading ? 'Updating…' : 'Refresh'}</button>
        </div>
        {error && <p className="error banner" role="alert">{error}</p>}
        {data && (overview ? <>
          <div className="ad-metrics">{nav.slice(1).map(([kind,label]) => <Metric key={kind} {...{kind,label,data,navigate}}/>)}</div>
          <section className="ad-jobs-section">
            <header><div><h2>Job performance</h2><p>Applications received for each published role</p></div><button onClick={() => navigate('jobs')}>View all jobs <ArrowRight size={17}/></button></header>
            {data.jobs.length > 0 && <AdminTable kind="jobs" rows={data.jobs} showApplicants={showApplicants}/>}
            {!data.jobs.length && <p>No jobs posted yet.</p>}
          </section>
          <div className="ad-columns">
            <section><header><h2>Recent users</h2><button onClick={() => navigate('users')}>View users <ArrowRight size={17}/></button></header>
              {data.users.slice(0,6).map(item => <Record key={item.id} kind="users" item={item} open={() => navigate('users',item.email)}/>)}
              {!data.users.length && <p>New accounts will appear here.</p>}
            </section>
            <section><header><h2>Hiring activity</h2><span>Latest first</span></header>
              {activity.map(({kind,item}) => <Record key={kind+item.id} kind={kind} item={item} activity open={() => showApplicants(item)}/>)}
              {!activity.length && <p>New jobs and applications will appear here.</p>}
            </section>
          </div>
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
            <span aria-live="polite">{directory ? pending ? '' : total + ' ' + (total === 1 ? view.slice(0,-1) : view) : matches.length + ' of ' + items.length + (data.counts.users > items.length ? ' most recent' : '')}</span>
          </header>
          {directoryError && <p role="alert">{directoryError}</p>}
          {pending && !directoryError && <p>Loading {view}…</p>}
          {matches.length > 0 && <AdminTable kind={view} rows={matches} showApplicants={showApplicants}/>}
          {!pending && !matches.length && <p>{query || filter ? 'No matching records.' : 'No '+view+' yet.'}</p>}
          {(query || filter) && <button className="ad-clear" onClick={() => navigate(view,'',job)}>Clear filters</button>}
          {directory && total > 20 && <header className="ad-pages">
            <button disabled={page === 1} onClick={() => resetPage(page-1)}>Previous</button>
            <span>Page {page} of {Math.ceil(total/20)}</span>
            <button disabled={page*20 >= total} onClick={() => resetPage(page+1)}>Next</button>
          </header>}
        </section>)}
        {updated && <footer>Updated at {updated}{overview && data.daily && ' · Daily counts use UTC'}</footer>}
      </div>
    </main>
  </div>;
}
