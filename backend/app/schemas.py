"""Pydantic request/response shapes of the API."""

from __future__ import annotations

from pydantic import BaseModel, Field


class BoxIn(BaseModel):
    """Eye box as fractions of the photo: left, top, right, bottom."""

    box: list[float] = Field(min_length=4, max_length=4)


class SpeciesOut(BaseModel):
    id: int
    name_vi: str
    name_sci: str
    calibrated_at: str
    cover_url: str


class CalibrationImageOut(BaseModel):
    seq: int
    label: int
    box: list[float]
    image_url: str


class ImageOut(BaseModel):
    seq: int
    image_url: str
    box: list[float] | None
    box_source: str
    label: int | None
    position: float | None


class MessageOut(BaseModel):
    id: int
    role: str
    content: str
    tool_name: str | None
    created_at: str


class InspectionOut(BaseModel):
    id: int
    created_at: str
    species_id: int
    species_vi: str
    species_sci: str
    label: int | None
    images: list[ImageOut]
    messages: list[MessageOut]


class InspectionIn(BaseModel):
    species_id: int


class ChatRequest(BaseModel):
    kind: str
    message: str | None = None


class StatsOut(BaseModel):
    total: int
    by_label: dict[str, int]
    by_species: dict[str, int]
    by_day: dict[str, int]
    avg_images: float


class LoginIn(BaseModel):
    password: str


class DetectOut(BaseModel):
    box: list[float] | None
