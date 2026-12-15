# HireSmart API

The API foundation uses FastAPI. The first route is `GET /api/health`; PostgreSQL,
authentication, resume processing, and matching are planned as subsequent slices.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Interactive API documentation is available at `http://localhost:8000/docs`.
