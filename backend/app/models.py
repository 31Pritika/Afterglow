"""Pydantic models for everything the AI produces and the API returns.

Text is trimmed and truncated (not rejected) so slightly long model output still survives.
Structure (role counts, stage order) is strict: that is what retry/fallback exist for.
"""

import re
import secrets
import time
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field, field_validator, model_validator

StageKind = Literal["gather", "decoy", "twist", "gift"]
STAGE_ORDER: tuple[StageKind, ...] = ("gather", "decoy", "twist", "gift")
Source = Literal["ai", "fallback"]
SUBMISSION_MAX = 240  # characters a player may write in one stage
GIFT_MAX = 200  # characters for the gift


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
    gift_name: str = Field(
        "message for next year",
        description="What each player writes for another in the gift stage, 1-4 words, e.g. 2027 prophecy",
    )

    @field_validator("title", "finale_name", mode="before")
    @classmethod
    def _title(cls, v: object) -> str:
        return _clip(v, 60)

    @field_validator("gift_name", mode="before")
    @classmethod
    def _gift(cls, v: object) -> str:
        text = _clip(v, 40).strip(" .")
        text = re.sub(r"^(an?|the)\s+", "", text, flags=re.IGNORECASE)
        return text or "message for next year"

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


class DecoyEntry(BaseModel):
    """One entry in the decoy vote. author_id is a player id, or "host" for the invented one."""

    id: str = Field(default_factory=lambda: secrets.token_hex(4))
    text: str
    author_id: str


class DecoyDraft(BaseModel):
    """What the AI writes for the decoy stage."""

    text: str = Field(description="The ONE invented entry, written like the real ones")

    @field_validator("text", mode="before")
    @classmethod
    def _text(cls, v: object) -> str:
        return _clip(v, SUBMISSION_MAX)


class Chronicle(BaseModel):
    """The host's retelling of the real entries, plus a word on the vote."""

    lines: list[str] = Field(
        min_length=3, max_length=8, description="4-6 sentences, one per item, in the host's voice"
    )
    commentary: list[str] = Field(
        min_length=1, max_length=3, description="1-2 short lines reacting to the vote"
    )

    @field_validator("lines", mode="before")
    @classmethod
    def _lines(cls, v: object) -> list[str]:
        items = v if isinstance(v, list) else []
        return [t for t in (_clip(x, 320) for x in items) if t][:6]

    @field_validator("commentary", mode="before")
    @classmethod
    def _commentary(cls, v: object) -> list[str]:
        items = v if isinstance(v, list) else []
        return [t for t in (_clip(x, 200) for x in items) if t][:2]


def _lines(v: object, limit: int, keep: int) -> list[str]:
    items = v if isinstance(v, list) else []
    return [t for t in (_clip(x, limit) for x in items) if t][:keep]


class TwistPrompt(BaseModel):
    player_id: str = Field(description="The player's id, exactly as given")
    prompt: str = Field(description="One question for this player, through their role's eyes")

    @field_validator("prompt", mode="before")
    @classmethod
    def _prompt(cls, v: object) -> str:
        return _clip(v, 200)


class TwistDraft(BaseModel):
    """What the AI writes to open the twist stage."""

    twist_title: str = Field(description="A short title for the twist, 2-6 words")
    twist_event: str = Field(description="2-4 sentences in the host's voice, built from the real answers")
    prompts: list[TwistPrompt] = Field(min_length=1, max_length=8, description="Exactly one per player")

    @field_validator("twist_title", mode="before")
    @classmethod
    def _title(cls, v: object) -> str:
        return _clip(v, 60)

    @field_validator("twist_event", mode="before")
    @classmethod
    def _event(cls, v: object) -> str:
        return _clip(v, 520)


class Twist(BaseModel):
    title: str
    event: str
    prompts: dict[str, str]  # player id → their own prompt


class TwistResolution(BaseModel):
    lines: list[str] = Field(min_length=3, max_length=10, description="4-6 sentences, one per item")

    @field_validator("lines", mode="before")
    @classmethod
    def _l(cls, v: object) -> list[str]:
        return _lines(v, 320, 10)


class Finale(BaseModel):
    headline: str = Field(description="A headline for the keepsake, 3-9 words")
    story: list[str] = Field(min_length=2, max_length=5, description="3-4 sentences, one per item")
    highlights: list[str] = Field(min_length=3, max_length=3, description="Exactly 3 short lines")
    closing: str = Field(description="One closing line in the host's voice")

    @field_validator("headline", mode="before")
    @classmethod
    def _headline(cls, v: object) -> str:
        return _clip(v, 90)

    @field_validator("story", mode="before")
    @classmethod
    def _story(cls, v: object) -> list[str]:
        return _lines(v, 300, 4)

    @field_validator("highlights", mode="before")
    @classmethod
    def _highlights(cls, v: object) -> list[str]:
        return _lines(v, 140, 3)

    @field_validator("closing", mode="before")
    @classmethod
    def _closing(cls, v: object) -> str:
        return _clip(v, 200)


class Award(BaseModel):
    title: str
    line: str
    player_ids: list[str]


class Spark(BaseModel):
    """A tap on the sky: rises from the player's lantern on every screen. Kept outside Room."""

    id: str = Field(default_factory=lambda: secrets.token_hex(4))
    player_id: str
    at: float = Field(default_factory=time.time)


class Room(BaseModel):
    """Backend-owned state machine. Stage data lives in the fields below the phase."""

    code: str
    version: int = 0
    created_at: float = Field(default_factory=time.time)
    package: ExperiencePackage
    players: list[Player] = Field(default_factory=list)
    phase: Phase = "lobby"
    stage_index: int = -1
    stage_started_at: float | None = None
    # stage_index → player_id → text (gather) or chosen entry id (decoy)
    submissions: dict[int, dict[str, str]] = Field(default_factory=dict)
    decoy_entries: list[DecoyEntry] = Field(default_factory=list)
    chronicle: Chronicle | None = None
    awards: list[Award] = Field(default_factory=list)
    twist: Twist | None = None
    twist_lines: list[str] = Field(default_factory=list)
    gift_pairs: dict[str, str] = Field(default_factory=dict)  # giver id → receiver id
    finale: Finale | None = None
    # which AI-written pieces came from the model or the fallback, e.g. {"decoy": "ai"}
    sources: dict[str, Source] = Field(default_factory=dict)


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


class EntryView(BaseModel):
    """A decoy entry before the reveal: no author, only whether it is yours."""

    id: str
    text: str
    yours: bool


class RevealEntry(BaseModel):
    id: str
    text: str
    author: str
    is_fake: bool
    voters: list[str]


class AwardView(BaseModel):
    title: str
    line: str
    names: list[str]


class RevealView(BaseModel):
    fake_id: str
    entries: list[RevealEntry]
    spotted_by: list[str]
    awards: list[AwardView]
    chronicle: Chronicle


class TwistView(BaseModel):
    title: str
    event: str
    your_prompt: str


class TwistAnswer(BaseModel):
    player_id: str
    name: str
    role: str
    text: str


class TwistRevealView(BaseModel):
    lines: list[str]
    answers: list[TwistAnswer]


class GiftView(BaseModel):
    """Your own assignment only."""

    name: str
    target_id: str
    target_name: str


class GiftEntry(BaseModel):
    from_id: str
    from_name: str
    to_id: str
    to_name: str
    text: str  # exactly as the giver wrote it


class FinaleView(BaseModel):
    finale_name: str
    headline: str
    story: list[str]
    highlights: list[str]
    closing: str
    gifts: list[GiftEntry]
    players: list[str]
    created_at: float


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
    submitted: list[str] = Field(default_factory=list, description="ids who submitted this stage")
    your_submission: str | None = None
    advance_in: float | None = Field(None, description="host only: seconds until skipping is allowed")
    entries: list[EntryView] | None = None
    reveal: RevealView | None = None
    sources: dict[str, Source] = Field(default_factory=dict)
    sparks: list[Spark] = Field(default_factory=list, description="recent sky taps, oldest first")
    gift_name: str = "message for next year"
    twist: TwistView | None = None
    twist_reveal: TwistRevealView | None = None
    gift: GiftView | None = None
    finale: FinaleView | None = None


class PublicRoomView(BaseModel):
    kind: Literal["public"] = "public"
    code: str
    title: str
    tagline: str
    premise: str
    host_name: str
    joinable: bool
    player_count: int
