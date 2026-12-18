"""Pydantic models for everything the AI produces and the API returns.

Text is trimmed and truncated (not rejected) so slightly long model output still survives.
Structure (role counts, stage order) is strict: that is what retry/fallback exist for.
"""

import secrets
import time
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field, field_validator, model_validator

StageKind = Literal["gather", "decoy", "twist", "gift"]
STAGE_ORDER: tuple[StageKind, ...] = ("gather", "decoy", "twist", "gift")
Source = Literal["ai", "fallback"]


def _clip(value: object, limit: int) -> str:
    text = " ".join(str(value or "").split())
    if len(text) <= limit:
        return text
    return text[: limit - 1].rstrip(" ,.;:") + "…"


def _clamp(value: int | None, lo: int, hi: int) -> int | None:
    if value is None:
        return None
    return max(lo, min(hi, int(value)))


class Context(BaseModel):
    occasion: str = Field(description="The festive occasion, e.g. New Year's Eve")
    group: str = Field(description="Who is celebrating, e.g. family, college friends")
    participants: int | None = Field(None, description="Number of people, 2-8, or null if unknown")
    duration_minutes: int | None = Field(None, description="Length in minutes, or null if not stated")
    remote: bool = Field(False, description="True if people are in different places/cities")
    tone: str = Field("warm", description="Mood in 1-3 words, e.g. warm and playful")
    notes: list[str] = Field(default_factory=list, description="Up to 4 short extra details")

    @field_validator("occasion", "group", mode="before")
    @classmethod
    def _short(cls, v: object) -> str:
        return _clip(v, 60) or "celebration"

    @field_validator("tone", mode="before")
    @classmethod
    def _tone(cls, v: object) -> str:
        return _clip(v, 40) or "warm"

    @field_validator("participants", mode="before")
    @classmethod
    def _participants(cls, v: object) -> int | None:
        return _clamp(int(v), 2, 8) if v not in (None, "") else None

    @field_validator("duration_minutes", mode="before")
    @classmethod
    def _duration(cls, v: object) -> int | None:
        return _clamp(int(v), 15, 120) if v not in (None, "") else None

    @field_validator("notes", mode="before")
    @classmethod
    def _notes(cls, v: object) -> list[str]:
        items = v if isinstance(v, list) else []
        return [n for n in (_clip(x, 80) for x in items) if n][:4]


class FollowUp(BaseModel):
    question: str
    field: Literal["duration_minutes", "participants"]
    options: list[str]


class Role(BaseModel):
    name: str
    description: str

    @field_validator("name", mode="before")
    @classmethod
    def _name(cls, v: object) -> str:
        return _clip(v, 40)

    @field_validator("description", mode="before")
    @classmethod
    def _desc(cls, v: object) -> str:
        return _clip(v, 160)


class StagePlan(BaseModel):
    kind: StageKind
    title: str
    intro: str = Field(description="1-2 sentences the host says to open the stage")
    prompt: str = Field(description="The instruction every player answers on their phone")
    placeholder: str = Field(description="Example answer shown greyed in the input")

    @field_validator("title", mode="before")
    @classmethod
    def _title(cls, v: object) -> str:
        return _clip(v, 60)

    @field_validator("intro", mode="before")
    @classmethod
    def _intro(cls, v: object) -> str:
        return _clip(v, 280)

    @field_validator("prompt", mode="before")
    @classmethod
    def _prompt(cls, v: object) -> str:
        return _clip(v, 240)

    @field_validator("placeholder", mode="before")
    @classmethod
    def _placeholder(cls, v: object) -> str:
        return _clip(v, 120)


class ExperienceDraft(BaseModel):
    """What the AI is asked to produce. Loose on structure: feasibility() repairs order/counts."""

    title: str
    tagline: str
    premise: str
    host_name: str = Field(description="The AI host persona's name and one-line character")
    objective: str
    roles: list[Role] = Field(min_length=1, max_length=12, description="4-8 themed roles")
    stages: list[StagePlan] = Field(
        min_length=1, max_length=8, description="Exactly 4: gather, decoy, twist, gift, in that order"
    )
    finale_name: str = Field(description="Name of the keepsake card, e.g. The 2027 Time Capsule")

    @field_validator("title", "finale_name", mode="before")
    @classmethod
    def _title(cls, v: object) -> str:
        return _clip(v, 60)

    @field_validator("tagline", "host_name", mode="before")
    @classmethod
    def _tagline(cls, v: object) -> str:
        return _clip(v, 120)

    @field_validator("premise", mode="before")
    @classmethod
    def _premise(cls, v: object) -> str:
        return _clip(v, 600)

    @field_validator("objective", mode="before")
    @classmethod
    def _objective(cls, v: object) -> str:
        return _clip(v, 200)



class Experience(ExperienceDraft):
    """The validated, playable experience: 4-8 roles, stages exactly gather→decoy→twist→gift."""

    roles: list[Role] = Field(min_length=4, max_length=8)
    stages: list[StagePlan] = Field(min_length=4, max_length=4)

    @model_validator(mode="after")
    def _order(self) -> "Experience":
        kinds = tuple(s.kind for s in self.stages)
        if kinds != STAGE_ORDER:
            raise ValueError(f"stages must be exactly {list(STAGE_ORDER)} in order, got {list(kinds)}")
        return self


class Check(BaseModel):
    label: str
    ok: bool


class ExperiencePackage(BaseModel):
    id: str = Field(default_factory=lambda: uuid4().hex[:12])
    experience: Experience
    context: Context
    checks: list[Check]
    minutes_per_stage: int
    source: Source


# ——— Rooms ———

Phase = Literal["lobby", "input", "thinking", "reveal", "finale"]


class Player(BaseModel):
    id: str = Field(default_factory=lambda: uuid4().hex[:12])
    token: str = Field(default_factory=lambda: secrets.token_urlsafe(24))
    name: str
    role_index: int
    is_host: bool = False


class Room(BaseModel):
    """Backend-owned state machine. Later phases add stage data as new fields."""

    code: str
    version: int = 0
    created_at: float = Field(default_factory=time.time)
    package: ExperiencePackage
    players: list[Player] = Field(default_factory=list)
    phase: Phase = "lobby"
    stage_index: int = -1
    stage_started_at: float | None = None


# ——— Per-player views (never contain tokens) ———


class PlayerView(BaseModel):
    id: str
    name: str
    role: str
    is_host: bool


class StageTitle(BaseModel):
    kind: StageKind
    title: str


class ExperienceView(BaseModel):
    title: str
    tagline: str
    premise: str
    host_name: str
    roles: list[Role]
    stages: list[StageTitle]
    finale_name: str


class YouView(BaseModel):
    id: str
    name: str
    role: Role
    role_index: int
    is_host: bool


class RoomView(BaseModel):
    kind: Literal["player"] = "player"
    code: str
    version: int
    phase: Phase
    stage_index: int
    stage_started_at: float | None
    source: Source
    experience: ExperienceView
    players: list[PlayerView]
    current_stage: StagePlan | None
    you: YouView


class PublicRoomView(BaseModel):
    kind: Literal["public"] = "public"
    code: str
    title: str
    tagline: str
    premise: str
    host_name: str
    joinable: bool
    player_count: int
