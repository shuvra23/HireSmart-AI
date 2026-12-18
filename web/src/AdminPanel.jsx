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
  return <button className="ad-metric" data-kind={kind} onClick={() => navigate(kind)}>
    <span className="ad-line"><span className="ad-icon"><Icon size={22}/></span>{label}<ArrowUpRight size={20}/></span>
    <span className="ad-line"><strong>{data.counts[kind].toLocaleString()}</strong>
      {days.length > 0 && <span className="ad-bars" aria-hidden="true">{days.map(day =>
        <i key={day.label} title={day.label + ' UTC · ' + day[kind]} style={{height: Math.max(5, day[kind] / peak * 100) + '%', opacity: day[kind] ? 1 : .2}}/>
      )}</span>}
    </span>
    {days.length > 0 && <span className="ad-caption"><b>{days.reduce((sum, day) => sum + day[kind], 0)} new</b> in the last 7 days</span>}
  </button>;
}

function Record({ kind, item, open, activity }) {
  const Icon = icons[kind];
  const state = item.role || item.status;
  const Tag = open ? 'button' : 'article';
  const detail = kind === 'users' ? item.email : kind === 'jobs'
    ? [item.company, item.location, item.recruiter_name].filter(Boolean).join(' · ')
    : item.candidate_name + ' · ' + item.company;
  return <Tag className="ad-record" data-kind={kind} onClick={open}>
    <span className="ad-icon" aria-hidden="true">{item.name ? item.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase() : <Icon size={20}/>}</span>
    <span className="ad-copy">
      {activity && <span>{kind === 'jobs' ? 'Job posted' : 'Application received'}</span>}
      <strong>{item.name || item.title}</strong>
      <span>{detail}</span>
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
  function navigate(next, search = '') {
    setView(next);
    setQuery(search);
    setFilter('');
    window.scrollTo(0, 0);
  }
  const overview = view === 'overview';
  const title = nav.find(([key]) => key === view)[1];
  const items = data?.[view] || [];
  const states = [...new Set(items.map(item => item.role || item.status))].sort();
  const matches = items.filter(item => (!filter || (item.role || item.status) === filter) &&
    [item.name,item.email,item.role,item.title,item.company,item.location,item.recruiter_name,item.candidate_name,item.status]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const activity = data && overview ? ['jobs','applications'].flatMap(kind => data[kind].map(item => ({kind,item})))
    .sort((a,b) => Date.parse(b.item.created_at) - Date.parse(a.item.created_at)).slice(0,5) : [];
  return <div className="ad-shell">
    <Sidebar nav={nav} view={view} navigate={navigate} user={user} logout={onLogout}/>
    <main className="main-area">
      <header className="ad-top"><ShieldCheck size={21}/> Admin <ChevronRight size={16}/><strong>{title}</strong><TextSizeControl/></header>
      <div className="ad-body">
        <div className="ad-heading">
          <div><h1>{overview ? 'Platform overview' : title}</h1>
            <p>{overview ? 'Hiring activity across HireSmart' : view === 'users' ? 'Candidate and recruiter accounts' : view === 'jobs' ? 'Job postings by company and recruiter' : 'Candidate submissions by hiring stage'}</p>
          </div>
          <button className="ad-refresh" onClick={refresh} disabled={loading}><RefreshCw size={17}/>{loading ? 'Updating…' : 'Refresh'}</button>
        </div>
        {error && <p className="error banner" role="alert">{error}</p>}
        {data && (overview ? <>
          <div className="ad-metrics">{nav.slice(1).map(([kind,label]) => <Metric key={kind} {...{kind,label,data,navigate}}/>)}</div>
          <div className="ad-columns">
            <section><header><h2>Recent users</h2><button onClick={() => navigate('users')}>View users <ArrowRight size={17}/></button></header>
              {data.users.slice(0,6).map(item => <Record key={item.id} kind="users" item={item} open={() => navigate('users',item.email)}/>)}
              {!data.users.length && <p>New accounts will appear here.</p>}
            </section>
            <section><header><h2>Hiring activity</h2><span>Latest first</span></header>
              {activity.map(({kind,item}) => <Record key={kind+item.id} kind={kind} item={item} activity open={() => navigate(kind,item.title)}/>)}
              {!activity.length && <p>New jobs and applications will appear here.</p>}
            </section>
          </div>
        </> : <section>
          <header className="ad-tools">
            <label><Search size={19}/><input type="search" aria-label={'Search '+view} placeholder={'Search '+view} value={query} onChange={e => setQuery(e.target.value)}/></label>
            <select aria-label={view === 'users' ? 'Filter by role' : 'Filter by status'} value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="">{view === 'users' ? 'All roles' : 'All statuses'}</option>
              {states.map(state => <option key={state} value={state}>{state[0].toUpperCase()+state.slice(1)}</option>)}
            </select>
            <span aria-live="polite">{matches.length} of {items.length}{data.counts[view] > items.length && ' most recent'}</span>
          </header>
          {matches.map(item => <Record key={item.id} kind={view} item={item}/>)}
          {!matches.length && <p>{items.length ? 'No matching records.' : 'No '+view+' yet.'}</p>}
          {(query || filter) && <button className="ad-clear" onClick={() => navigate(view)}>Clear filters</button>}
        </section>)}
        {updated && <footer>Updated at {updated}{overview && data.daily && ' · Daily counts use UTC'}</footer>}
      </div>
    </main>
  </div>;
}
