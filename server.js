const express = require('express');
const helmet = require('helmet');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const nodemailer = require('nodemailer');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const { pool, initDb } = require('./api/db');
const { matchResume } = require('./api/match');
const { improvementSuggestions } = require('./api/improve');
const PDFDocument = require('pdfkit');
const { Document, Packer, Paragraph } = require('docx');
const { createThrottle } = require('./api/throttle');

const app = express();
const port = Number(process.env.PORT || 8000);
const storageDirectory = path.join(__dirname, 'storage');
const retentionDays = Number(process.env.CV_RETENTION_DAYS || 365);
const scrypt = promisify(crypto.scrypt);
const execFileAsync = promisify(execFile);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const demoAdmin = { name: 'HireSmart Admin', email: 'admin@hiresmart.local', password: 'HireSmartAdmin!2026' };
const demoAdminEnabled = process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_ADMIN === 'true';
const isLoopback = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const loginThrottle = createThrottle({ limit: 5, windowMs: 15 * 60 * 1000 });
const ipLoginThrottle = createThrottle({ limit: 30, windowMs: 15 * 60 * 1000 });
const resetThrottle = createThrottle({ limit: 5, windowMs: 15 * 60 * 1000 });
if (!Number.isInteger(retentionDays) || retentionDays < 1) throw new Error('CV_RETENTION_DAYS must be a positive whole number');

async function cleanupExpiredResumes() {
  const { rows } = await pool.query(`DELETE FROM resumes r WHERE r.created_at < now() - ($1::int * interval '1 day')
    AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.resume_id=r.id)
    RETURNING r.stored_name`, [retentionDays]);
  for (const row of rows) {
    await fs.unlink(path.join(storageDirectory, row.stored_name)).catch((error) => {
      if (error.code !== 'ENOENT') console.error('Could not remove expired CV file:', error);
    });
  }
  return rows.length;
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '128kb' }));
app.use('/api', (req, res, next) => {
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) && req.get('origin')) {
    const allowed = new Set([`http://localhost:${port}`, `http://127.0.0.1:${port}`, 'http://localhost:5173', 'http://127.0.0.1:5173', process.env.APP_ORIGIN].filter(Boolean));
    if (!allowed.has(req.get('origin'))) return res.status(403).json({ error: 'Origin not allowed' });
  }
  next();
});

const route = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const publicUser = ({ id, name, email, role }) => ({ id, name, email, role });
const fail = (status, message) => Object.assign(new Error(message), { status });

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64);
  return `${salt}:${hash.toString('hex')}`;
}
async function verifyPassword(password, stored) {
  const [salt, expected] = stored.split(':');
  const actual = await scrypt(password, salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}
function cookie(req) {
  return (req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith('hs_session='))?.slice(11);
}
function setSessionCookie(res, token, maxAge) {
  res.cookie('hs_session', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge });
}
async function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now() + interval \'7 days\')', [hashToken(token), userId]);
  setSessionCookie(res, token, 7 * 24 * 60 * 60 * 1000);
}
async function seedDemoAdmin() {
  if (!demoAdminEnabled) return;
  await pool.query(`INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,'admin')
    ON CONFLICT(email) DO NOTHING`, [crypto.randomUUID(), demoAdmin.name, demoAdmin.email, await hashPassword(demoAdmin.password)]);
}
async function currentUser(req) {
  const token = cookie(req);
  if (!token) return null;
  const { rows } = await pool.query(`SELECT u.id,u.name,u.email,u.role,u.account_disabled FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()`, [hashToken(token)]);
  return rows[0]?.account_disabled || (rows[0]?.role === 'admin' && (!demoAdminEnabled || !isLoopback(req))) ? null : rows[0] || null;
}
const requireRole = (role) => async (req, res, next) => {
  try {
    req.user = await currentUser(req);
    if (!req.user) throw fail(401, 'Sign in to continue');
    if (role && req.user.role !== role) throw fail(403, 'This action is not available to your account');
    next();
  } catch (error) {
    next(error);
  }
};

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'hiresmart-api', version: '0.2.0' }));
app.post('/api/auth/register', route(async (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.length > 100 ||
      typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255 ||
      typeof password !== 'string' || password.length < 10 || password.length > 128 ||
      !['candidate', 'recruiter'].includes(role)) throw fail(400, 'Provide a name, valid email, password of at least 10 characters, and account role');
  if (email.trim().toLowerCase() === demoAdmin.email) throw fail(400, 'This email is reserved');
  const user = { id: crypto.randomUUID(), name: name.trim(), email: email.trim().toLowerCase(), role };
  try {
    await pool.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)', [user.id, user.name, user.email, await hashPassword(password), role]);
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'An account with this email already exists');
    throw error;
  }
  await createSession(res, user.id);
  res.status(201).json({ user });
}));
app.post('/api/auth/login', route(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') throw fail(400, 'Enter your email and password');
  const normalizedEmail = email.trim().toLowerCase();
  const key = `${req.ip}:${normalizedEmail}`;
  if (!loginThrottle.check(key) || !ipLoginThrottle.check(req.ip)) throw fail(429, 'Too many sign-in attempts. Try again in 15 minutes.');
  const { rows } = await pool.query('SELECT * FROM users WHERE email=$1', [normalizedEmail]);
  if (rows[0]?.role === 'admin' && (!demoAdminEnabled || !isLoopback(req))) throw fail(403, 'Admin demo is available only on localhost');
  if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash))) {
    loginThrottle.record(key); ipLoginThrottle.record(req.ip);
    throw fail(401, 'Invalid email or password');
  }
  loginThrottle.clear(key);
  await createSession(res, rows[0].id);
  res.json({ user: publicUser(rows[0]) });
}));
app.post('/api/auth/logout', route(async (req, res) => {
  const token = cookie(req);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash=$1', [hashToken(token)]);
  setSessionCookie(res, '', 0);
  res.json({ ok: true });
}));
app.get('/api/auth/me', route(async (req, res) => res.json({ user: await currentUser(req) })));
app.get('/api/profile', requireRole('candidate'), route(async (req, res) => {
  const { rows } = await pool.query('SELECT name,email,phone,location,headline,portfolio_url,profile_updated_at FROM users WHERE id=$1', [req.user.id]);
  res.json({ profile: rows[0] });
}));
app.put('/api/profile', requireRole('candidate'), route(async (req, res) => {
  const fields = ['headline','phone','location','portfolioUrl'];
  if (fields.some((field) => req.body?.[field] !== undefined && typeof req.body[field] !== 'string')) throw fail(400, 'Profile fields must be text');
  const values = [req.body?.headline?.trim() || '', req.body?.phone?.trim() || '', req.body?.location?.trim() || '', req.body?.portfolioUrl?.trim() || ''];
  if (values[0].length > 160 || values[1].length > 40 || values[2].length > 120 || values[3].length > 500) throw fail(400, 'One or more profile fields are too long');
  if (values[3]) { let url; try { url = new URL(values[3]); } catch { throw fail(400, 'Enter a valid portfolio URL'); } if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw fail(400, 'Enter a valid portfolio URL'); }
  const { rows } = await pool.query(`UPDATE users SET headline=$1,phone=$2,location=$3,portfolio_url=$4,profile_updated_at=now()
    WHERE id=$5 RETURNING name,email,phone,location,headline,portfolio_url,profile_updated_at`, [...values, req.user.id]);
  res.json({ profile: rows[0] });
}));
app.get('/api/notifications', requireRole(), route(async (req, res) => {
  const { rows } = await pool.query('SELECT id,application_id,kind,title,body,read_at,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [req.user.id]);
  res.json({ notifications: rows, unread: rows.filter((item) => !item.read_at).length });
}));
app.patch('/api/notifications/:id/read', requireRole(), route(async (req, res) => {
  const { rows } = await pool.query('UPDATE notifications SET read_at=coalesce(read_at,now()) WHERE id=$1 AND user_id=$2 RETURNING id,read_at', [req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'Notification not found');
  res.json({ notification: rows[0] });
}));
app.post('/api/notifications/read-all', requireRole(), route(async (req, res) => {
  await pool.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [req.user.id]);
  res.json({ ok: true });
}));
async function notifyUser(userId, applicationId, kind, title, body) {
  await pool.query('INSERT INTO notifications(id,user_id,application_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6)', [crypto.randomUUID(), userId, applicationId || null, kind, title, body]);
}
async function sendProductEmail(to, subject, text) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) return false;
  const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined });
  await transport.sendMail({ from: process.env.SMTP_FROM, to, subject, text });
  return true;
}

async function sendUpcomingInterviewReminders() {
  const { rows } = await pool.query(`SELECT a.id,a.interview_at,a.interview_timezone,a.interview_link,a.interview_interviewer,
      a.candidate_id,c.name AS candidate_name,c.email AS candidate_email,j.title,j.company
    FROM applications a JOIN users c ON c.id=a.candidate_id JOIN jobs j ON j.id=a.job_id
    WHERE a.status='interview' AND a.interview_at > now() AND a.interview_at <= now() + interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM interview_reminders r WHERE r.application_id=a.id AND r.interview_at=a.interview_at)`);
  for (const application of rows) {
    const inserted = await pool.query(`INSERT INTO interview_reminders(application_id,interview_at)
      VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING application_id`, [application.id, application.interview_at]);
    if (!inserted.rowCount) continue;
    const when = formatEventDate(application.interview_at, application.interview_timezone);
    const body = `${application.title} at ${application.company}: ${when} (${application.interview_timezone}).`;
    await notifyUser(application.candidate_id, application.id, 'interview_reminder', 'Interview coming up', body);
    sendProductEmail(application.candidate_email, `Reminder: ${application.title} interview`, `Hello ${application.candidate_name},\n\nThis is a reminder that your interview for ${application.title} at ${application.company} is scheduled within the next 24 hours: ${when} (${application.interview_timezone}).${application.interview_link ? `\nMeeting link: ${application.interview_link}` : ''}${application.interview_interviewer ? `\nInterviewer: ${application.interview_interviewer}` : ''}\n\nHireSmart`).catch((error) => console.error('Interview reminder email failed:', error));
  }
}

app.post('/api/auth/forgot-password', route(async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email address');
  if (!resetThrottle.check(req.ip)) throw fail(429, 'Too many reset requests. Try again later.');
  resetThrottle.record(req.ip);
  const smtpReady = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
  if (process.env.NODE_ENV === 'production' && !smtpReady) throw fail(503, 'Password reset email is not configured');
  const { rows } = await pool.query("SELECT id FROM users WHERE email=$1 AND role <> 'admin'", [email]);
  if (!rows[0]) return res.json({ message: 'If that email has an account, a reset link has been sent.' });
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  await pool.query("INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES($1,$2,now() + interval '30 minutes')", [tokenHash, rows[0].id]);
  const resetUrl = new URL(process.env.APP_ORIGIN || 'http://localhost:5173');
  resetUrl.searchParams.set('reset', token);
  if (smtpReady) {
    try {
      const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined });
      await transport.sendMail({ from: process.env.SMTP_FROM, to: email, subject: 'Reset your HireSmart password', text: `Open this link to reset your password. It expires in 30 minutes.\n\n${resetUrl.toString()}` });
    } catch (error) {
      await pool.query('DELETE FROM password_resets WHERE token_hash=$1', [tokenHash]);
      console.error('Password reset email failed:', error);
      throw fail(503, 'Could not send a reset email. Try again later.');
    }
  }
  res.json({ message: 'If that email has an account, a reset link has been sent.', ...(!smtpReady && isLoopback(req) ? { resetUrl: resetUrl.toString() } : {}) });
}));
app.post('/api/auth/reset-password', route(async (req, res) => {
  const { token, password } = req.body || {};
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || typeof password !== 'string' || password.length < 10 || password.length > 128) throw fail(400, 'Provide a valid reset link and a password of at least 10 characters');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('DELETE FROM password_resets WHERE token_hash=$1 AND expires_at>now() RETURNING user_id', [hashToken(token)]);
    if (!rows[0]) throw fail(400, 'This reset link is invalid or expired');
    await client.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await hashPassword(password), rows[0].user_id]);
    await client.query('DELETE FROM sessions WHERE user_id=$1', [rows[0].user_id]);
    await client.query('DELETE FROM password_resets WHERE user_id=$1', [rows[0].user_id]);
    await client.query('COMMIT');
    setSessionCookie(res, '', 0);
    res.json({ ok: true });
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}));

const adminJobs = `SELECT j.id,j.title,j.company,j.location,j.status,j.created_at,u.name AS recruiter_name,
  (SELECT count(*)::int FROM applications a WHERE a.job_id=j.id) AS application_count
  FROM jobs j JOIN users u ON u.id=j.recruiter_id`;
const adminApplications = `SELECT a.id,a.job_id,a.status,a.created_at,j.title,j.company,
  u.name AS candidate_name,u.email AS candidate_email
  FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.candidate_id`;

app.get('/api/admin/records', requireRole('admin'), route(async (req, res) => {
  const { kind, search = '', status = '', job = '', from = '', to = '' } = req.query;
  const page = Number(req.query.page || 1);
  if (!['jobs', 'applications'].includes(kind) || !Number.isSafeInteger(page) || page < 1 || page > 100000000 ||
      [search, status, job, from, to].some(value => typeof value !== 'string' || value.length > 500) ||
      (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) {
    throw fail(400, 'Invalid directory filters');
  }
  const jobs = kind === 'jobs';
  const fields = jobs ? 'location,recruiter_name' : 'candidate_name,candidate_email';
  const { rows } = await pool.query(`SELECT records.*, count(*) OVER()::int AS total
    FROM (${jobs ? adminJobs : adminApplications}) records
    WHERE ($1 = '' OR status = $1)
      AND strpos(lower(concat_ws(' ',title,company,${fields},status)),lower($2)) > 0
      AND ($3::uuid IS NULL OR ${jobs ? 'id' : 'job_id'} = $3)
      AND ($5 = '' OR records.created_at >= $5::date)
      AND ($6 = '' OR records.created_at < ($6::date + interval '1 day'))
    ORDER BY created_at DESC,id DESC LIMIT 20 OFFSET $4`, [status, search.trim(), job || null, (page-1)*20, from, to]);
  res.json({ items: rows, total: rows[0]?.total || 0 });
}));

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
app.get('/api/admin/export', requireRole('admin'), route(async (req, res) => {
  const { kind, search = '', status = '', job = '', from = '', to = '' } = req.query;
  if (!['jobs', 'applications'].includes(kind) || [search, status, job, from, to].some(value => typeof value !== 'string' || value.length > 500) ||
      (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) throw fail(400, 'Invalid export filters');
  const jobs = kind === 'jobs';
  const fields = jobs ? 'location,recruiter_name' : 'candidate_name,candidate_email';
  const { rows } = await pool.query(`SELECT records.* FROM (${jobs ? adminJobs : adminApplications}) records
    WHERE ($1 = '' OR status = $1)
      AND strpos(lower(concat_ws(' ',title,company,${fields},status)),lower($2)) > 0
      AND ($3::uuid IS NULL OR ${jobs ? 'id' : 'job_id'} = $3)
      AND ($4 = '' OR records.created_at >= $4::date)
      AND ($5 = '' OR records.created_at < ($5::date + interval '1 day'))
    ORDER BY created_at DESC,id DESC`, [status, search.trim(), job || null, from, to]);
  const headers = jobs ? ['Job title', 'Company', 'Recruiter', 'Location', 'Posted', 'Status', 'Applications'] : ['Applicant', 'Email', 'Job title', 'Company', 'Stage', 'Applied'];
  const lines = [headers, ...rows.map(item => jobs
    ? [item.title, item.company, item.recruiter_name, item.location, item.created_at.toISOString(), item.status, item.application_count]
    : [item.candidate_name, item.candidate_email, item.title, item.company, item.status, item.created_at.toISOString()])]
    .map(row => row.map(csvCell).join(','));
  res.type('text/csv').set('Content-Disposition', `attachment; filename="hiresmart-${kind}.csv"`).send(`\uFEFF${lines.join('\n')}\n`);
}));

app.get('/api/admin/overview', requireRole('admin'), route(async (_req, res) => {
  const [users, jobs, applications, counts, daily, stages, topJobs, conversion] = await Promise.all([
    pool.query("SELECT id,name,email,role,account_disabled,created_at FROM users WHERE role <> 'admin' ORDER BY created_at DESC LIMIT 100"),
    pool.query(`${adminJobs} ORDER BY j.created_at DESC LIMIT 20`),
    pool.query(`${adminApplications} ORDER BY a.created_at DESC LIMIT 5`),
    pool.query(`SELECT (SELECT count(*) FROM users WHERE role <> 'admin')::int AS users,
      (SELECT count(*) FROM jobs)::int AS jobs, (SELECT count(*) FROM applications)::int AS applications,
      (SELECT count(DISTINCT candidate_id) FROM applications)::int AS applicants`),
    pool.query(`WITH days AS (
      SELECT (now() AT TIME ZONE 'UTC')::date - offset_days AS day
      FROM generate_series(0, 6) AS offset_days
    ), bounds AS (
      SELECT day, day::timestamp AT TIME ZONE 'UTC' AS start_at,
        (day + 1)::timestamp AT TIME ZONE 'UTC' AS end_at FROM days
    )
    SELECT to_char(day, 'Mon DD') AS label,
      (SELECT count(*)::int FROM users WHERE role <> 'admin' AND created_at >= start_at AND created_at < end_at) AS users,
      (SELECT count(*)::int FROM jobs WHERE created_at >= start_at AND created_at < end_at) AS jobs,
      (SELECT count(*)::int FROM applications WHERE created_at >= start_at AND created_at < end_at) AS applications
    FROM bounds ORDER BY day`),
    pool.query(`SELECT status, count(*)::int AS count FROM applications GROUP BY status ORDER BY status`),
    pool.query(`SELECT j.id,j.title,j.company,count(a.id)::int AS applications,
      count(a.id) FILTER (WHERE a.status='interview')::int AS interviews,
      count(a.id) FILTER (WHERE a.status='shortlisted')::int AS shortlisted
      FROM jobs j LEFT JOIN applications a ON a.job_id=j.id
      GROUP BY j.id ORDER BY applications DESC,j.created_at DESC LIMIT 6`),
    pool.query(`SELECT count(*) FILTER (WHERE status IN ('interview','shortlisted','rejected'))::int AS reviewed,
      count(*) FILTER (WHERE status='interview')::int AS interviewed,
      count(*) FILTER (WHERE status='shortlisted')::int AS hired,
      round((avg(extract(epoch FROM (interview_at-created_at))/86400) FILTER (WHERE interview_at IS NOT NULL))::numeric,1) AS avg_days_to_interview
      FROM applications`),
  ]);
  res.json({ users: users.rows, jobs: jobs.rows, applications: applications.rows, counts: counts.rows[0], daily: daily.rows, stages: stages.rows, topJobs: topJobs.rows, conversion: conversion.rows[0] });
}));
app.get('/api/admin/applications/:id', requireRole('admin'), route(async (req, res) => {
  const { rows } = await pool.query(`SELECT a.*,j.title,j.company,j.location,j.description,j.required_skills,j.preferred_skills,
      c.name AS candidate_name,c.email AS candidate_email,r.original_name AS resume_name,r.extracted_text,
      u.name AS recruiter_name
    FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users c ON c.id=a.candidate_id
    JOIN users u ON u.id=j.recruiter_id JOIN resumes r ON r.id=a.resume_id WHERE a.id=$1`, [req.params.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
  const [notes, events] = await Promise.all([
    pool.query(`SELECT n.id,n.note,n.created_at,u.name AS author_name FROM application_notes n JOIN users u ON u.id=n.author_id WHERE n.application_id=$1 ORDER BY n.created_at DESC`, [req.params.id]),
    pool.query(`SELECT e.id,e.event_type,e.detail,e.created_at,u.name AS actor_name FROM application_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.application_id=$1 ORDER BY e.created_at DESC`, [req.params.id]),
  ]);
  const application = rows[0];
  application.resume_text = application.share_resume ? application.extracted_text : null;
  delete application.extracted_text;
  res.json({ application, notes: notes.rows, events: events.rows });
}));
app.patch('/api/admin/users/:id/status', requireRole('admin'), route(async (req, res) => {
  const disabled = req.body?.disabled;
  if (typeof disabled !== 'boolean') throw fail(400, 'Choose whether to suspend this account');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query("UPDATE users SET account_disabled=$1 WHERE id=$2 AND role <> 'admin' RETURNING id,name,email,role,account_disabled", [disabled, req.params.id]);
    if (!rows[0]) throw fail(404, 'Account not found');
    await client.query('DELETE FROM sessions WHERE user_id=$1', [req.params.id]);
    await client.query(`INSERT INTO admin_audit_log(id,admin_id,action,target_user_id,detail)
      VALUES($1,$2,$3,$4,$5)`, [crypto.randomUUID(), req.user.id, disabled ? 'account_suspended' : 'account_restored', req.params.id, `Admin ${disabled ? 'suspended' : 'restored'} ${rows[0].email}`]);
    await client.query('COMMIT');
    res.json({ user: rows[0] });
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}));
app.get('/api/admin/audit-log', requireRole('admin'), route(async (_req, res) => {
  const { rows } = await pool.query(`SELECT l.id,l.action,l.detail,l.created_at,u.name AS admin_name
    FROM admin_audit_log l JOIN users u ON u.id=l.admin_id ORDER BY l.created_at DESC LIMIT 100`);
  res.json({ events: rows });
}));

function skills(value, required) {
  if (!Array.isArray(value) || value.length > 30) throw fail(400, 'Skills must be a list of at most 30 items');
  const result = [...new Set(value.map((item) => typeof item === 'string' ? item.trim() : '').filter(Boolean))];
  if ((required && !result.length) || result.some((item) => item.length > 60)) throw fail(400, 'Add at least one valid required skill');
  return result;
}
function jobInput(body) {
  const { title, company, location, description } = body || {};
  if ([title, company, location, description].some((value) => typeof value !== 'string' || !value.trim()) ||
      title.length > 160 || company.length > 160 || location.length > 160 || description.length > 10000) throw fail(400, 'Complete the job details');
  return { title: title.trim(), company: company.trim(), location: location.trim(), description: description.trim(), required: skills(body.requiredSkills, true), preferred: skills(body.preferredSkills || [], false) };
}
app.get('/api/jobs', route(async (req, res) => {
  const user = await currentUser(req);
  const own = req.query.mine === '1' && user?.role === 'recruiter';
  const { rows } = own
    ? await pool.query('SELECT * FROM jobs WHERE recruiter_id=$1 ORDER BY created_at DESC', [user.id])
    : await pool.query("SELECT * FROM jobs WHERE status='open' ORDER BY created_at DESC");
  res.json({ jobs: rows });
}));
app.get('/api/jobs/:id', route(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM jobs WHERE id=$1', [req.params.id]);
  const user = await currentUser(req);
  if (!rows[0] || (rows[0].status !== 'open' && rows[0].recruiter_id !== user?.id)) throw fail(404, 'Job not found');
  res.json({ job: rows[0] });
}));
app.post('/api/jobs', requireRole('recruiter'), route(async (req, res) => {
  const { title, company, location, description, required, preferred } = jobInput(req.body);
  const { rows } = await pool.query(`INSERT INTO jobs(id,recruiter_id,title,company,location,description,required_skills,preferred_skills)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [crypto.randomUUID(), req.user.id, title.trim(), company.trim(), location.trim(), description.trim(), required, preferred]);
  res.status(201).json({ job: rows[0] });
}));
app.put('/api/jobs/:id', requireRole('recruiter'), route(async (req, res) => {
  const input = jobInput(req.body);
  const { rows: existing } = await pool.query('SELECT * FROM jobs WHERE id=$1 AND recruiter_id=$2', [req.params.id, req.user.id]);
  if (!existing[0]) throw fail(404, 'Job not found');
  const skillsChanged = JSON.stringify(existing[0].required_skills) !== JSON.stringify(input.required) || JSON.stringify(existing[0].preferred_skills) !== JSON.stringify(input.preferred);
  if (skillsChanged) {
    const { rows } = await pool.query('SELECT 1 FROM applications WHERE job_id=$1 LIMIT 1', [req.params.id]);
    if (rows.length) throw fail(409, 'Skill requirements cannot change after candidates have applied');
  }
  const { rows } = await pool.query(`UPDATE jobs SET title=$1,company=$2,location=$3,description=$4,required_skills=$5,preferred_skills=$6
    WHERE id=$7 AND recruiter_id=$8 RETURNING *`, [input.title, input.company, input.location, input.description, input.required, input.preferred, req.params.id, req.user.id]);
  res.json({ job: rows[0] });
}));
app.patch('/api/jobs/:id', requireRole('recruiter'), route(async (req, res) => {
  if (!['open', 'closed'].includes(req.body?.status)) throw fail(400, 'Invalid job status');
  const { rows } = await pool.query('UPDATE jobs SET status=$1 WHERE id=$2 AND recruiter_id=$3 RETURNING *', [req.body.status, req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'Job not found');
  res.json({ job: rows[0] });
}));

app.post('/api/resumes', requireRole('candidate'), upload.single('resume'), route(async (req, res) => {
  const file = req.file;
  if (!file) throw fail(400, 'Choose a PDF or DOCX CV');
  const extension = path.extname(file.originalname).toLowerCase();
  const isPdf = extension === '.pdf' && file.buffer.subarray(0, 5).toString() === '%PDF-';
  const isDocx = extension === '.docx' && file.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (!isPdf && !isDocx) throw fail(400, 'Upload a valid PDF or DOCX file');
  const id = crypto.randomUUID();
  const storedName = `${id}${extension}`;
  await fs.mkdir(storageDirectory, { recursive: true });
  await fs.writeFile(path.join(storageDirectory, storedName), file.buffer, { flag: 'wx' });
  try {
    if (process.env.CLAMSCAN_PATH) {
      try {
        await execFileAsync(process.env.CLAMSCAN_PATH, ['--no-summary', path.join(storageDirectory, storedName)], { timeout: 30000 });
      } catch (error) {
        if (error.code === 1) throw fail(400, 'CV failed the malware scan');
        throw fail(503, 'CV scanning is unavailable. Please try again later.');
      }
    }
    let extracted;
    try {
      extracted = isPdf ? (await pdfParse(file.buffer)).text : (await mammoth.extractRawText({ buffer: file.buffer })).value;
    } catch {
      throw fail(400, 'Could not read the CV');
    }
    if (!extracted || extracted.trim().length < 50) throw fail(400, 'The CV has too little readable text. Scanned files are not supported yet.');
    const { rows } = await pool.query(`INSERT INTO resumes(id,candidate_id,original_name,stored_name,mime_type,extracted_text)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING id,original_name,created_at,extracted_text`, [id, req.user.id, path.basename(file.originalname).slice(0, 255), storedName, isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extracted.slice(0, 100000)]);
    res.status(201).json({ resume: rows[0] });
  } catch (error) {
    await fs.unlink(path.join(storageDirectory, storedName));
    throw error;
  }
}));
app.get('/api/resumes', requireRole('candidate'), route(async (req, res) => {
  const { rows } = await pool.query(`SELECT r.id,r.original_name,r.created_at,
    EXISTS(SELECT 1 FROM applications a WHERE a.resume_id=r.id) AS used_in_application
    FROM resumes r WHERE r.candidate_id=$1 ORDER BY r.created_at DESC`, [req.user.id]);
  res.json({ resumes: rows });
}));
app.delete('/api/resumes/:id', requireRole('candidate'), route(async (req, res) => {
  const resume = await ownedResume(req, req.params.id);
  const { rows } = await pool.query('SELECT 1 FROM applications WHERE resume_id=$1 LIMIT 1', [resume.id]);
  if (rows.length) throw fail(409, 'Withdraw applications using this CV before deleting it');
  try {
    await pool.query('DELETE FROM resumes WHERE id=$1 AND candidate_id=$2', [resume.id, req.user.id]);
  } catch (error) {
    if (error.code === '23503') throw fail(409, 'Withdraw applications using this CV before deleting it');
    throw error;
  }
  await fs.unlink(path.join(storageDirectory, resume.stored_name)).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  res.json({ ok: true });
}));
async function ownedResume(req, resumeId) {
  const { rows } = await pool.query('SELECT * FROM resumes WHERE id=$1 AND candidate_id=$2', [resumeId, req.user.id]);
  if (!rows[0]) throw fail(404, 'CV not found');
  return rows[0];
}
async function openJob(jobId) {
  if (!jobId) return null;
  const { rows } = await pool.query("SELECT * FROM jobs WHERE id=$1 AND status='open'", [jobId]);
  if (!rows[0]) throw fail(404, 'Job not found');
  return rows[0];
}
app.get('/api/resumes/:id/improvement', requireRole('candidate'), route(async (req, res) => {
  const resume = await ownedResume(req, req.params.id);
  const job = await openJob(req.query.jobId);
  const { suggestions, guidance, health, missingSkills, report } = improvementSuggestions(resume.extracted_text, job);
  const { rows: versions } = await pool.query('SELECT id,title,job_id,accepted_ids,created_at FROM resume_versions WHERE resume_id=$1 AND candidate_id=$2 ORDER BY created_at DESC', [resume.id, req.user.id]);
  res.json({ originalText: resume.extracted_text, suggestions, guidance, health, missingSkills, baselineReport: report, versions });
}));
app.get('/api/resumes/:id/improvement-report', requireRole('candidate'), route(async (req, res) => {
  const resume = await ownedResume(req, req.params.id);
  const job = await openJob(req.query.jobId);
  const review = improvementSuggestions(resume.extracted_text, job);
  const filename = `${path.basename(resume.original_name, path.extname(resume.original_name)).replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-') || 'CV'}-review.pdf`;
  const buffer = await new Promise((resolve, reject) => {
    const document = new PDFDocument({ margin: 54, info: { Title: 'HireSmart CV review', Author: 'HireSmart' } });
    const chunks = [];
    document.on('data', (chunk) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
    document.font('Helvetica-Bold').fontSize(20).fillColor('#17394f').text('HireSmart CV review');
    document.moveDown(.35).font('Helvetica').fontSize(11).fillColor('#586e80').text(resume.original_name);
    document.moveDown(1).font('Helvetica-Bold').fontSize(13).fillColor('#17394f').text(job ? `Match with ${job.title}` : 'Structure and readability');
    if (review.report) document.font('Helvetica').fontSize(12).fillColor('#087466').text(`Documented skill match: ${review.report.score}%`);
    document.moveDown(.7).font('Helvetica-Bold').fontSize(13).fillColor('#17394f').text('CV health');
    document.font('Helvetica').fontSize(10.5).fillColor('#3c586d').text(`Words extracted: ${review.health.words}`);
    document.text(`Contact information: ${review.health.hasEmail ? 'Found' : 'Needs review'}`);
    document.text(`Section headings: ${review.health.headings}`);
    document.text(`Bullet points: ${review.health.bullets}`);
    document.text(`Measurable evidence: ${review.health.measurable ? 'Found' : 'Needs review'}`);
    if (review.guidance.length) {
      document.moveDown(.7).font('Helvetica-Bold').fontSize(13).fillColor('#17394f').text('What to improve next');
      review.guidance.forEach((item) => document.moveDown(.35).font('Helvetica-Bold').fontSize(10.5).fillColor(item.priority === 'high' ? '#976b0e' : '#087466').text(`${item.priority.toUpperCase()} · ${item.title}`).font('Helvetica').fillColor('#3c586d').text(item.detail));
    }
    if (review.missingSkills.length) document.moveDown(.7).font('Helvetica-Bold').fontSize(13).fillColor('#17394f').text('Job phrases to review').font('Helvetica').fontSize(10.5).fillColor('#3c586d').text(review.missingSkills.join(', '));
    document.moveDown(1).font('Helvetica-Oblique').fontSize(9).fillColor('#71818d').text('HireSmart checks written evidence only. Add skills, numbers, and achievements only when they are true.');
    document.end();
  });
  res.type('application/pdf').attachment(filename).send(buffer);
}));
app.post('/api/resumes/:id/versions', requireRole('candidate'), route(async (req, res) => {
  const resume = await ownedResume(req, req.params.id);
  const job = await openJob(req.body?.jobId);
  const editedText = req.body?.editedText;
  const acceptedIds = req.body?.acceptedIds;
  if (req.body?.confirmed !== true) throw fail(400, 'Confirm that every claim in this CV is accurate');
  if (typeof editedText !== 'string' || editedText.trim().length < 50 || editedText.length > 100000) throw fail(400, 'Draft must contain 50 to 100,000 characters');
  if (!Array.isArray(acceptedIds) || acceptedIds.length > 12 || acceptedIds.some((id) => typeof id !== 'string')) throw fail(400, 'Invalid suggestions');
  const known = new Set(improvementSuggestions(resume.extracted_text, job).suggestions.map((item) => item.id));
  if (acceptedIds.some((id) => !known.has(id))) throw fail(400, 'Invalid suggestions');
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
  const { rows } = await pool.query(`INSERT INTO resume_versions(id,resume_id,candidate_id,job_id,title,edited_text,accepted_ids)
    VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,resume_id,job_id,title,edited_text,accepted_ids,created_at`,
  [crypto.randomUUID(), resume.id, req.user.id, job?.id || null, title || `CV draft ${new Date().toLocaleDateString('en-CA')}`, editedText.trim(), acceptedIds]);
  res.status(201).json({ version: rows[0], report: job ? matchResume(job, editedText) : null });
}));
app.get('/api/resume-versions/:id', requireRole('candidate'), route(async (req, res) => {
  const { rows } = await pool.query('SELECT id,resume_id,job_id,title,edited_text,accepted_ids,created_at FROM resume_versions WHERE id=$1 AND candidate_id=$2', [req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'CV draft not found');
  res.json({ version: rows[0] });
}));
app.get('/api/resume-versions/:id/export', requireRole('candidate'), route(async (req, res) => {
  const { rows } = await pool.query('SELECT title,edited_text FROM resume_versions WHERE id=$1 AND candidate_id=$2', [req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'CV draft not found');
  const format = req.query.format;
  if (!['pdf', 'docx', 'txt'].includes(format)) throw fail(400, 'Choose PDF, DOCX, or text');
  const name = rows[0].title.replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'CV-draft';
  let buffer;
  if (format === 'pdf') {
    buffer = await new Promise((resolve, reject) => {
      const document = new PDFDocument({ margin: 54 });
      const chunks = [];
      document.on('data', (chunk) => chunks.push(chunk));
      document.on('end', () => resolve(Buffer.concat(chunks)));
      document.on('error', reject);
      document.font('Helvetica').fontSize(11).lineGap(5).text(rows[0].edited_text);
      document.end();
    });
  } else if (format === 'docx') {
    const document = new Document({ sections: [{ children: rows[0].edited_text.split(/\r?\n/).map((line) => new Paragraph({ text: line || ' ', spacing: { after: 100 } })) }] });
    buffer = await Packer.toBuffer(document);
  } else buffer = Buffer.from(rows[0].edited_text, 'utf8');
  res.type(format === 'pdf' ? 'application/pdf' : format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'text/plain; charset=utf-8');
  res.attachment(`${name}.${format}`).send(buffer);
}));
app.post('/api/matches', requireRole('candidate'), route(async (req, res) => {
  const resume = await ownedResume(req, req.body?.resumeId);
  const { rows } = await pool.query("SELECT * FROM jobs WHERE id=$1 AND status='open'", [req.body?.jobId]);
  if (!rows[0]) throw fail(404, 'Job not found');
  let text = resume.extracted_text;
  if (req.body?.versionId) {
    const { rows: versions } = await pool.query('SELECT edited_text FROM resume_versions WHERE id=$1 AND resume_id=$2 AND candidate_id=$3', [req.body.versionId, resume.id, req.user.id]);
    if (!versions[0]) throw fail(404, 'CV draft not found');
    text = versions[0].edited_text;
  }
  res.json({ report: matchResume(rows[0], text) });
}));
app.post('/api/applications', requireRole('candidate'), route(async (req, res) => {
  const resume = await ownedResume(req, req.body?.resumeId);
  const { rows: jobs } = await pool.query("SELECT * FROM jobs WHERE id=$1 AND status='open'", [req.body?.jobId]);
  if (!jobs[0]) throw fail(404, 'Job not found');
  const report = matchResume(jobs[0], resume.extracted_text);
  try {
    const { rows } = await pool.query(`INSERT INTO applications(id,job_id,candidate_id,resume_id,match_report,share_resume)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING *`, [crypto.randomUUID(), jobs[0].id, req.user.id, resume.id, report, req.body?.shareResume === true]);
    await logApplicationEvent(rows[0].id, req.user.id, 'application_submitted', 'Application submitted');
    await notifyUser(jobs[0].recruiter_id, rows[0].id, 'new_application', 'New application received', `${req.user.name} applied for ${jobs[0].title} at ${jobs[0].company}.`);
    sendProductEmail((await pool.query('SELECT email FROM users WHERE id=$1', [jobs[0].recruiter_id])).rows[0]?.email, `New application: ${jobs[0].title}`, `${req.user.name} applied for ${jobs[0].title} at ${jobs[0].company}. Sign in to HireSmart to review the application.`).catch((error) => console.error('Recruiter application email failed:', error));
    res.status(201).json({ application: rows[0] });
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'You have already applied to this job');
    throw error;
  }
}));
app.patch('/api/applications/:id/share', requireRole('candidate'), route(async (req, res) => {
  if (typeof req.body?.shareResume !== 'boolean') throw fail(400, 'Choose whether to share your CV');
  const { rows } = await pool.query('UPDATE applications SET share_resume=$1 WHERE id=$2 AND candidate_id=$3 RETURNING id,share_resume', [req.body.shareResume, req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
  res.json({ application: rows[0] });
}));
app.patch('/api/applications/:id/withdraw', requireRole('candidate'), route(async (req, res) => {
  const { rows } = await pool.query(`UPDATE applications SET status='withdrawn',interview_at=NULL,interview_timezone=NULL,interview_link=NULL,interview_interviewer=NULL
    WHERE id=$1 AND candidate_id=$2 AND status NOT IN ('shortlisted','rejected') RETURNING id,job_id`, [req.params.id, req.user.id]);
  if (!rows[0]) throw fail(409, 'This application cannot be withdrawn. It may already be closed or no longer available.');
  await logApplicationEvent(rows[0].id, req.user.id, 'application_withdrawn', 'Candidate withdrew application');
  const job = await pool.query('SELECT recruiter_id,title FROM jobs WHERE id=$1', [rows[0].job_id]);
  await notifyUser(job.rows[0].recruiter_id, rows[0].id, 'application_withdrawn', 'Application withdrawn', `The candidate withdrew their application for ${job.rows[0].title}.`);
  res.json({ ok: true });
}));
async function sharedApplication(req) {
  const { rows } = await pool.query(`SELECT r.stored_name,r.original_name,r.mime_type,r.extracted_text,a.share_resume
    FROM applications a JOIN jobs j ON j.id=a.job_id JOIN resumes r ON r.id=a.resume_id
    WHERE a.id=$1 AND j.recruiter_id=$2`, [req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
  if (!rows[0].share_resume) throw fail(403, 'The candidate has not shared this CV');
  return rows[0];
}
app.get('/api/applications/:id/resume-text', requireRole('recruiter'), route(async (req, res) => {
  const resume = await sharedApplication(req);
  res.json({ resume: { original_name: resume.original_name, extracted_text: resume.extracted_text } });
}));
app.get('/api/applications/:id/resume-file', requireRole('recruiter'), route(async (req, res) => {
  const resume = await sharedApplication(req);
  const file = await fs.readFile(path.join(storageDirectory, resume.stored_name));
  res.attachment(resume.original_name).type(resume.mime_type).send(file);
}));
app.get('/api/applications', requireRole(), route(async (req, res) => {
  const { rows } = req.user.role === 'candidate'
    ? await pool.query(`SELECT a.*,j.title,j.company,u.name AS candidate_name,r.original_name AS resume_name
        FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.candidate_id JOIN resumes r ON r.id=a.resume_id
        WHERE a.candidate_id=$1 ORDER BY a.created_at DESC`, [req.user.id])
    : await pool.query(`SELECT a.*,j.title,j.company,u.name AS candidate_name,u.headline AS candidate_headline,
        u.location AS candidate_location,u.portfolio_url AS candidate_portfolio_url,r.original_name AS resume_name
        FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.candidate_id JOIN resumes r ON r.id=a.resume_id
        WHERE j.recruiter_id=$1 ORDER BY a.created_at DESC`, [req.user.id]);
  res.json({ applications: rows });
}));
app.delete('/api/applications/:id', requireRole('candidate'), route(async (req, res) => {
  const { rows } = await pool.query('DELETE FROM applications WHERE id=$1 AND candidate_id=$2 RETURNING id', [req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
  res.json({ ok: true });
}));
async function recruiterApplication(req, applicationId) {
  const { rows } = await pool.query(`SELECT a.*,j.title,j.company,j.recruiter_id,c.name AS candidate_name,c.email AS candidate_email
    FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users c ON c.id=a.candidate_id
    WHERE a.id=$1 AND j.recruiter_id=$2`, [applicationId, req.user.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
  return rows[0];
}
async function logApplicationEvent(applicationId, actorId, eventType, detail) {
  await pool.query('INSERT INTO application_events(id,application_id,actor_id,event_type,detail) VALUES($1,$2,$3,$4,$5)', [crypto.randomUUID(), applicationId, actorId || null, eventType, detail]);
}
function formatEventDate(value, timezone) {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone || 'UTC' }).format(new Date(value));
}
async function sendInterviewNotification(application) {
  const smtpReady = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
  if (!smtpReady) return false;
  const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined });
  const when = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeStyle: 'short', timeZone: application.interview_timezone }).format(new Date(application.interview_at));
  const lines = [`Hello ${application.candidate_name},`, '', `Your interview for ${application.title} at ${application.company} has been scheduled for ${when} (${application.interview_timezone}).`];
  if (application.interview_interviewer) lines.push(`Interviewer: ${application.interview_interviewer}`);
  if (application.interview_link) lines.push(`Meeting link: ${application.interview_link}`);
  lines.push('', 'Please reply to the recruiter if you need help with the schedule.', '', 'HireSmart');
  const escapeIcs = (value) => String(value || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const stamp = (value) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const start = new Date(application.interview_at);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const calendar = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//HireSmart//Interview//EN','CALSCALE:GREGORIAN','METHOD:REQUEST','BEGIN:VEVENT',
    `UID:${application.id}@hiresmart`,`DTSTAMP:${stamp(new Date())}`,`DTSTART:${stamp(start)}`,`DTEND:${stamp(end)}`,
    `SUMMARY:${escapeIcs(`Interview: ${application.title}`)}`,`DESCRIPTION:${escapeIcs(`${application.company}${application.interview_interviewer ? ` · Interviewer: ${application.interview_interviewer}` : ''}${application.interview_link ? ` · Meeting: ${application.interview_link}` : ''}`)}`,
    ...(application.interview_link ? [`URL:${application.interview_link}`] : []),'END:VEVENT','END:VCALENDAR'].join('\r\n');
  await transport.sendMail({ from: process.env.SMTP_FROM, to: application.candidate_email, subject: `Interview scheduled for ${application.title}`, text: lines.join('\n'), attachments: [{ filename: 'hiresmart-interview.ics', content: calendar, contentType: 'text/calendar; method=REQUEST; charset=utf-8' }] });
  return true;
}
app.get('/api/applications/:id/activity', requireRole('recruiter'), route(async (req, res) => {
  await recruiterApplication(req, req.params.id);
  const [notes, events] = await Promise.all([
    pool.query(`SELECT n.id,n.note,n.created_at,u.name AS author_name FROM application_notes n JOIN users u ON u.id=n.author_id WHERE n.application_id=$1 ORDER BY n.created_at DESC`, [req.params.id]),
    pool.query(`SELECT e.id,e.event_type,e.detail,e.created_at,u.name AS actor_name FROM application_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.application_id=$1 ORDER BY e.created_at DESC`, [req.params.id]),
  ]);
  res.json({ notes: notes.rows, events: events.rows });
}));
app.post('/api/applications/:id/notes', requireRole('recruiter'), route(async (req, res) => {
  await recruiterApplication(req, req.params.id);
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (!note || note.length > 2000) throw fail(400, 'Write a note between 1 and 2,000 characters');
  const { rows } = await pool.query(`INSERT INTO application_notes(id,application_id,author_id,note) VALUES($1,$2,$3,$4)
    RETURNING id,note,created_at`, [crypto.randomUUID(), req.params.id, req.user.id, note]);
  await logApplicationEvent(req.params.id, req.user.id, 'note_added', 'Recruiter added a note');
  res.status(201).json({ note: { ...rows[0], author_name: req.user.name } });
}));
app.put('/api/applications/:id/interview', requireRole('recruiter'), route(async (req, res) => {
  const previousApplication = await recruiterApplication(req, req.params.id);
  const { scheduledAt, timezone, meetingLink, interviewer } = req.body || {};
  if (typeof scheduledAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(scheduledAt)) throw fail(400, 'Choose a valid interview date and time');
  const parsedLocal = new Date(`${scheduledAt}:00.000Z`);
  if (!Number.isFinite(parsedLocal.getTime()) || parsedLocal.toISOString().slice(0, 16) !== scheduledAt) throw fail(400, 'Choose a valid interview date and time');
  if (typeof timezone !== 'string' || timezone.length > 80) throw fail(400, 'Choose a valid timezone');
  try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(); }
  catch { throw fail(400, 'Choose a valid timezone'); }
  const cleanLink = typeof meetingLink === 'string' ? meetingLink.trim() : '';
  if (cleanLink.length > 500) throw fail(400, 'Meeting link must be 500 characters or fewer');
  if (cleanLink) {
    let parsedLink;
    try { parsedLink = new URL(cleanLink); } catch { throw fail(400, 'Enter a valid HTTPS meeting link'); }
    if (parsedLink.protocol !== 'https:' || parsedLink.username || parsedLink.password) throw fail(400, 'Meeting links must use HTTPS');
  }
  const cleanInterviewer = typeof interviewer === 'string' ? interviewer.trim() : '';
  if (cleanInterviewer.length > 120) throw fail(400, 'Interviewer name must be 120 characters or fewer');
  const { rows: converted } = await pool.query(`SELECT ($1::timestamp AT TIME ZONE $2) AS interview_at,
    to_char(($1::timestamp AT TIME ZONE $2) AT TIME ZONE $2,'YYYY-MM-DD"T"HH24:MI') AS local_time`, [scheduledAt, timezone]);
  if (converted[0].local_time !== scheduledAt) throw fail(400, 'That local time does not exist because of a daylight-saving change. Choose another time.');
  if (new Date(converted[0].interview_at).getTime() <= Date.now()) throw fail(400, 'Choose an interview time in the future');
  const { rows } = await pool.query(`UPDATE applications a SET status='interview',interview_at=$2,
      interview_timezone=$3,interview_link=$4,interview_interviewer=$5
    FROM jobs j WHERE a.id=$1 AND a.job_id=j.id AND j.recruiter_id=$6 RETURNING a.*`,
  [req.params.id, converted[0].interview_at, timezone, cleanLink || null, cleanInterviewer || null, req.user.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
  const application = await recruiterApplication(req, req.params.id);
  await logApplicationEvent(req.params.id, req.user.id, previousApplication.interview_at ? 'interview_rescheduled' : 'interview_scheduled', `${previousApplication.interview_at ? 'Interview rescheduled' : 'Interview scheduled'} for ${formatEventDate(application.interview_at, application.interview_timezone)}`);
  await notifyUser(application.candidate_id, application.id, previousApplication.interview_at ? 'interview_rescheduled' : 'interview_scheduled', previousApplication.interview_at ? 'Interview rescheduled' : 'Interview scheduled', `${application.title} at ${application.company}: ${formatEventDate(application.interview_at, application.interview_timezone)} (${application.interview_timezone}).`);
  let emailSent = false;
  try { emailSent = await sendInterviewNotification(application); } catch (error) { console.error('Interview notification failed:', error); }
  res.json({ application, emailSent });
}));
app.patch('/api/applications/:id', requireRole('recruiter'), route(async (req, res) => {
  if (!['reviewing', 'shortlisted', 'rejected'].includes(req.body?.status)) throw fail(400, 'Use the interview scheduler to set this stage');
  const previousApplication = await recruiterApplication(req, req.params.id);
  const { rows } = await pool.query(`UPDATE applications a SET status=$1,interview_at=NULL,interview_timezone=NULL,
      interview_link=NULL,interview_interviewer=NULL FROM jobs j
    WHERE a.id=$2 AND a.job_id=j.id AND j.recruiter_id=$3 RETURNING a.*`, [req.body.status, req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
  await logApplicationEvent(req.params.id, req.user.id, 'stage_changed', `Stage changed from ${previousApplication.status} to ${req.body.status}`);
  await notifyUser(previousApplication.candidate_id, req.params.id, 'stage_changed', 'Application update', `Your application for ${previousApplication.title} moved to ${req.body.status}.`);
  const { rows: candidateRows } = await pool.query('SELECT email FROM users WHERE id=$1', [previousApplication.candidate_id]);
  sendProductEmail(candidateRows[0]?.email, `Application update: ${previousApplication.title}`, `Your application for ${previousApplication.title} at ${previousApplication.company} moved to ${req.body.status}.`).catch((error) => console.error('Candidate stage email failed:', error));
  res.json({ application: rows[0] });
}));

const buildDirectory = path.join(__dirname, 'dist');
app.use(express.static(buildDirectory));
app.get('/{*path}', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(buildDirectory, 'index.html'), (error) => { if (error) next(error); });
});
app.use((error, req, res, _next) => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'CV must be 5 MB or smaller' : error.message });
  const status = error.status || (error.code === '22P02' ? 400 : 500);
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Server error' : error.message });
});

if (require.main === module) initDb().then(async () => {
  await seedDemoAdmin();
  await cleanupExpiredResumes();
  await sendUpcomingInterviewReminders().catch((error) => console.error('Interview reminder check failed:', error));
  app.listen(port, () => console.log(`HireSmart is running at http://localhost:${port}`));
  setInterval(() => cleanupExpiredResumes().catch(console.error), 24 * 60 * 60 * 1000).unref();
  setInterval(() => sendUpcomingInterviewReminders().catch((error) => console.error('Interview reminder check failed:', error)), 15 * 60 * 1000).unref();
}).catch((error) => {
  console.error('Database setup failed. Check DATABASE_URL and PostgreSQL.', error.message);
  process.exitCode = 1;
});
module.exports = { app, cleanupExpiredResumes };
