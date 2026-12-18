"""Stage content: the decoy entry, the vote results and the chronicle.

The AI writes words only. Who spotted what, and every award, is computed here deterministically.
Each AI step: structured output → check → retry once → a fallback that still uses the real entries.
"""

import random
import re
from dataclasses import dataclass, field

from app.engine import _ask_with_retry
from app.models import Award, Chronicle, DecoyDraft, DecoyEntry, Room, Source

HOST_ID = "host"
GATHER, DECOY = 0, 1


def short_host(room: Room) -> str:
    """"Old Lamplighter Ines, keeper of …" → "Old Lamplighter Ines" (matches the frontend)."""
    return re.split(r",\s*|\s+[—–-]\s+", room.package.experience.host_name)[0]


def real_entries(room: Room) -> list[tuple[str, str, str]]:
    """(player_id, name, text) for every gather submission, in join order."""
    texts = room.submissions.get(GATHER, {})
    return [(p.id, p.name, texts[p.id]) for p in room.players if p.id in texts]


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", text.casefold()).strip()


# ---------- decoy ----------

DECOY_SYSTEM = """You are {host}, the host of a festive party game for {group} celebrating {occasion}.
Each player privately answered this prompt: "{prompt}"
You will write ONE invented answer to hide among the real ones. Players will vote on which answer is fake,
so it must blend in perfectly:
- Match the real answers' voice, person (I/we), tense, length (about {words} words) and level of
  specific detail: the same kind of small concrete things (places, foods, objects, little mishaps).
- Plausible for this group and occasion. Something that could really have happened to one of them.
- Never offensive, sad or embarrassing. Nothing about illness, death, breakups, money trouble or
  anyone's body. No real brand-new facts about named people.
- Never copy or closely paraphrase a real answer, and never mention any player by name.
- Plain text, no quotes around it, no emoji."""

FALLBACK_DECOYS = [
    "The night the oven gave up halfway through dinner and we ate cereal by candlelight.",
    "Got lost driving to a wedding and ended up at the wrong reception for ten minutes.",
    "Finally learned to make my grandmother's dal and it actually tasted like hers.",
    "Spent a whole Sunday building a bookshelf that still leans slightly to the left.",
    "Caught the last train home by seconds, still holding a slice of cake.",
    "Our video call froze on the funniest face anyone has ever made and nobody let it go.",
    "Watched the first snow from the bus window and missed my stop on purpose.",
    "Ran my first 5k in the rain and the only spectator was a very confused dog.",
    "Found a forgotten birthday card from years ago tucked inside an old coat.",
    "Stayed up until 3am finishing a puzzle with one piece missing.",
    "Burned the rice so badly at the family lunch that it became the main topic of conversation.",
    "Planted tomatoes on the balcony and got exactly four, which we split like treasure.",
    "Took a pottery class and made a bowl that everyone politely calls a vase.",
    "The power cut out during the match and the whole street cheered at the same time.",
    "Sang the wrong lyrics at karaoke with total confidence and somehow got an encore.",
    "Booked a quiet weekend away and spent most of it laughing at a broken umbrella.",
]


def _check_decoy(real: list[str]):
    seen = {_norm(t) for t in real}

    def check(draft: DecoyDraft) -> str | None:
        if len(draft.text) < 8:
            return "the entry is empty or too short"
        if _norm(draft.text) in seen:
            return "the entry copies a real answer"
        return None

    return check


def fallback_decoy(real: list[str], rng: random.Random | None = None) -> str:
    """A believable festive memory from the pool, close in length to the real entries."""
    rng = rng or random.Random()
    taken = {_norm(t) for t in real}
    pool = [d for d in FALLBACK_DECOYS if _norm(d) not in taken]
    lengths = sorted(len(t) for t in real) or [80]
    target = lengths[len(lengths) // 2]
    pool.sort(key=lambda d: abs(len(d) - target))
    return rng.choice(pool[:3])


def write_decoy(room: Room) -> tuple[str, Source]:
    x = room.package.experience
    real = [text for _, _, text in real_entries(room)]
    words = round(sum(len(t.split()) for t in real) / max(1, len(real))) or 15
    system = DECOY_SYSTEM.format(
        host=x.host_name,
        group=room.package.context.group,
        occasion=room.package.context.occasion,
        prompt=x.stages[GATHER].prompt,
        words=words,
    )
    listing = "\n".join(f"- {t}" for t in real)
    draft = _ask_with_retry(
        f"The real answers:\n{listing}\n\nWrite the one invented answer.",
        DecoyDraft,
        system,
        check=_check_decoy(real),
    )
    if draft is None:
        return fallback_decoy(real), "fallback"
    return draft.text, "ai"


def build_entries(room: Room, decoy_text: str) -> list[DecoyEntry]:
    """Real entries + the decoy, shuffled, with fresh random ids that say nothing about authors."""
    entries = [DecoyEntry(text=text, author_id=pid) for pid, _, text in real_entries(room)]
    entries.append(DecoyEntry(text=decoy_text, author_id=HOST_ID))
    random.SystemRandom().shuffle(entries)
    return entries


# ---------- results (deterministic) ----------


@dataclass
class Results:
    fake_id: str
    spotted_by: list[str]  # player ids who found the fake
    votes: dict[str, list[str]] = field(default_factory=dict)  # entry id → voter ids
    most_suspected: list[str] = field(default_factory=list)  # authors of the real entry most voted fake
    most_votes: int = 0


def tally(room: Room) -> Results:
    fake = next(e for e in room.decoy_entries if e.author_id == HOST_ID)
    votes: dict[str, list[str]] = {e.id: [] for e in room.decoy_entries}
    for p in room.players:  # join order keeps the lists stable
        choice = room.submissions.get(DECOY, {}).get(p.id)
        if choice in votes:
            votes[choice].append(p.id)
    real_counts = {e.author_id: len(votes[e.id]) for e in room.decoy_entries if e.author_id != HOST_ID}
    top = max(real_counts.values(), default=0)
    return Results(
        fake_id=fake.id,
        spotted_by=votes[fake.id],
        votes=votes,
        most_suspected=[pid for pid, n in real_counts.items() if top and n == top],
        most_votes=top,
    )


def awards_for(results: Results) -> list[Award]:
    awards: list[Award] = []
    if results.spotted_by:
        awards.append(Award(
            title="Sharp eye",
            line="Saw straight through the moment that never happened.",
            player_ids=results.spotted_by,
        ))
    if results.most_suspected:
        n = results.most_votes
        count = ("one", "two", "three", "four", "five", "six", "seven")[n - 1] if n <= 7 else str(n)
        awards.append(Award(
            title="Too good to be true",
            line=f"A real moment so remarkable that {count} of you thought it was invented.",
            player_ids=results.most_suspected,
        ))
    return awards


# ---------- chronicle ----------

CHRONICLE_SYSTEM = """You are {host}, hosting {group} celebrating {occasion}. Speak in that character's voice:
warm, a little theatrical, kind, never mean. No emoji.
Write the chronicle of their year from the REAL answers below (never the invented one):
- lines: 4 to 6 sentences, one sentence per item, that weave the real answers into ONE short story.
  Use every player's name and their actual specific details. Do not invent new events about them.
- commentary: 1 or 2 short lines reacting to the vote: who spotted the fake, who was fooled, and
  whose real moment was so good it got mistaken for fiction. Playful, never mocking."""


def _names(room: Room, ids: list[str]) -> list[str]:
    by_id = {p.id: p.name for p in room.players}
    return [by_id[i] for i in ids if i in by_id]


def join_names(names: list[str]) -> str:
    if len(names) <= 1:
        return "".join(names)
    return ", ".join(names[:-1]) + " and " + names[-1]


def _check_chronicle(names: list[str]):
    def check(c: Chronicle) -> str | None:
        story = " ".join(c.lines).casefold()
        used = [n for n in names if n.casefold() in story]
        need = min(2, len(names))
        if len(used) < need:
            return f"use the players' real names ({', '.join(names)}) in the lines"
        return None

    return check


def _ended(text: str) -> str:
    return text if text[-1:] in ".!?…\"”'" else text + "."


_ENTRY_LINES = [
    "{name} remembers it like this: “{text}”",
    "For {name}, the year held this: “{text}”",
    "{name} kept this one close: “{text}”",
    "And {name} brought us this: “{text}”",
]


def fallback_chronicle(room: Room, results: Results) -> Chronicle:
    """Templated, but built only from the real entries and the real names."""
    lines = ["Gather close: this is the year as you gave it to me."]
    for i, (_, name, text) in enumerate(real_entries(room)):
        lines.append(_ENTRY_LINES[i % len(_ENTRY_LINES)].format(name=name, text=_ended(text)))
    lines.append("Every one of those was true, and together they are the year you shared.")

    spotted = _names(room, results.spotted_by)
    if not spotted:
        commentary = ["Not one of you caught my invention. I'll take that as a compliment."]
    elif len(spotted) == len(room.submissions.get(DECOY, {})):
        commentary = ["Every single one of you saw through me. I clearly need more practice."]
    else:
        commentary = [f"{join_names(spotted)} saw straight through me. The rest of you, I thank for your faith."]
    suspected = _names(room, results.most_suspected)
    if suspected:
        commentary.append(f"And {join_names(suspected)}: your true story sounded too good to be real.")
    return Chronicle(lines=lines, commentary=commentary)


def write_chronicle(room: Room, results: Results) -> tuple[Chronicle, Source]:
    x = room.package.experience
    entries = real_entries(room)
    fake = next(e for e in room.decoy_entries if e.id == results.fake_id)
    fooled = [v for entry_id, voters in results.votes.items() if entry_id != fake.id for v in voters]
    suspected = _names(room, results.most_suspected)
    vote_lines = [
        f"The invented answer was: {fake.text}",
        f"Spotted by: {join_names(_names(room, results.spotted_by)) or 'nobody'}",
        f"Fooled: {join_names(_names(room, fooled)) or 'nobody'}",
    ]
    if suspected:
        vote_lines.append(f"Real answer most voted as fake: {join_names(suspected)}'s ({results.most_votes} votes)")
    prompt = (
        "The real answers:\n"
        + "\n".join(f"- {name}: {text}" for _, name, text in entries)
        + "\n\nThe vote:\n"
        + "\n".join(vote_lines)
    )
    system = CHRONICLE_SYSTEM.format(
        host=x.host_name, group=room.package.context.group, occasion=room.package.context.occasion
    )
    chronicle = _ask_with_retry(prompt, Chronicle, system, check=_check_chronicle([n for _, n, _ in entries]))
    if chronicle is None:
        return fallback_chronicle(room, results), "fallback"
    return chronicle, "ai"
