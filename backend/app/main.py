from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="HireSmart API",
    description="Explainable CV intelligence and recruitment management API.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/api/health", tags=["operations"])
def health_check() -> dict[str, str]:
    """Report API availability without exposing internal details."""
    return {"status": "ok", "service": "hiresmart-api", "version": "0.1.0"}
