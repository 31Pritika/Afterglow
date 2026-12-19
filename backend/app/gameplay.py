"""Stage content: the decoy entry, the vote results and the chronicle.

The AI writes words only. Who spotted what, and every award, is computed here deterministically.
Each AI step: structured output → check → retry once → a fallback that still uses the real entries.
"""

import random
import re
from dataclasses import dataclass, field

from app.engine import _ask_with_retry
from app.models import (
    Award,
    Chronicle,
    DecoyDraft,
    DecoyEntry,
    Finale,
    Room,
    Source,
    Twist,
    TwistDraft,
    TwistResolution,
)

HOST_ID = "host"
GATHER, DECOY, TWIST, GIFT = 0, 1, 2, 3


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



# ---------- shared helpers for the later stages ----------

_STOP = set(
    "about after again always around because before being could every first found from going great "
    "having little never other really since still their there these thing those three through today "
    "together tonight under until using where which while would years".split()
)


def _detail(text: str, words: int = 9) -> str:
    """The first few words of an entry, for quoting inside a sentence."""
    parts = text.split()
    clipped = " ".join(parts[:words]).rstrip(" ,.;:!?")
    return clipped + ("…" if len(parts) > words else "")


def _distinct_words(text: str) -> set[str]:
    return {w for w in _norm(text).split() if len(w) >= 5 and w not in _STOP}


def _role_name(room: Room, player_id: str) -> str:
    roles = room.package.experience.roles
    p = next((p for p in room.players if p.id == player_id), None)
    return roles[p.role_index].name if p else "a guest"


def twist_answers(room: Room) -> list[tuple[str, str, str, str]]:
    """(player_id, name, role, text) for every twist answer, in join order."""
    texts = room.submissions.get(TWIST, {})
    return [(p.id, p.name, _role_name(room, p.id), texts[p.id]) for p in room.players if p.id in texts]


def _article(noun: str) -> str:
    return "an" if noun[:1].lower() in "aeiou" else "a"


# ---------- twist ----------

TWIST_SYSTEM = """You are {host}, hosting {group} celebrating {occasion}. Speak in that character's voice:
warm, a little theatrical, kind, never mean. No emoji.
The game now takes a turn. Write a surprise built ONLY from the real answers below:
- twist_title: 2 to 6 words.
- twist_event: 2 to 4 sentences, addressed to the players, that connects at least two of the real answers
  in an unexpected way. Use the players' names and their actual specific details. Do not invent new
  events about them, and nothing sad, embarrassing or mean.
- prompts: exactly one per player, using the player_id exactly as given. Each prompt is ONE question
  (under 25 words) that player answers in a line, seen through their own role. Every prompt differs."""

_TWIST_LENSES = [
    "what was that missing page really about? Answer in one line.",
    "what did the rest of us miss about this year? One line.",
    "what single word belongs on that page, and why?",
    "what should we carry from this year into the next?",
    "what is the secret this year was keeping?",
    "who deserves a thank-you you never gave? One line.",
    "what will we laugh about from this year, ten years on?",
    "what one small thing made this year better than it looked?",
]


def _check_twist(room: Room):
    entries = real_entries(room)
    ids = {p.id for p in room.players}

    def check(d: TwistDraft) -> str | None:
        missing = ids - {tp.player_id for tp in d.prompts if tp.prompt}
        if missing:
            return f"give exactly one prompt for each player id ({', '.join(sorted(ids))})"
        event = d.twist_event.casefold()
        words = _distinct_words(d.twist_event)
        referenced = [n for _, n, t in entries if n.casefold() in event or words & _distinct_words(t)]
        need = min(2, len(entries))
        if len(referenced) < need:
            return "the twist_event must use at least two players' names or real details"
        return None

    return check


def fallback_twist(room: Room) -> Twist:
    x = room.package.experience
    host = short_host(room)
    entries = real_entries(room)
    if len(entries) >= 2:
        (_, a, ta), (_, b, tb) = entries[0], entries[1]
        middle = f"Somewhere between {a}’s “{_detail(ta)}” and {b}’s “{_detail(tb)}”, the year left one page blank."
    elif entries:
        _, a, ta = entries[0]
        middle = f"Right after {a}’s “{_detail(ta)}”, the year left one page blank."
    else:
        middle = "Somewhere in the middle of it all, the year left one page blank."
    event = f"{host} has been reading your year again, and noticed something. {middle} Tonight, each of you fills it in from where you stand."
    prompts = {
        p.id: f"As {x.roles[p.role_index].name}: {_TWIST_LENSES[i % len(_TWIST_LENSES)]}"
        for i, p in enumerate(room.players)
    }
    return Twist(title="The Missing Page", event=event, prompts=prompts)


def write_twist(room: Room) -> tuple[Twist, Source]:
    x = room.package.experience
    roles = x.roles
    listing = "\n".join(f"- {name}: {text}" for _, name, text in real_entries(room))
    players = "\n".join(
        f"- player_id {p.id}: {p.name}, role {roles[p.role_index].name} ({roles[p.role_index].description})"
        for p in room.players
    )
    prompt = (
        f"The stage: {x.stages[TWIST].title}. {x.stages[TWIST].intro}\n\n"
        f"The real answers:\n{listing}\n\nThe players:\n{players}\n\nWrite the twist."
    )
    system = TWIST_SYSTEM.format(host=x.host_name, group=room.package.context.group, occasion=room.package.context.occasion)
    draft = _ask_with_retry(prompt, TwistDraft, system, check=_check_twist(room))
    if draft is None:
        return fallback_twist(room), "fallback"
    ids = {p.id for p in room.players}
    prompts: dict[str, str] = {}
    for tp in draft.prompts:
        if tp.player_id in ids and tp.player_id not in prompts:
            prompts[tp.player_id] = tp.prompt
    return Twist(title=draft.twist_title, event=draft.twist_event, prompts=prompts), "ai"


# ---------- twist resolution ----------

RESOLUTION_SYSTEM = """You are {host}, hosting {group} celebrating {occasion}. Speak in that character's voice:
warm, a little theatrical, kind, never mean. No emoji.
Resolve the twist using what each player answered:
- lines: 4 to 6 sentences, one per item, that close the twist as one short story.
- Use EVERY answering player's name and what they actually wrote. Do not invent new events about them."""


def _check_resolution(names: list[str]):
    def check(r: TwistResolution) -> str | None:
        story = " ".join(r.lines).casefold()
        missing = [n for n in names if n.casefold() not in story]
        if missing:
            return f"use every answering player's name, missing: {', '.join(missing)}"
        return None

    return check


def fallback_resolution(room: Room) -> TwistResolution:
    twist = room.twist
    lines = [f"{twist.title if twist else 'The twist'}: here is what you found."]
    for _, name, role, text in twist_answers(room):
        lines.append(f"{name}, our {role.removeprefix('The ').removeprefix('the ')}, saw it plainly: “{_ended(text)}”")
    lines.append("So the page is no longer blank. It is all of you, in your own hands.")
    return TwistResolution(lines=lines)


def write_resolution(room: Room) -> tuple[list[str], Source]:
    x = room.package.experience
    twist = room.twist
    answers = twist_answers(room)
    prompt = (
        f"The twist: {twist.title if twist else ''}. {twist.event if twist else ''}\n\n"
        "What each player answered:\n"
        + "\n".join(
            f"- {name} ({role}), asked “{twist.prompts.get(pid, '') if twist else ''}”: {text}"
            for pid, name, role, text in answers
        )
    )
    system = RESOLUTION_SYSTEM.format(host=x.host_name, group=room.package.context.group, occasion=room.package.context.occasion)
    out = _ask_with_retry(prompt, TwistResolution, system, check=_check_resolution([a[1] for a in answers]))
    if out is None:
        return fallback_resolution(room).lines, "fallback"
    return out.lines, "ai"


# ---------- gift pairs (deterministic) ----------


def derangement(ids: list[str], seed: str) -> dict[str, str]:
    """Shuffle once (seeded), then each gives to the next: one cycle, so nobody draws themselves."""
    order = list(ids)
    random.Random(seed).shuffle(order)
    n = len(order)
    if n < 2:
        return {}
    return {order[i]: order[(i + 1) % n] for i in range(n)}


def gift_pairs(room: Room) -> dict[str, str]:
    return derangement([p.id for p in room.players], room.code)


# ---------- finale ----------

FINALE_SYSTEM = """You are {host}, closing the night for {group} celebrating {occasion}. Speak in that
character's voice: warm, a little theatrical, kind. No emoji. This becomes a keepsake they will share.
- headline: 3 to 9 words.
- story: 3 or 4 sentences, one per item, using real details from the moments they shared, the vote and
  the twist answers. Use the players' names. Never invent new events about them.
- highlights: exactly 3 short lines (under 16 words), each echoing one real contribution.
- closing: one line to end the night."""


def _check_finale(names: list[str]):
    def check(f: Finale) -> str | None:
        story = " ".join(f.story).casefold()
        used = [n for n in names if n.casefold() in story]
        if len(used) < min(2, len(names)):
            return f"use the players' real names ({', '.join(names)}) in the story"
        return None

    return check


_COUNT = ("No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight")


def fallback_finale(room: Room) -> Finale:
    x = room.package.experience
    host = short_host(room)
    entries = real_entries(room)
    answers = twist_answers(room)
    count = _COUNT[len(entries)] if len(entries) < len(_COUNT) else str(len(entries))
    story: list[str] = []
    if len(entries) >= 2:
        (_, a, ta), (_, b, tb) = entries[0], entries[1]
        story.append(f"It began with {count.lower()} true moments, among them {a}’s “{_detail(ta)}” and {b}’s “{_detail(tb)}”.")
    elif entries:
        _, a, ta = entries[0]
        story.append(f"It began with {a}’s “{_detail(ta)}”.")
    else:
        story.append("It began with a room full of lanterns.")
    if room.decoy_entries:
        spotted = _names(room, tally(room).spotted_by)
        story.append(
            f"{join_names(spotted)} saw through {host}’s invented moment."
            if spotted
            else f"{host}’s invented moment fooled every one of you."
        )
    if answers:
        _, name, _, text = answers[0]
        story.append(f"When the year turned, {name} saw it plainly: “{_detail(text, 12)}”.")
    story.append(f"And before the night was out, each of you sent {_article(x.gift_name)} {x.gift_name} into someone else’s next year.")

    highlights: list[str] = []
    if room.decoy_entries and (spotted_ids := tally(room).spotted_by):
        highlights.append(f"Sharp eye: {join_names(_names(room, spotted_ids))}")
    for _, name, role, text in answers:
        highlights.append(f"{name}, {role}: “{_detail(text, 10)}”")
    for _, name, text in entries:
        highlights.append(f"{name}: “{_detail(text, 10)}”")
    while len(highlights) < 3:
        highlights.append("Every lantern lit, and every one of them true.")
    return Finale(
        headline=f"{count} lights, one year" if entries else x.title,
        story=story[:4],
        highlights=highlights[:3],
        closing="Keep this somewhere safe. Open it next year and see how much came true.",
    )


def write_finale(room: Room) -> tuple[Finale, Source]:
    """Gift texts are never sent to the model: they appear in the keepsake exactly as written."""
    x = room.package.experience
    entries = real_entries(room)
    lines = ["The moments they shared:", *(f"- {n}: {t}" for _, n, t in entries)]
    if room.decoy_entries:
        results = tally(room)
        lines += [
            "",
            f"The vote: {join_names(_names(room, results.spotted_by)) or 'nobody'} spotted the invented moment.",
        ]
        if results.most_suspected:
            lines.append(f"{join_names(_names(room, results.most_suspected))}'s real moment was mistaken for the fake.")
    if room.twist:
        lines += ["", f"The twist: {room.twist.title}. {room.twist.event}", "Their answers:"]
        lines += [f"- {n} ({r}): {t}" for _, n, r, t in twist_answers(room)]
    system = FINALE_SYSTEM.format(host=x.host_name, group=room.package.context.group, occasion=room.package.context.occasion)
    finale = _ask_with_retry("\n".join(lines), Finale, system, check=_check_finale([n for _, n, _ in entries]))
    if finale is None:
        return fallback_finale(room), "fallback"
    return finale, "ai"
