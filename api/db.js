require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://localhost:5432/hiresmart' });

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('candidate','recruiter','admin')),
      account_disabled BOOLEAN NOT NULL DEFAULT false, phone TEXT, location TEXT, headline TEXT,
      portfolio_url TEXT, profile_updated_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id UUID PRIMARY KEY, recruiter_id UUID NOT NULL REFERENCES users(id),
      title TEXT NOT NULL, company TEXT NOT NULL, location TEXT NOT NULL,
      description TEXT NOT NULL, required_skills TEXT[] NOT NULL,
      preferred_skills TEXT[] NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS resumes (
      id UUID PRIMARY KEY, candidate_id UUID NOT NULL REFERENCES users(id),
      original_name TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL, extracted_text TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS applications (
      id UUID PRIMARY KEY, job_id UUID NOT NULL REFERENCES jobs(id),
      candidate_id UUID NOT NULL REFERENCES users(id),
      resume_id UUID NOT NULL REFERENCES resumes(id),
      status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied','reviewing','interview','shortlisted','rejected','withdrawn')),
      match_report JSONB NOT NULL,
      share_resume BOOLEAN NOT NULL DEFAULT false,
      interview_at TIMESTAMPTZ,
      interview_timezone TEXT,
      interview_link TEXT,
      interview_interviewer TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (job_id, candidate_id)
    );
    CREATE TABLE IF NOT EXISTS resume_versions (
      id UUID PRIMARY KEY, resume_id UUID NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
      candidate_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
      title TEXT NOT NULL, edited_text TEXT NOT NULL,
      accepted_ids TEXT[] NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS resume_versions_resume_idx ON resume_versions(resume_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS jobs_status_created_idx ON jobs(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS applications_candidate_idx ON applications(candidate_id);
    CREATE INDEX IF NOT EXISTS applications_job_idx ON applications(job_id);
    CREATE TABLE IF NOT EXISTS application_notes (
      id UUID PRIMARY KEY, application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      author_id UUID NOT NULL REFERENCES users(id), note TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS application_events (
      id UUID PRIMARY KEY, application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      actor_id UUID REFERENCES users(id) ON DELETE SET NULL, event_type TEXT NOT NULL,
      detail TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      application_id UUID REFERENCES applications(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
      read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS interview_reminders (
      application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      interview_at TIMESTAMPTZ NOT NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(application_id, interview_at)
    );
    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id UUID PRIMARY KEY, admin_id UUID NOT NULL REFERENCES users(id), action TEXT NOT NULL,
      target_user_id UUID REFERENCES users(id) ON DELETE SET NULL, detail TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS account_disabled BOOLEAN NOT NULL DEFAULT false;
    CREATE INDEX IF NOT EXISTS application_notes_application_idx ON application_notes(application_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS application_events_application_idx ON application_events(application_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, created_at DESC);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS location TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS headline TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS portfolio_url TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_updated_at TIMESTAMPTZ;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('candidate','recruiter','admin'));
    ALTER TABLE applications ADD COLUMN IF NOT EXISTS share_resume BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE applications ADD COLUMN IF NOT EXISTS interview_at TIMESTAMPTZ;
    ALTER TABLE applications ADD COLUMN IF NOT EXISTS interview_timezone TEXT;
    ALTER TABLE applications ADD COLUMN IF NOT EXISTS interview_link TEXT;
    ALTER TABLE applications ADD COLUMN IF NOT EXISTS interview_interviewer TEXT;
    ALTER TABLE applications DROP CONSTRAINT IF EXISTS applications_status_check;
    ALTER TABLE applications ADD CONSTRAINT applications_status_check CHECK (status IN ('applied','reviewing','interview','shortlisted','rejected','withdrawn'));
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets(user_id);
  `);
}

module.exports = { pool, initDb };
