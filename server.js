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
app.use(express.json({ limit: '32kb' }));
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
  const { rows } = await pool.query(`SELECT u.id,u.name,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()`, [hashToken(token)]);
  return rows[0]?.role === 'admin' && (!demoAdminEnabled || !isLoopback(req)) ? null : rows[0] || null;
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

app.get('/api/admin/overview', requireRole('admin'), route(async (_req, res) => {
  const [users, jobs, applications, counts] = await Promise.all([
    pool.query("SELECT id,name,email,role,created_at FROM users WHERE role <> 'admin' ORDER BY created_at DESC LIMIT 100"),
    pool.query(`SELECT j.id,j.title,j.company,j.location,j.status,j.created_at,u.name AS recruiter_name
      FROM jobs j JOIN users u ON u.id=j.recruiter_id ORDER BY j.created_at DESC LIMIT 100`),
    pool.query(`SELECT a.id,a.status,a.created_at,j.title,j.company,u.name AS candidate_name
      FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.candidate_id
      ORDER BY a.created_at DESC LIMIT 100`),
    pool.query(`SELECT (SELECT count(*) FROM users WHERE role <> 'admin')::int AS users,
      (SELECT count(*) FROM jobs)::int AS jobs, (SELECT count(*) FROM applications)::int AS applications`),
  ]);
  res.json({ users: users.rows, jobs: jobs.rows, applications: applications.rows, counts: counts.rows[0] });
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
app.post('/api/matches', requireRole('candidate'), route(async (req, res) => {
  const resume = await ownedResume(req, req.body?.resumeId);
  const { rows } = await pool.query("SELECT * FROM jobs WHERE id=$1 AND status='open'", [req.body?.jobId]);
  if (!rows[0]) throw fail(404, 'Job not found');
  res.json({ report: matchResume(rows[0], resume.extracted_text) });
}));
app.post('/api/applications', requireRole('candidate'), route(async (req, res) => {
  const resume = await ownedResume(req, req.body?.resumeId);
  const { rows: jobs } = await pool.query("SELECT * FROM jobs WHERE id=$1 AND status='open'", [req.body?.jobId]);
  if (!jobs[0]) throw fail(404, 'Job not found');
  const report = matchResume(jobs[0], resume.extracted_text);
  try {
    const { rows } = await pool.query(`INSERT INTO applications(id,job_id,candidate_id,resume_id,match_report,share_resume)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING *`, [crypto.randomUUID(), jobs[0].id, req.user.id, resume.id, report, req.body?.shareResume === true]);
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
    : await pool.query(`SELECT a.*,j.title,j.company,u.name AS candidate_name,r.original_name AS resume_name
        FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.candidate_id JOIN resumes r ON r.id=a.resume_id
        WHERE j.recruiter_id=$1 ORDER BY a.created_at DESC`, [req.user.id]);
  res.json({ applications: rows });
}));
app.delete('/api/applications/:id', requireRole('candidate'), route(async (req, res) => {
  const { rows } = await pool.query('DELETE FROM applications WHERE id=$1 AND candidate_id=$2 RETURNING id', [req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
  res.json({ ok: true });
}));
app.patch('/api/applications/:id', requireRole('recruiter'), route(async (req, res) => {
  if (!['reviewing', 'interview', 'shortlisted', 'rejected'].includes(req.body?.status)) throw fail(400, 'Invalid application status');
  const { rows } = await pool.query(`UPDATE applications a SET status=$1 FROM jobs j
    WHERE a.id=$2 AND a.job_id=j.id AND j.recruiter_id=$3 RETURNING a.*`, [req.body.status, req.params.id, req.user.id]);
  if (!rows[0]) throw fail(404, 'Application not found');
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
  app.listen(port, () => console.log(`HireSmart is running at http://localhost:${port}`));
  setInterval(() => cleanupExpiredResumes().catch(console.error), 24 * 60 * 60 * 1000).unref();
}).catch((error) => {
  console.error('Database setup failed. Check DATABASE_URL and PostgreSQL.', error.message);
  process.exitCode = 1;
});
module.exports = { app, cleanupExpiredResumes };
