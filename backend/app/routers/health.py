"""GET /api/health: device, models and LLM provider."""

from __future__ import annotations

import timm
import torch
from fastapi import APIRouter, Request

from app.settings import Settings

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def get_health(request: Request) -> dict:
    """Report versions, device and the configured LLM; keys are never reported."""
    settings: Settings = request.app.state.settings
    cuda = torch.cuda.is_available()
    api = settings.llm_provider == "api"
    return {
        "status": "ok",
        "torch_version": torch.__version__,
        "timm_version": timm.__version__,
        "device_name": torch.cuda.get_device_name(0) if cuda else "cpu",
        "method": "PAOA light (DINOv2-L)",
        "llm_provider": settings.llm_provider,
        "llm_model": settings.api_model if api else settings.llm_model,
        "llm_key_set": bool(settings.api_key) if api else None,
    }
