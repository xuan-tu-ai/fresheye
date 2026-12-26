"""Build the FastAPI app; the vision models load once at startup."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.routers import admin, chat, health, inspections, species, stats
from app.settings import load_settings
from app.vision.engine import Engine

DIST = Path(__file__).resolve().parents[2] / "frontend_dist"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Load settings and models, then serve photos and the built frontend."""
    settings = load_settings()
    settings.media_dir.mkdir(parents=True, exist_ok=True)
    app.state.settings = settings
    app.state.engine = Engine(settings.detector_weights, settings.source_model)
    app.state.admin_tokens = {}
    app.mount("/media", StaticFiles(directory=settings.media_dir), name="media")
    if DIST.is_dir():
        @app.get("/{full_path:path}", include_in_schema=False)
        async def frontend(full_path: str) -> FileResponse:
            """Serve the built frontend file, or index.html for client routes."""
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="Not found.")
            candidate = (DIST / full_path).resolve()
            if candidate.is_file() and candidate.is_relative_to(DIST):
                return FileResponse(candidate)
            return FileResponse(DIST / "index.html")

    yield


def create_app() -> FastAPI:
    """Create the FastAPI app with every router."""
    app = FastAPI(title="FreshEye", lifespan=lifespan)
    for module in (health, species, inspections, chat, stats, admin):
        app.include_router(module.router)
    return app


app = create_app()
