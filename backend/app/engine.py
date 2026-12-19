"""Context Engine, Generation Engine and deterministic feasibility checks.

The AI only writes content. Structure (stage order, counts, timing) is enforced here.
"""

import logging
import re
from collections.abc import Callable
from typing import TypeVar

from pydantic import BaseModel

from app import ai
from app.models import (
    STAGE_ORDER,
    Check,
    Context,
    Experience,
    ExperienceDraft,
    ExperiencePackage,
    FollowUp,
    Format,
    Role,
    Source,
    StagePlan,
)

log = logging.getLogger("afterglow.engine")
T = TypeVar("T", bound=BaseModel)

DEFAULT_MINUTES = 40


# ---------- shared: validate → retry once with the error → caller falls back ----------

def _ask_with_retry(
    prompt: str,
    model_cls: type[T],
    system_prompt: str,
    check: Callable[[T], str | None] | None = None,
) -> T | None:
    """Parse into model_cls; `check` may reject valid-but-wrong content (returns the reason)."""

    def attempt(p: str) -> T:
        out = ai.ask_structured(p, model_cls, system_prompt)
        if check and (problem := check(out)):
            raise ai.AIError(f"Content check failed: {problem}")
        return out

    try:
        return attempt(prompt)
    except ai.AIError as first:
        log.warning("AI attempt 1 failed for %s: %s", model_cls.__name__, first)
        if "AI_FORCE_FALLBACK" in str(first) or "not set" in str(first):
            return None  # retrying a configuration problem is pointless
        retry = (
            f"{prompt}\n\nYour previous answer was rejected with this error:\n{first}\n"
            "Fix it and answer again."
        )
        try:
            return attempt(retry)
        except ai.AIError as second:
            log.warning("AI attempt 2 failed for %s: %s", model_cls.__name__, second)
            return None


# ---------- Context Engine ----------

CONTEXT_SYSTEM = (
    "You read one sentence from someone planning a festive gathering and extract facts. "
    "Only use what the sentence says or clearly implies. Never invent a duration: if no length "
    "of time is mentioned, duration_minutes must be null. If no headcount is given, participants "
    "is null. remote is true when people are in different cities, countries or homes. "
    "Keep occasion and group short and natural (e.g. \"New Year's Eve\", \"family\")."
)

_NUMBER_WORDS = {
    "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "a couple": 2, "both": 2,
}
_OCCASIONS = [
    (r"new year'?s? eve|\bnye\b|last night of the year", "New Year's Eve"),
    (r"new year", "New Year"),
    (r"christmas eve", "Christmas Eve"),
    (r"christmas|xmas", "Christmas"),
    (r"hanukkah|chanukah", "Hanukkah"),
    (r"diwali", "Diwali"),
    (r"solstice", "Winter Solstice"),
    (r"birthday", "Birthday"),
]
_GROUPS = [
    (r"family|parents|mum|mom|dad|siblings|cousins", "family"),
    (r"college friends", "college friends"),
    (r"flatmates|roommates|housemates", "flatmates"),
    (r"partner|girlfriend|boyfriend|wife|husband", "partner"),
    (r"brothers|sisters", "siblings"),
    (r"colleagues|team|coworkers", "team"),
    (r"friends", "friends"),
]


def _num(token: str) -> int | None:
    token = token.lower().strip()
    if token.isdigit():
        return int(token)
    return _NUMBER_WORDS.get(token)


def rule_based_context(text: str) -> Context:
    """Deterministic fallback extraction: good enough to keep the flow going without AI."""
    low = text.lower()
    occasion = next((name for pat, name in _OCCASIONS if re.search(pat, low)), "A winter evening")
    group = next((name for pat, name in _GROUPS if re.search(pat, low)), "friends")

    num = r"(\d+|two|three|four|five|six|seven|eight)"
    participants = None
    people = r"(?:of us|of them|people|players|friends|cousins|siblings|flatmates|colleagues)"
    if m := re.search(num + r"\s+(?:[a-z]+\s+)?" + people, low):
        participants = _num(m.group(1))
    elif group == "partner":
        participants = 2

    duration = None
    if m := re.search(r"(\d+)\s*(?:min|mins|minutes)\b", low):
        duration = int(m.group(1))
    elif m := re.search(r"(\d+(?:\.\d+)?|an?|one|two)\s*(?:hours?|hrs?)\b", low):
        raw = m.group(1)
        duration = int(float({"a": "1", "an": "1", "one": "1", "two": "2"}.get(raw, raw)) * 60)
        if re.search(r"hours?\s+and\s+a\s+half", low):
            duration += 30

    cities = None
    if m := re.search(num + r"\s+(?:cities|countries|time zones|homes)", low):
        cities = _num(m.group(1))
    remote = bool(cities and cities > 1) or bool(
        re.search(r"apart|across|different cities|far away|\bin [A-Z]", text)
        or re.search(r"\bkm\b|miles|time zones?", low)
    )
    notes = [f"{cities} cities"] if cities and cities > 1 else []

    return Context(
        occasion=occasion, group=group, participants=participants,
        duration_minutes=duration, remote=remote, tone="warm", notes=notes,
    )


def follow_up_for(context: Context) -> FollowUp | None:
    """Rule-based, at most ONE question. Only duration is worth interrupting for."""
    if context.duration_minutes is None:
        return FollowUp(
            question="How long should the evening run?",
            field="duration_minutes",
            options=["20 min", "40 min", "1 hour"],
        )
    return None


def extract_context(text: str) -> tuple[Context, FollowUp | None, Source]:
    context = _ask_with_retry(f"Sentence: {text.strip()}", Context, CONTEXT_SYSTEM)
    source: Source = "ai"
    if context is None:
        context, source = rule_based_context(text), "fallback"
    return context, follow_up_for(context), source


# ---------- Generation Engine ----------

GENERATION_SYSTEM = """You are the writers' room for AFTERGLOW, which turns a scattered group into one shared
festive celebration that everyone plays from their own phone browser, hosted by an AI host persona.

Every experience uses the SAME fixed skeleton. You write the content; you never change the structure.
Exactly 4 stages, in this exact order, with these kinds:
1. kind "gather": each player privately writes something real and personal (e.g. a real moment from
   this year). The host later weaves all answers into one story.
2. kind "decoy": the host secretly adds ONE invented entry written in the same style as the real ones;
   everyone votes on which entry is fake, then it is revealed. The prompt tells players how to vote/spot it.
3. kind "twist": a surprise built from what players wrote earlier; each role gets its own angle on it.
4. kind "gift": each player writes something for ONE assigned other player (e.g. a prophecy, a wish,
   a toast for next year).
Then a finale: a shareable keepsake card. Give it a name in finale_name (e.g. "The 2027 Time Capsule").
Name what each player writes in the gift stage in gift_name, 1-4 words (e.g. "2027 prophecy").

Rules:
- Theme EVERYTHING around the occasion and the group: the title, tagline, premise, host persona,
  every role, every stage title, intro, prompt and placeholder. Specific beats generic.
- host_name: a named host character with a one-line flavour, e.g. "Old Lamplighter Ines, keeper of
  the year's last light". The host speaks the stage intros, in that voice.
- roles: 4 to 8 roles (at least as many as the participants). Each role is a playful lens a player
  takes on (e.g. "The Archivist — remembers what everyone forgot"), never a job that needs skill.
- Phones only: everything is typed or tapped on a phone. No physical items, no printing, no cameras,
  no going outside, no purchases, no cost of any kind.
- If the group is remote, nothing may assume people are in the same room.
- Prompts are one or two sentences a player answers in under 2 minutes. Placeholders are a short,
  concrete example answer.
- Warm, witty, kind. Nothing embarrassing or mean about anyone. No emoji."""


def _generation_prompt(c: Context) -> str:
    lines = [
        f"Occasion: {c.occasion}",
        f"Group: {c.group}",
        f"Players: {c.participants or 'unknown (assume 4)'}",
        f"Length: {c.duration_minutes or DEFAULT_MINUTES} minutes in total",
        f"Remote: {'yes, they are in different places' if c.remote else 'no, together'}",
        f"Tone: {c.tone}",
    ]
    if c.notes:
        lines.append("Details: " + "; ".join(c.notes))
    return "Write one AFTERGLOW experience for this group.\n" + "\n".join(lines)


FALLBACK_EXPERIENCE = Experience(
    title="The Year We Had",
    tagline="One last look back at the year, together, before the clock turns.",
    premise=(
        "Before midnight, everyone hands the host one true moment from their year. The host weaves "
        "them into a single story, slips in one moment that never happened, and dares you to find it. "
        "Then the year takes a turn, and each of you leaves a message for someone else's next one."
    ),
    host_name="Old Lamplighter Ines, keeper of the year's last light",
    objective="Remember the year as one family, spot the moment that never happened, and send each other into the next.",
    roles=[
        Role(name="The Archivist", description="Remembers the details everyone else forgot."),
        Role(name="The Optimist", description="Finds the bright side of every story, even the burnt ones."),
        Role(name="The Skeptic", description="Trusts nothing until it is proven. Best at spotting fakes."),
        Role(name="The Storyteller", description="Turns small moments into legends."),
        Role(name="The Oracle", description="Sees where each of you is heading next year."),
        Role(name="The Toastmaster", description="Always has the last word, and raises a glass to it."),
    ],
    stages=[
        StagePlan(
            kind="gather", title="Lanterns of the Year",
            intro="Every year leaves a few lights burning. Hand me one of yours, and keep it secret for now.",
            prompt="Write one real moment from your year that you still think about.",
            placeholder="The night the power went out and we played cards by candlelight.",
        ),
        StagePlan(
            kind="decoy", title="The Moment That Never Was",
            intro="I have hidden one moment among yours. It sounds just like you. It never happened.",
            prompt="Read every moment and vote for the one you think I made up.",
            placeholder="I think it's the one about the surprise trip to the coast.",
        ),
        StagePlan(
            kind="twist", title="The Year Turns",
            intro="Now the year looks back at you. Your role decides what you see.",
            prompt="Through your role's eyes, tell us what this year was secretly about, in one line.",
            placeholder="This was the year we all learned to call more often.",
        ),
        StagePlan(
            kind="gift", title="Letters to Next Year",
            intro="Last light. Each of you carries a message for someone else's next year.",
            prompt="Write a prophecy for the person you've been given: one thing that will happen to them next year.",
            placeholder="By March you'll finally run that 10k, and you'll make us all watch the video.",
        ),
    ],
    finale_name="The 2027 Time Capsule",
    gift_name="2027 prophecy",
)


def generate_experience(context: Context) -> tuple[ExperienceDraft, Source]:
    draft = _ask_with_retry(_generation_prompt(context), ExperienceDraft, GENERATION_SYSTEM)
    if draft is None:
        return FALLBACK_EXPERIENCE.model_copy(deep=True), "fallback"
    return draft, "ai"


# ---------- Feasibility (deterministic) ----------

def feasibility(draft: ExperienceDraft, context: Context) -> tuple[Experience, list[Check], int]:
    # Exactly one stage of each kind, in skeleton order; borrow from the fallback if missing.
    by_kind: dict[str, StagePlan] = {}
    for stage in draft.stages:
        by_kind.setdefault(stage.kind, stage)
    fallback_stages = {s.kind: s for s in FALLBACK_EXPERIENCE.stages}
    stages = [by_kind.get(kind) or fallback_stages[kind] for kind in STAGE_ORDER]

    # Enough roles for everyone (min 4, max 8), unique names; pad from the fallback.
    needed = max(4, context.participants or 4)
    roles: list[Role] = []
    for role in [*draft.roles, *FALLBACK_EXPERIENCE.roles]:
        if len(roles) >= needed and role in FALLBACK_EXPERIENCE.roles:
            break
        if role.name.lower() not in {r.name.lower() for r in roles}:
            roles.append(role)
    roles = roles[:8]

    experience = Experience(**{**draft.model_dump(), "roles": roles, "stages": stages})

    minutes = context.duration_minutes or DEFAULT_MINUTES
    per_stage = max(1, minutes // len(STAGE_ORDER))
    players = context.participants
    checks = [
        Check(label=f"Fits in {minutes} minutes", ok=per_stage * len(STAGE_ORDER) <= minutes),
        Check(label="Phones only", ok=True),
        Check(label="Costs nothing", ok=True),
        Check(label="Works across cities" if context.remote else "Works in one room", ok=True),
        Check(label=f"Made for {players} players" if players else "Made for 2–8 players", ok=True),
    ]
    return experience, checks, per_stage


def build_story_package(context: Context) -> ExperiencePackage:
    """The original four-stage story format. Kept working, no longer offered to new experiences."""
    draft, source = generate_experience(context)
    experience, checks, per_stage = feasibility(draft, context)
    return ExperiencePackage(
        format="story", experience=experience, context=context, checks=checks,
        minutes_per_stage=per_stage, source=source,
    )


def build_package(context: Context, format: Format = "sorting") -> ExperiencePackage:
    if format == "story":
        return build_story_package(context)
    from app import sorting  # sorting imports this module

    set_, source = sorting.generate_sorting(context)
    return ExperiencePackage(
        format="sorting", sorting=set_, context=context, checks=sorting.sorting_checks(set_, context),
        minutes_per_stage=max(1, (context.duration_minutes or DEFAULT_MINUTES) // 4), source=source,
    )
