"""Pydantic models for everything the AI produces and the API returns.

Text is trimmed and truncated (not rejected) so slightly long model output still survives.
Structure (role counts, stage order) is strict: that is what retry/fallback exist for.
"""

import re
import secrets
import time
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field, computed_field, field_validator, model_validator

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


# ——— The Lantern Sorting (format "sorting") ———

Format = Literal["sorting", "story"]
QuestionKind = Literal["pick", "this_or_that", "scale"]
N_TYPES = 4
N_QUESTIONS = 4
N_PROMISES = 4
WEIGHT_MAX = 3
OPTION_WORDS = 10  # "max ~8 words", with a little slack before a retry
# Warm lantern colours a type may take. Ivory is kept back: it is the unsorted, unlit lantern.
TYPE_PALETTE: dict[str, str] = {
    "amber": "#f2a03d",
    "rose": "#ee8b9b",
    "gold": "#f3d36a",
    "coral": "#f47b5e",
    "copper": "#d67040",
    "apricot": "#f8b98b",
    "ruby": "#e25c4e",
}


def _words(text: str) -> int:
    return len(text.split())


class LanternType(BaseModel):
    name: str = Field(description="1-3 words, e.g. The Hearthkeeper")
    essence: str = Field(description="One affectionate line, under 12 words")
    colour: str = Field(description="One of: amber, rose, gold, coral, copper, apricot, ruby")

    @field_validator("name", mode="before")
    @classmethod
    def _name(cls, v: object) -> str:
        return _clip(v, 32)

    @field_validator("essence", mode="before")
    @classmethod
    def _essence(cls, v: object) -> str:
        return _clip(v, 100)

    @field_validator("colour", mode="before")
    @classmethod
    def _colour(cls, v: object) -> str:
        return str(v or "").strip().lower()

    @computed_field  # type: ignore[prop-decorator]
    @property
    def hex(self) -> str:
        """The colour as the frontend draws it; amber until a repair gives it a real one."""
        return TYPE_PALETTE.get(self.colour, TYPE_PALETTE["amber"])


class SortOption(BaseModel):
    text: str = Field(description="The answer as tapped, at most 8 words")
    weights: list[int] = Field(description="Exactly 4 integers 0-3, one per lantern type, in the types' order")

    @field_validator("text", mode="before")
    @classmethod
    def _text(cls, v: object) -> str:
        return _clip(v, 70)


class SortQuestion(BaseModel):
    text: str = Field(description="The question, under 12 words")
    kind: QuestionKind = Field(description="pick (3-4 options), this_or_that (2), scale (3, least to most)")
    options: list[SortOption]

    @field_validator("text", mode="before")
    @classmethod
    def _text(cls, v: object) -> str:
        return _clip(v, 110)


class SortingDraft(BaseModel):
    """What the AI writes at creation. Loose on structure: sorting_problems() says what is wrong."""

    title: str
    tagline: str
    premise: str = Field(description="1-2 short sentences")
    host_name: str = Field(description="A named host with a one-line flavour")
    keepsake_name: str = Field(description="Name of the keepsake card, e.g. The 2027 Lantern Map")
    types: list[LanternType]
    questions: list[SortQuestion]
    promises: list[str] = Field(description="Exactly 4 small real-world acts of staying connected")

    @field_validator("title", "keepsake_name", mode="before")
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
        return _clip(v, 300)

    @field_validator("promises", mode="before")
    @classmethod
    def _promises(cls, v: object) -> list[str]:
        items = v if isinstance(v, list) else []
        return [t for t in (_clip(x, 60) for x in items) if t]


def sorting_problems(d: SortingDraft) -> list[str]:
    """Every structural rule a playable sorting set must meet. Empty means valid."""
    out: list[str] = []
    if len(d.types) != N_TYPES:
        out.append(f"exactly {N_TYPES} types are needed, got {len(d.types)}")
    names = [t.name.casefold() for t in d.types]
    if any(not n for n in names) or len(set(names)) != len(names):
        out.append("every type needs its own non-empty name")
    if len(d.questions) != N_QUESTIONS:
        out.append(f"exactly {N_QUESTIONS} questions are needed, got {len(d.questions)}")
    reach = [0] * N_TYPES
    for qi, q in enumerate(d.questions, 1):
        n = len(q.options)
        want = {"pick": (3, 4), "this_or_that": (2, 2), "scale": (3, 3)}[q.kind]
        if not want[0] <= n <= want[1]:
            out.append(f"question {qi} ({q.kind}) needs {want[0]}-{want[1]} options, got {n}")
        if not q.text:
            out.append(f"question {qi} is empty")
        texts = [o.text.casefold() for o in q.options]
        if len(set(texts)) != len(texts) or any(not t for t in texts):
            out.append(f"question {qi} has empty or repeated options")
        for oi, o in enumerate(q.options, 1):
            if _words(o.text) > OPTION_WORDS:
                out.append(f"question {qi} option {oi} is longer than 8 words")
            if len(o.weights) != N_TYPES:
                out.append(f"question {qi} option {oi} needs exactly {N_TYPES} weights, got {len(o.weights)}")
                continue
            if any(w < 0 or w > WEIGHT_MAX for w in o.weights):
                out.append(f"question {qi} option {oi} has a weight outside 0-{WEIGHT_MAX}")
            elif not any(o.weights):
                out.append(f"question {qi} option {oi} points to no type (all weights 0)")
            for i, w in enumerate(o.weights):
                reach[i] = max(reach[i], w) if 0 <= w <= WEIGHT_MAX else reach[i]
    if len(d.questions) == N_QUESTIONS and len({q.kind for q in d.questions}) < 2:
        out.append("mix the question kinds: pick, this_or_that and scale")
    if len(d.types) == N_TYPES and len(d.questions) == N_QUESTIONS:
        for i, r in enumerate(reach):
            if r == 0:
                out.append(f"type {i + 1} ({d.types[i].name}) can never be reached: give it weight somewhere")
    if len(d.promises) != N_PROMISES:
        out.append(f"exactly {N_PROMISES} promises are needed, got {len(d.promises)}")
    return out


class SortingExperience(SortingDraft):
    """A playable sorting set: counts, kinds and weights checked, colours distinct and warm."""

    @model_validator(mode="after")
    def _valid(self) -> "SortingExperience":
        problems = sorting_problems(self)
        colours = [t.colour for t in self.types]
        if any(c not in TYPE_PALETTE for c in colours) or len(set(colours)) != len(colours):
            problems.append("type colours must be distinct palette colours")
        if problems:
            raise ValueError("; ".join(problems))
        return self


class ExperiencePackage(BaseModel):
    id: str = Field(default_factory=lambda: uuid4().hex[:12])
    format: Format = "story"
    experience: Experience | None = None  # story format
    sorting: SortingExperience | None = None  # sorting format
    context: Context
    checks: list[Check]
    minutes_per_stage: int
    source: Source

    @property
    def title(self) -> str:
        return self.sorting.title if self.sorting else self.experience.title  # type: ignore[union-attr]

    @property
    def tagline(self) -> str:
        return self.sorting.tagline if self.sorting else self.experience.tagline  # type: ignore[union-attr]

    @property
    def premise(self) -> str:
        return self.sorting.premise if self.sorting else self.experience.premise  # type: ignore[union-attr]

    @property
    def host_name(self) -> str:
        return self.sorting.host_name if self.sorting else self.experience.host_name  # type: ignore[union-attr]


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


# ——— Sorting: what the AI writes during play, and the room's sorting state ———


class PersonalOptionDraft(BaseModel):
    text: str = Field(description="The answer as tapped, at most 8 words")
    first_weight: int = Field(description="0-3: how much this answer points to the FIRST of the two types")
    second_weight: int = Field(description="0-3: how much this answer points to the SECOND of the two types")

    @field_validator("text", mode="before")
    @classmethod
    def _text(cls, v: object) -> str:
        return _clip(v, 70)


class PersonalDraftItem(BaseModel):
    player_id: str = Field(description="The player's id, exactly as given")
    question: str = Field(description="One question for this player, under 18 words")
    options: list[PersonalOptionDraft] = Field(description="2 or 3 options")

    @field_validator("question", mode="before")
    @classmethod
    def _q(cls, v: object) -> str:
        return _clip(v, 140)


class PersonalDraft(BaseModel):
    questions: list[PersonalDraftItem] = Field(description="Exactly one per player")


class PersonalOption(BaseModel):
    text: str
    weights: list[int]  # one per type; only the player's top two are non-zero


class PersonalQuestion(BaseModel):
    question: str
    options: list[PersonalOption]
    contrast: tuple[int, int]  # the two type indexes it decides between


class ReadingDraftItem(BaseModel):
    player_id: str = Field(description="The player's id, exactly as given")
    reading: str = Field(description="Exactly 2 short sentences, under 32 words, citing 2+ of their answers")
    talk: str = Field(description="One question for the group to answer out loud, addressed to them by name")

    @field_validator("reading", mode="before")
    @classmethod
    def _r(cls, v: object) -> str:
        return _clip(v, 260)

    @field_validator("talk", mode="before")
    @classmethod
    def _t(cls, v: object) -> str:
        return _clip(v, 180)


class ReadingsDraft(BaseModel):
    readings: list[ReadingDraftItem] = Field(description="Exactly one per player")


class Reading(BaseModel):
    reading: str
    talk: str


class GroupIdentity(BaseModel):
    name: str = Field(description="A name for the group together, 2-6 words")
    lines: list[str] = Field(description="Exactly 2 short lines on what they are together")

    @field_validator("name", mode="before")
    @classmethod
    def _name(cls, v: object) -> str:
        return _clip(v, 60)

    @field_validator("lines", mode="before")
    @classmethod
    def _lines(cls, v: object) -> list[str]:
        return _lines(v, 160, 2)


class PromiseChoice(BaseModel):
    promise: int
    to: str  # player id


SortStep = Literal["questions", "personal", "sorting", "glow", "finale"]


class SortingState(BaseModel):
    step: SortStep = "questions"
    answers: dict[str, list[int]] = Field(default_factory=dict)  # player → option index per question
    personal: dict[str, PersonalQuestion] = Field(default_factory=dict)
    personal_answers: dict[str, int] = Field(default_factory=dict)
    predictions: dict[str, dict[str, int]] = Field(default_factory=dict)  # predictor → target → type
    types: dict[str, int] = Field(default_factory=dict)  # player → type index (deterministic)
    readings: dict[str, Reading] = Field(default_factory=dict)
    order: list[str] = Field(default_factory=list)  # reveal order
    reveal_index: int = 0
    promises: dict[str, PromiseChoice] = Field(default_factory=dict)
    identity: GroupIdentity | None = None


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
    sort: SortingState | None = None  # format "sorting" only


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
    role: Role | None  # story format only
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


class TypeView(BaseModel):
    name: str
    essence: str
    colour: str
    hex: str


class QuestionView(BaseModel):
    """A shared question without its weights: those never leave the server."""

    text: str
    kind: QuestionKind
    options: list[str]


class PersonalView(BaseModel):
    question: str
    options: list[str]


class SortedView(BaseModel):
    player_id: str
    name: str
    type_index: int


class RevealCard(BaseModel):
    """The one player being sorted right now."""

    index: int
    total: int
    player_id: str
    name: str
    type_index: int
    reading: str
    talk: str
    predicted_right: list[str]  # ids of players who guessed this type
    guessed: int  # how many guessed at all


class PromiseView(BaseModel):
    from_id: str
    from_name: str
    to_id: str
    to_name: str
    text: str


class GuesserView(BaseModel):
    player_id: str
    name: str
    right: int
    total: int


class SortFinaleView(BaseModel):
    keepsake_name: str
    title: str
    host_name: str
    identity_name: str
    identity_lines: list[str]
    types: list[TypeView]
    members: list[SortedView]
    promises: list[PromiseView]
    guessers: list[GuesserView]
    created_at: float


class SortingView(BaseModel):
    step: SortStep
    types: list[TypeView]
    questions: list[QuestionView]
    progress: dict[str, int] = Field(description="questions answered per player (counts only)")
    your_answers: list[int]
    personal: PersonalView | None = None
    your_personal: int | None = None
    predicted: bool = False
    promises: list[str]
    your_promise: PromiseChoice | None = None
    revealed: list[SortedView] = Field(default_factory=list, description="players sorted so far")
    reveal: RevealCard | None = None
    finale: SortFinaleView | None = None


class RoomView(BaseModel):
    kind: Literal["player"] = "player"
    format: Format = "story"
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
    sorting: SortingView | None = None


class PublicRoomView(BaseModel):
    kind: Literal["public"] = "public"
    code: str
    title: str
    tagline: str
    premise: str
    host_name: str
    joinable: bool
    player_count: int
