import React, { useState } from 'react';
import { LayoutDashboard, BriefcaseBusiness, SquarePen, UsersRound, FileText, FileSearch, FilePenLine, ClipboardList, Eye, EyeOff, LockKeyhole, Mail, UserRound, LogOut } from 'lucide-react';

const icons = { overview: LayoutDashboard, jobs: BriefcaseBusiness, 'new-job': SquarePen, applications: ClipboardList, users: UsersRound, profile: FileText, match: FileSearch, improve: FilePenLine };

export function Brand() {
  return <div className="brand"><svg viewBox="0 0 44 44" width="44" aria-hidden="true">
    <rect width="44" height="44" rx="13" fill="#007568"/>
    <path d="M10 32V21l10-9v11l-10 9zm13 0V21l11-10v11L23 32z" fill="white"/>
    <circle cx="30" cy="31" r="4" fill="#ffaf72"/>
  </svg><span className="brand-word"><b>Hire</b><strong>Smart</strong></span></div>;
}

export function Sidebar({ nav, view, navigate, user, logout }) {
  return <aside className="sidebar">
    <Brand />
    <div className="workspace-label">{user.role} workspace</div>
    <select className="mobile-nav" aria-label="Workspace page" value={view} onChange={event => navigate(event.target.value)}>
      {nav.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <nav aria-label="Workspace">{nav.map(([key, label]) => {
      const Icon = icons[key];
      return <button key={key} className="nav-item" aria-current={view === key ? 'page' : undefined} onClick={() => navigate(key)}><Icon size={21}/>{label}</button>;
    })}</nav>
    <button className="profile-button" onClick={logout}><span className="avatar">{user.name.slice(0,2).toUpperCase()}</span><span>{user.name}<small>Sign out</small></span><LogOut size={20}/></button>
  </aside>;
}

export function AccountField({ label, name, type = 'text', ...props }) {
  const [visible, setVisible] = useState(false);
  const Icon = name === 'password' ? LockKeyhole : name === 'email' ? Mail : UserRound;
  return <div><label htmlFor={name}>{label}</label><div className="account-field">
    <Icon size={21}/><input id={name} name={name} type={visible ? 'text' : type} required {...props}/>
    {type === 'password' && <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff/> : <Eye/>}</button>}
  </div></div>;
}
