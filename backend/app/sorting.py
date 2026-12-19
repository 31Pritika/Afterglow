"""The Lantern Sorting: the set, deterministic scoring, and the words the AI writes during play.

The AI never decides a type. It writes the set (validated by sorting_problems), one personal
question per player, a reading and a "say it out loud" question per player, and the group's
identity. Every call: structured output → content check → retry once → templated fallback that
still uses the players' real choices.
"""

import re

from app.engine import DEFAULT_MINUTES, _ask_with_retry
from app.models import (
    N_TYPES,
    TYPE_PALETTE,
    WEIGHT_MAX,
    Check,
    Context,
    GroupIdentity,
    LanternType,
    PersonalDraft,
    PersonalOption,
    PersonalQuestion,
    Reading,
    ReadingsDraft,
    SortingDraft,
    SortingExperience,
    SortOption,
    SortQuestion,
    Source,
    sorting_problems,
)

# ---------- the hand-written New Year's Eve set ----------

# weights: [Hearthkeeper, Wayfinder, Firefly, Stargazer]
FALLBACK_SORTING = SortingExperience(
    title="The Lantern Sorting",
    tagline="Four questions, one lantern each, and plenty to talk about before midnight.",
    premise="Tap through four questions about your year and your people. Each of you is sorted into a lantern, and every lantern comes with something to say out loud.",
    host_name="Old Lamplighter Ines, keeper of the year's last light",
    keepsake_name="The 2027 Lantern Map",
    types=[
        LanternType(name="The Hearthkeeper", essence="Keeps everyone warm and remembers how you take your tea.", colour="amber"),
        LanternType(name="The Wayfinder", essence="Always somewhere new, always finds the way home.", colour="coral"),
        LanternType(name="The Firefly", essence="Small, bright, and the reason the night got loud.", colour="gold"),
        LanternType(name="The Stargazer", essence="Quiet, thoughtful, sees the long story of us.", colour="rose"),
    ],
    questions=[
        SortQuestion(text="Who did you miss most this year?", kind="pick", options=[
            SortOption(text="Someone at home, always", weights=[3, 0, 0, 1]),
            SortOption(text="A friend in another city", weights=[0, 3, 1, 0]),
            SortOption(text="The ones who make me laugh", weights=[0, 0, 3, 0]),
            SortOption(text="Someone from years ago", weights=[1, 0, 0, 3]),
        ]),
        SortQuestion(text="Tonight: the old tradition or something new?", kind="this_or_that", options=[
            SortOption(text="The same as every year", weights=[3, 0, 0, 1]),
            SortOption(text="Something we've never done", weights=[0, 2, 3, 0]),
        ]),
        SortQuestion(text="How much of this year did you keep to yourself?", kind="scale", options=[
            SortOption(text="Almost nothing", weights=[1, 0, 3, 0]),
            SortOption(text="A few things", weights=[1, 2, 0, 1]),
            SortOption(text="More than you'd guess", weights=[0, 1, 0, 3]),
        ]),
        SortQuestion(text="What does home mean to you right now?", kind="pick", options=[
            SortOption(text="A kitchen and familiar voices", weights=[3, 0, 1, 0]),
            SortOption(text="Wherever my people are", weights=[1, 3, 0, 0]),
            SortOption(text="Noise, music, a full table", weights=[0, 0, 3, 1]),
            SortOption(text="A quiet place to think", weights=[0, 1, 0, 3]),
        ]),
    ],
    promises=[
        "A call every Sunday",
        "A voice note when I think of you",
        "One photo a week, no caption needed",
        "A visit before the summer",
    ],
)

# ---------- generation (one AI call at creation) ----------

SORTING_SYSTEM = f"""You design "The Lantern Sorting" for AFTERGLOW: a warm, tap-only game that a family or
friends who are apart play on their phones DURING their video call. Its purpose is connection, not a quiz:
every question should give them something real to talk about afterwards.

Write, themed to the occasion and the group:
- title (2-6 words), tagline (one line), premise (1-2 short sentences), host_name (a named host with a
  one-line flavour, e.g. "Old Lamplighter Ines, keeper of the year's last light"), keepsake_name (the
  keepsake card, e.g. "The 2027 Lantern Map").
- types: exactly 4 lantern types. Each has a name (1-3 words, e.g. "The Hearthkeeper"), an essence (one
  affectionate line under 12 words) and a colour from: {", ".join(TYPE_PALETTE)}; all four different.
  Every type is a compliment: nobody should mind being any of them.
- questions: exactly 4, about their lives, feelings and people: who they miss, their traditions, this
  year's untold moments, what home means. NEVER trivia, nothing with a right answer. Mix the kinds:
  "pick" (3-4 options), "this_or_that" (exactly 2) and "scale" (exactly 3, from least to most); use at
  least two kinds. Each question under 12 words; each option at most 8 words.
- every option has weights: exactly 4 integers from 0 to {WEIGHT_MAX}, one per type in the order you
  listed the types, saying how much that answer points to each type. Every option points somewhere,
  and every type must be reachable.
- promises: exactly 4 "keep the glow" promises: small, free, real-world acts of staying connected after
  tonight, under 8 words each (e.g. "A call every Sunday").
Warm, specific, kind. Nothing embarrassing, heavy or mean. No emoji."""


def _sorting_prompt(c: Context) -> str:
    lines = [
        f"Occasion: {c.occasion}",
        f"Group: {c.group}",
        f"Players: {c.participants or 'unknown (assume 4)'}",
        f"Remote: {'yes, they are in different places' if c.remote else 'no, together'}",
        f"Tone: {c.tone}",
    ]
    if c.notes:
        lines.append("Details: " + "; ".join(c.notes))
    return "Write one Lantern Sorting for this group.\n" + "\n".join(lines)


def repair_colours(draft: SortingDraft) -> None:
    """Colours are cosmetic: an unknown or repeated one is swapped for a free palette colour."""
    used: set[str] = set()
    free = [c for c in TYPE_PALETTE if c not in {t.colour for t in draft.types}]
    for t in draft.types:
        if t.colour not in TYPE_PALETTE or t.colour in used:
            t.colour = free.pop(0) if free else next(c for c in TYPE_PALETTE if c not in used)
        used.add(t.colour)


def _check_sorting(draft: SortingDraft) -> str | None:
    problems = sorting_problems(draft)
    return "; ".join(problems) if problems else None


def generate_sorting(context: Context) -> tuple[SortingExperience, Source]:
    draft = _ask_with_retry(_sorting_prompt(context), SortingDraft, SORTING_SYSTEM, check=_check_sorting)
    if draft is not None:
        repair_colours(draft)
        try:
            return SortingExperience(**draft.model_dump()), "ai"
        except ValueError:
            pass
    return FALLBACK_SORTING.model_copy(deep=True), "fallback"


def sorting_checks(s: SortingExperience, context: Context) -> list[Check]:
    """Deterministic feasibility, shown on the reveal. SortingExperience already enforces the rules."""
    weights_ok = not sorting_problems(s)
    minutes = context.duration_minutes or DEFAULT_MINUTES
    players = context.participants
    return [
        Check(label=f"{len(s.questions)} questions, {len(s.types)} lanterns", ok=weights_ok),
        Check(label="Taps only, no typing", ok=True),
        Check(label=f"About {min(minutes, 10 + 4 * (players or 4))} minutes", ok=True),
        Check(label="Phones only · costs nothing", ok=True),
        Check(label="Works across cities" if context.remote else "Works in one room", ok=True),
        Check(label=f"Made for {players} players" if players else "Made for 2–8 players", ok=True),
    ]


# ---------- scoring (deterministic) ----------


def shared_totals(s: SortingExperience, answers: list[int]) -> list[int]:
    totals = [0] * N_TYPES
    for qi, oi in enumerate(answers[: len(s.questions)]):
        for i, w in enumerate(s.questions[qi].options[oi].weights):
            totals[i] += w
    return totals


def top_two(s: SortingExperience, answers: list[int]) -> tuple[int, int]:
    """The two strongest types from the shared answers; ties go to the earlier type."""
    totals = shared_totals(s, answers)
    ranked = sorted(range(N_TYPES), key=lambda i: (-totals[i], i))
    return ranked[0], ranked[1]


def score(
    s: SortingExperience,
    answers: list[int],
    personal: PersonalQuestion | None = None,
    personal_answer: int | None = None,
) -> tuple[int, list[int]]:
    """Sum every weight. Tie-break: the personal question's weights, then the earlier type."""
    totals = shared_totals(s, answers)
    tie = [0] * N_TYPES
    if personal is not None and personal_answer is not None and 0 <= personal_answer < len(personal.options):
        tie = personal.options[personal_answer].weights
        totals = [a + b for a, b in zip(totals, tie)]
    best = max(totals)
    tied = [i for i in range(N_TYPES) if totals[i] == best]
    top_tie = max(tie[i] for i in tied)
    tied = [i for i in tied if tie[i] == top_tie]
    return tied[0], totals


def chosen_texts(s: SortingExperience, answers: list[int]) -> list[str]:
    return [s.questions[qi].options[oi].text for qi, oi in enumerate(answers[: len(s.questions)])]


def cited(s: SortingExperience, answers: list[int], type_index: int) -> list[str]:
    """A player's chosen options, the ones that pointed most at their type first."""
    picks = [(s.questions[qi].options[oi], qi) for qi, oi in enumerate(answers[: len(s.questions)])]
    picks.sort(key=lambda p: (-p[0].weights[type_index], p[1]))
    return [o.text for o, _ in picks]


# ---------- shared text helpers ----------

_STOP = set(
    "a an and are as at be but by for from have i in is it its me my of on or our so that the this to "
    "was we were what when where who with you your yours them they their just more most very much "
    "every always never really still some than then there these those into about".split()
)


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9' ]", " ", text.casefold())


def _keywords(text: str) -> set[str]:
    return {w.strip("'") for w in _norm(text).split() if len(w.strip("'")) >= 4 and w not in _STOP}


def mentions(text: str, option: str) -> bool:
    """Does `text` cite `option`: verbatim, or by one of its meaningful words?"""
    if " ".join(_norm(option).split()) in " ".join(_norm(text).split()):
        return True
    return bool(_keywords(option) & _keywords(text))


def short_host(host_name: str) -> str:
    return re.split(r",\s*|\s+[—–-]\s+", host_name)[0]


def _strip_the(name: str) -> str:
    return re.sub(r"^the\s+", "", name, flags=re.IGNORECASE)


def _lower_first(text: str) -> str:
    return text[:1].lower() + text[1:] if text[:2] != text[:2].upper() else text


def _ended(text: str) -> str:
    return text if text[-1:] in ".!?…" else text + "."


# ---------- the personal question (one AI call when the questions close) ----------

PERSONAL_SYSTEM = """You are {host}, hosting {group} celebrating {occasion} with a tap-only game called
The Lantern Sorting. Each player is caught between two lantern types. For EACH player write ONE short
personal question (under 18 words) that helps decide between their two types, built from what they
actually answered. It must be about their life or feelings, never trivia.
- 2 or 3 options, each at most 8 words.
- first_weight and second_weight (0-3) say how much each option points to their FIRST and SECOND type.
  At least one option must lean to the first type and one to the second.
- Use the player_id exactly as given. Warm, kind, no emoji."""


def _check_personal(players: list[tuple[str, str]]):
    ids = {pid for pid, _ in players}

    def check(d: PersonalDraft) -> str | None:
        seen: set[str] = set()
        for q in d.questions:
            if q.player_id not in ids or q.player_id in seen:
                continue
            seen.add(q.player_id)
            if not q.question or len(q.question.split()) > 24:
                return f"the question for {q.player_id} must be one short line"
            if not 2 <= len(q.options) <= 3:
                return f"the question for {q.player_id} needs 2 or 3 options"
            if any(len(o.text.split()) > 10 or not o.text for o in q.options):
                return f"options for {q.player_id} must be 1-8 words"
            if any(not (0 <= o.first_weight <= WEIGHT_MAX and 0 <= o.second_weight <= WEIGHT_MAX) for o in q.options):
                return f"weights for {q.player_id} must be 0-{WEIGHT_MAX}"
            if not any(o.first_weight > o.second_weight for o in q.options) or not any(
                o.second_weight > o.first_weight for o in q.options
            ):
                return f"for {q.player_id}, one option must lean to the first type and one to the second"
        if missing := ids - seen:
            return f"write exactly one question per player id, missing: {', '.join(sorted(missing))}"
        return None

    return check


def _personal(a: int, b: int, question: str, options: list[tuple[str, int, int]]) -> PersonalQuestion:
    def weights(wa: int, wb: int) -> list[int]:
        w = [0] * N_TYPES
        w[a], w[b] = wa, wb
        return w

    return PersonalQuestion(
        question=question,
        options=[PersonalOption(text=t, weights=weights(wa, wb)) for t, wa, wb in options],
        contrast=(a, b),
    )


def fallback_personal(s: SortingExperience, answers: list[int]) -> PersonalQuestion:
    """Templated from the player's own strongest answer and their two closest types."""
    a, b = top_two(s, answers)
    ta, tb = s.types[a], s.types[b]
    picks = cited(s, answers, a)
    lead = f"You chose “{picks[0]}”. " if picks else ""
    return _personal(
        a,
        b,
        f"{lead}Tonight, which is closer to you?",
        [(ta.name, WEIGHT_MAX, 0), (tb.name, 0, WEIGHT_MAX), ("Honestly, a bit of both", 1, 1)],
    )


def write_personal(
    s: SortingExperience, context: Context, players: list[tuple[str, str]], answers: dict[str, list[int]]
) -> tuple[dict[str, PersonalQuestion], Source]:
    """players: (player_id, name) in join order. One call for everyone."""
    pairs = {pid: top_two(s, answers.get(pid, [])) for pid, _ in players}
    blocks = []
    for pid, name in players:
        a, b = pairs[pid]
        chosen = "; ".join(
            f"{s.questions[qi].text} → {text}" for qi, text in enumerate(chosen_texts(s, answers.get(pid, [])))
        ) or "(no answers)"
        blocks.append(
            f"- player_id {pid}: {name}. FIRST type: {s.types[a].name} ({s.types[a].essence}). "
            f"SECOND type: {s.types[b].name} ({s.types[b].essence}). Their answers: {chosen}"
        )
    system = PERSONAL_SYSTEM.format(host=s.host_name, group=context.group, occasion=context.occasion)
    draft = _ask_with_retry("The players:\n" + "\n".join(blocks), PersonalDraft, system, check=_check_personal(players))
    if draft is None:
        return {pid: fallback_personal(s, answers.get(pid, [])) for pid, _ in players}, "fallback"
    out: dict[str, PersonalQuestion] = {}
    for q in draft.questions:
        if q.player_id in pairs and q.player_id not in out:
            a, b = pairs[q.player_id]
            out[q.player_id] = _personal(a, b, q.question, [(o.text, o.first_weight, o.second_weight) for o in q.options])
    return out, "ai"


# ---------- readings and "say it out loud" (one AI call for the sorting) ----------

READINGS_SYSTEM = """You are {host}, hosting {group} celebrating {occasion}. They are on a call together,
playing The Lantern Sorting, and each player has just been sorted into a lantern type (already decided:
never change it). For EACH player write:
- reading: exactly 2 short sentences (under 32 words in all) on why they are this lantern, quoting or
  clearly naming at least 2 of the answers they actually chose. Affectionate, never mocking.
- talk: ONE question for the whole group to answer out loud on the call, built from that player's
  answers, starting with their name (e.g. "Ravi, who did you mean by 'someone from years ago'?").
  Under 22 words. It should open a real conversation, not a yes or no.
Use the player_id exactly as given. No emoji."""

_TALK_FOLLOWS = {
    "pick": "Who or what were you thinking of?",
    "this_or_that": "Tell us why, and what that looks like for you.",
    "scale": "What's one thing you've never told us?",
}


def _check_readings(s: SortingExperience, players: list[tuple[str, str]], answers: dict[str, list[int]]):
    ids = {pid: name for pid, name in players}

    def check(d: ReadingsDraft) -> str | None:
        seen: set[str] = set()
        for r in d.readings:
            if r.player_id not in ids or r.player_id in seen:
                continue
            seen.add(r.player_id)
            name = ids[r.player_id]
            options = list(dict.fromkeys(chosen_texts(s, answers.get(r.player_id, []))))
            need = min(2, len(options))
            if sum(mentions(r.reading, o) for o in options) < need:
                return f"the reading for {name} must cite at least {need} of their chosen answers: {options}"
            if len(r.reading.split()) > 45:
                return f"the reading for {name} must be 2 short sentences"
            if name.casefold() not in r.talk.casefold() or "?" not in r.talk:
                return f"the talk question for {name} must address {name} by name and be a question"
        if missing := set(ids) - seen:
            return f"write exactly one reading per player id, missing: {', '.join(sorted(missing))}"
        return None

    return check


def fallback_reading(s: SortingExperience, name: str, answers: list[int], type_index: int) -> Reading:
    t = s.types[type_index]
    picks = cited(s, answers, type_index)
    essence = _ended(_lower_first(t.essence))
    who = re.sub(r"^The\s+", "the ", t.name)
    if len(picks) >= 2:
        reading = f"You chose “{picks[0]}” and “{picks[1]}”. That is {who} in you: {essence}"
    elif picks:
        reading = f"You chose “{picks[0]}”. That is {who} in you: {essence}"
    else:
        reading = f"Your lantern chose for you tonight. {_ended(t.essence)}"
    if picks:
        qi = next(i for i, txt in enumerate(chosen_texts(s, answers)) if txt == picks[0])
        talk = f"{name}, you chose “{picks[0]}”. {_TALK_FOLLOWS[s.questions[qi].kind]}"
    else:
        talk = f"{name}, what made this year yours? Tell us one moment."
    return Reading(reading=reading, talk=talk)


def write_readings(
    s: SortingExperience,
    context: Context,
    players: list[tuple[str, str]],
    answers: dict[str, list[int]],
    types: dict[str, int],
) -> tuple[dict[str, Reading], Source]:
    blocks = []
    for pid, name in players:
        t = s.types[types[pid]]
        chosen = "; ".join(
            f"{s.questions[qi].text} → “{text}”" for qi, text in enumerate(chosen_texts(s, answers.get(pid, [])))
        ) or "(no answers)"
        blocks.append(f"- player_id {pid}: {name}, sorted into {t.name} ({t.essence}). Their answers: {chosen}")
    system = READINGS_SYSTEM.format(host=s.host_name, group=context.group, occasion=context.occasion)
    draft = _ask_with_retry(
        "The players:\n" + "\n".join(blocks), ReadingsDraft, system, check=_check_readings(s, players, answers)
    )
    if draft is None:
        return {
            pid: fallback_reading(s, name, answers.get(pid, []), types[pid]) for pid, name in players
        }, "fallback"
    out: dict[str, Reading] = {}
    for r in draft.readings:
        if r.player_id in types and r.player_id not in out:
            out[r.player_id] = Reading(reading=r.reading, talk=r.talk)
    return out, "ai"


# ---------- the group's identity (one AI call at the finale) ----------

IDENTITY_SYSTEM = """You are {host}, closing the night for {group} celebrating {occasion}. They played The
Lantern Sorting on a call while apart. Give the group, together, an identity for their keepsake:
- name: 2 to 6 words (e.g. "The Long-Distance Hearth").
- lines: exactly 2 short lines (under 18 words each) on what they are together, drawing on their
  lantern types and the promises they made. Warm, specific, no emoji. Do not invent events."""

_COUNT = ("No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight")


def _check_identity(d: GroupIdentity) -> str | None:
    if not d.name or len(d.name.split()) > 8:
        return "the name must be 2 to 6 words"
    if len(d.lines) != 2:
        return "write exactly 2 lines"
    return None


def fallback_identity(s: SortingExperience, types: list[int], promises: int) -> GroupIdentity:
    counts = [types.count(i) for i in range(N_TYPES)]
    top = max(range(N_TYPES), key=lambda i: (counts[i], -i)) if types else 0
    colours = sum(1 for c in counts if c)
    n = len(types)
    count = _COUNT[n] if n < len(_COUNT) else str(n)
    top_name = _strip_the(s.types[top].name)
    first = (
        f"{count} lanterns in {_COUNT[colours].lower()} colours, with {top_name} light running through them all."
        if colours > 1
        else f"{count} lanterns, all {top_name}, burning the same colour from different cities."
    )
    second = (
        f"Apart on the map, one light on the call, and {_COUNT[promises].lower() if promises < len(_COUNT) else promises} promises to keep it lit."
        if promises
        else "Apart on the map, one light on the call."
    )
    return GroupIdentity(name=f"The {top_name} Constellation", lines=[first, second])


def write_identity(
    s: SortingExperience,
    context: Context,
    members: list[tuple[str, int]],
    promises: list[tuple[str, str, str]],
) -> tuple[GroupIdentity, Source]:
    """members: (name, type index). promises: (from name, to name, promise)."""
    lines = ["The lanterns:", *(f"- {n}: {s.types[t].name} ({s.types[t].essence})" for n, t in members)]
    if promises:
        lines += ["", "Their promises:", *(f"- {a} to {b}: {p}" for a, b, p in promises)]
    system = IDENTITY_SYSTEM.format(host=s.host_name, group=context.group, occasion=context.occasion)
    identity = _ask_with_retry("\n".join(lines), GroupIdentity, system, check=_check_identity)
    if identity is None:
        return fallback_identity(s, [t for _, t in members], len(promises)), "fallback"
    return identity, "ai"
