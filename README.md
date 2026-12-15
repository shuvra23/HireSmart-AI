# HireSmart AI

HireSmart is an explainable CV intelligence and recruitment management platform. The project proposal defines separate candidate and recruiter journeys, evidence-linked job matching, candidate-approved CV suggestions, and human-controlled hiring decisions.

## First product slice

This repository starts with a responsive candidate dashboard and a minimal API foundation. The dashboard demonstrates profile strength, recommended roles, application activity, and a match summary. Its sample roles, counts, and scores are illustrative UI data; they are not generated from a real CV or matching model. Navigation outside the overview currently marks the next product slices.

The backend starts with a FastAPI health endpoint. Authentication, PostgreSQL/pgvector, CV parsing, skill extraction, and evidence-based scoring are planned follow-on work. Match scores should remain job-relevance estimates and must never automatically reject a candidate.

## Run the dashboard

Requires Node.js 18 or newer. No npm dependencies are needed for the static prototype.

```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `PORT` to use another local port.

## Run the API

Requires Python 3.10 or newer.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The health route is `GET http://localhost:8000/api/health`; interactive docs are at `http://localhost:8000/docs`.

## Structure

```text
web/                 Candidate dashboard prototype
backend/app/         FastAPI application and future API/service modules
HireSmart_AI_Short_Project_Proposal.pdf
server.js            Dependency-free local static server
```

The proposal's target architecture is Next.js + TypeScript, FastAPI, PostgreSQL + pgvector, and Python NLP services. This first commit keeps the UI dependency-free so it can run immediately, while the product flow and API boundary are being established.
