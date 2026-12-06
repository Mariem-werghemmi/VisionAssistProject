
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError, TimeoutError as DatabaseTimeoutError

from app.routers import admin, auth, devices, live, positions

app = FastAPI(title="VisionAssist API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(devices.router)
app.include_router(admin.router)
app.include_router(positions.router)
app.include_router(live.router)


@app.exception_handler(OperationalError)
@app.exception_handler(DatabaseTimeoutError)
async def database_unavailable(request: Request, exc: Exception):
    return JSONResponse(
        status_code=503,
        content={"detail": "La base de données est indisponible. Vérifiez que PostgreSQL est démarré, puis réessayez."},
    )


@app.get("/health")
def health():
    return {"status": "ok"}
