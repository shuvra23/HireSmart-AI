# HireSmart AI

HireSmart lets candidates upload a CV, compare its written skills with open jobs, and apply. Recruiters can post jobs and review applications. Match scores are simple evidence estimates, not hiring decisions.

## What you need

- Node.js 20.19+ or 22.12+ and npm
- PostgreSQL 16 or newer, running on your computer

## Start locally

1. Clone this repository and open its folder in a terminal.
2. Create an empty PostgreSQL database named `hiresmart`. For a local PostgreSQL installation, run:

   ```bash
   createdb hiresmart
   ```

3. Copy the sample settings and change `DATABASE_URL` if your PostgreSQL username, password, host, or port differs:

   ```bash
   cp .env.example .env
   ```

4. Install packages and start both servers:

   ```bash
   npm install
   npm run dev
   ```

5. Open [http://localhost:5173](http://localhost:5173). Register a candidate account to upload a CV. Register a separate recruiter account to post a job. You can use two browser windows to try the full flow.

The API runs at [http://localhost:8000/api/health](http://localhost:8000/api/health). Database tables are created automatically when the API starts. Stop the servers with `Ctrl+C`.

## Try the workflow

1. As a recruiter, post a job with required and preferred skills.
2. As a candidate, upload a readable PDF or DOCX CV (up to 5 MB).
3. Choose the job and CV in **CV match studio** to inspect the evidence report, then apply.
   Open **Improve my CV** to review wording suggestions, edit a separate draft, and save versions. Download a saved version as PDF, DOCX, or text and rerun its job match.
4. As a recruiter, open **Candidate pipeline** to review the application and update its stage.

5. Select a candidate to add private recruiter notes, review the activity history, and schedule an interview. Candidates see scheduled interviews in **Applications**. To email the candidate automatically when an interview is created or rescheduled, add the SMTP values shown in `.env.example` (`SMTP_HOST`, `SMTP_FROM`, and, when required by your provider, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_PORT`, and `SMTP_SECURE`). Without SMTP, the schedule is still saved and visible in the app.

Recruiters can filter the pipeline by minimum match score, select several candidates for a bulk stage update, or drag a candidate row onto a stage card. Candidates see a visual application timeline, while **Improve my CV** includes a CV health summary and a downloadable PDF review.

Candidates choose whether to share the uploaded CV with each recruiter when applying, and can change that choice later from **Applications**. A recruiter can read or download a CV only while that application grants access. Recruiters can edit job details, and can edit skill requirements until the first application arrives. The pipeline has job and stage filters.

When posting a job, add required and preferred skills one at a time using the **+ Add skill** buttons or the Enter key. Required skills need at least one entry.

## Local admin demo

For a local admin dashboard, set `ENABLE_DEMO_ADMIN=true` in `.env` and restart the API. Sign in with `admin@hiresmart.local` and `HireSmartAdmin!2026`. This fixed demo account can view live user, job, and application summaries. It cannot be created through registration or used when `NODE_ENV=production`. Do not expose the demo server to the public internet.

The admin workspace includes separate Users, Jobs, and Applications directories. Use the status/search filters and date range on Jobs or Applications, select an applicant to inspect match evidence and shared CV text, and use **Export CSV** to download the currently filtered directory.

The matcher looks for skill phrases in extracted CV text. It uses extra context checks for ambiguous names such as Go, R, and C, but it can still miss relevant experience or find incidental mentions. Review the source lines and the whole application before making a decision. Scanned image PDFs need OCR and are not supported yet.

CV improvement uses simple, source-based wording rules. It does not use a generative AI model and does not add skills, results, or numbers. Missing job skills appear for you to consider; add them only when you have real experience. Check every claim before saving. The original upload and existing applications are unchanged. Exports use a clean text layout rather than the original CV's formatting. To use an improved version in a new application, download it and upload it as a new CV.

Run `npm run evaluate:matcher` to see precision and recall on the small synthetic example set in `test/fixtures/match-cases.json`. This checks common false matches; it is not a validation study with real candidate CVs.

## Sign in and password recovery

After five failed sign-in attempts for an email and IP address within 15 minutes, sign in is temporarily blocked. **Forgot password?** creates a link valid for 30 minutes. On localhost without SMTP settings, the link appears on the screen so you can test it. For a deployed app, configure `APP_ORIGIN`, `SMTP_HOST`, `SMTP_FROM`, and any required `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_PORT`, or `SMTP_SECURE` values in `.env`. Production password recovery needs SMTP configured.

## CV privacy and deletion

Uploaded files are stored in the local `storage/` folder, outside the public website. Extracted text is stored in PostgreSQL. Candidates can delete a CV from **My CVs**. If the CV was used to apply, withdraw those applications first; withdrawal removes them from the recruiter's pipeline. Deleting a CV removes its database record and stored file. CVs that have not been used in an application are automatically deleted after `CV_RETENTION_DAYS` days (365 by default); cleanup runs at startup and daily. CVs tied to applications remain until those applications are withdrawn. Backups, if you make them, need their own retention policy.

For an optional malware scan, install ClamAV and set `CLAMSCAN_PATH` in `.env` to the full path of `clamscan`. When configured, an upload fails if the scan fails or the scanner is unavailable. Without this setting, uploads still have a 5 MB limit, extension and file signature checks, and PDF/DOCX parsing, but no malware scan.

## Checks and production build

```bash
npm test
npm run build
npm start
```

`npm start` serves the built app and API at [http://localhost:8000](http://localhost:8000). Set `PORT` to change the API port. During development, also update the proxy target in `web/vite.config.js` if you change the port.

## Project layout

| Path | Purpose |
| --- | --- |
| `web/src/` | React app |
| `web/styles.css` | App styles |
| `server.js` | Express API and production hosting |
| `api/db.js` | PostgreSQL tables and connection |
| `api/match.js` | Explainable skill matching |
| `api/improve.js` | Source-based CV wording suggestions |
| `test/` | Matcher tests |
| `storage/` | Private uploaded CVs; ignored by Git |

The [project proposal](HireSmart_AI_Short_Project_Proposal.pdf) describes a broader future product. This implementation uses React, Express, and PostgreSQL. It does not use an AI model or pgvector yet.
