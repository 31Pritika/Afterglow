"""Room rules: codes, joining, the stage phase machine and per-player views. State lives in store.py."""

import logging
import secrets
import time
from collections.abc import Callable

from app import gameplay
from app.models import (
    GIFT_MAX,
    SUBMISSION_MAX,
    AwardView,
    EntryView,
    ExperiencePackage,
    ExperienceView,
    FinaleView,
    GiftEntry,
    GiftView,
    TwistAnswer,
    TwistRevealView,
    TwistView,
    Player,
    PlayerView,
    PublicRoomView,
    RevealEntry,
    RevealView,
    Room,
    RoomView,
    Spark,
    StageTitle,
    YouView,
)
from app.store import VersionConflict, store

# No look-alikes: 0/O, 1/I/L are left out.
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6
MAX_PLAYERS = 8
MIN_PLAYERS_TO_START = 2
NAME_MAX = 24
SKIP_AFTER_SECONDS = 45  # the host may stop waiting for everyone after this long
SPARK_GAP_SECONDS = 1.0  # one spark per second per player
SPARK_SHOWN_SECONDS = 12  # how far back the view returns sparks
PLAYABLE_STAGES = (gameplay.GATHER, gameplay.DECOY, gameplay.TWIST, gameplay.GIFT)
# The AI step that runs once a stage's input closes. The twist also has a step before its input.
STEP_AFTER = {gameplay.GATHER: "decoy", gameplay.DECOY: "chronicle", gameplay.TWIST: "twist_resolve", gameplay.GIFT: "finale"}

log = logging.getLogger("afterglow.rooms")


class RoomError(Exception):
    """A rule was broken. status maps to the HTTP status; message is shown to players."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def new_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))


def normalize_code(code: str) -> str:
    return code.strip().upper()


def clean_name(name: str) -> str:
    cleaned = " ".join(name.split())[:NAME_MAX]
    if not cleaned:
        raise RoomError(422, "Tell us what to call you.")
    return cleaned


def create_room(package: ExperiencePackage, host_name: str) -> tuple[Room, Player]:
    host = Player(name=clean_name(host_name), role_index=0, is_host=True)
    for _ in range(20):
        room = Room(code=new_code(), package=package, players=[host])
        if store.create_room(room):
            return room, host
    raise RoomError(503, "Couldn't find a free room code. Please try again.")


def get_room(code: str) -> Room:
    room = store.get_room(normalize_code(code))
    if room is None:
        raise RoomError(404, "There's no room with that code.")
    return room


def mutate(code: str, change: Callable[[Room], None], attempts: int = 5) -> Room:
    """Read, apply `change`, save; retry when another request saved in between."""
    for _ in range(attempts):
        room = get_room(code)
        change(room)
        try:
            return store.save_room(room)
        except VersionConflict:
            continue
    raise RoomError(503, "The room is busy. Please try again.")


def authenticate(room: Room, player_id: str | None, token: str | None) -> Player | None:
    if not player_id or not token:
        return None
    for p in room.players:
        if p.id == player_id and secrets.compare_digest(p.token, token):
            return p
    return None


def join(code: str, name: str) -> Player:
    cleaned = clean_name(name)
    joined: list[Player] = []

    def add(room: Room) -> None:
        joined.clear()
        if room.phase != "lobby":
            raise RoomError(409, "This celebration has already begun.")
        if len(room.players) >= MAX_PLAYERS:
            raise RoomError(409, "This room is full — eight is the most it holds.")
        if any(p.name.casefold() == cleaned.casefold() for p in room.players):
            raise RoomError(409, f"Someone called {cleaned} is already here. Try a nickname?")
        roles = room.package.experience.roles if room.package.experience else []
        player = Player(name=cleaned, role_index=len(room.players) % len(roles) if roles else 0)
        room.players.append(player)
        joined.append(player)

    mutate(code, add)
    return joined[0]


def start(code: str, player_id: str | None, token: str | None) -> Room:
    def begin(room: Room) -> None:
        player = authenticate(room, player_id, token)
        if player is None or not player.is_host:
            raise RoomError(403, "Only the host can begin.")
        if room.phase != "lobby":
            raise RoomError(409, "This celebration has already begun.")
        if len(room.players) < MIN_PLAYERS_TO_START:
            raise RoomError(409, "Wait for at least one more person to join.")
        if room.package.format == "sorting":
            sorting_room.begin(room)
            return
        room.phase = "input"
        room.stage_index = 0
        room.stage_started_at = time.time()

    return mutate(code, begin)


# ——— Stages ———


def _require_player(room: Room, player_id: str | None, token: str | None) -> Player:
    player = authenticate(room, player_id, token)
    if player is None:
        raise RoomError(403, "We don't recognise you in this room. Try joining again.")
    return player


def _everyone_in(room: Room) -> bool:
    done = room.submissions.get(room.stage_index, {})
    return all(p.id in done for p in room.players)


def submit(code: str, player_id: str | None, token: str | None, value: str) -> tuple[Room, str | None]:
    """Record one player's answer. Returns the saved room and, if this submission completed the
    stage, the AI step the caller must now run (exactly one caller ever gets it)."""
    step: list[str] = []

    def record(room: Room) -> None:
        step.clear()
        player = _require_player(room, player_id, token)
        if room.phase != "input":
            raise RoomError(409, "This moment has passed — the host has moved on.")
        if room.stage_index not in PLAYABLE_STAGES:
            raise RoomError(409, "This stage isn't open yet.")
        done = room.submissions.setdefault(room.stage_index, {})
        if player.id in done:
            raise RoomError(409, "You've already answered this one.")
        if room.stage_index != gameplay.DECOY:
            limit = GIFT_MAX if room.stage_index == gameplay.GIFT else SUBMISSION_MAX
            text = " ".join(value.split())
            if not text:
                raise RoomError(422, "Write a few words first.")
            if len(text) > limit:
                raise RoomError(422, f"Keep it under {limit} characters.")
            done[player.id] = text
        else:
            entry = next((e for e in room.decoy_entries if e.id == value), None)
            if entry is None:
                raise RoomError(422, "That entry isn't one of the choices.")
            if entry.author_id == player.id:
                raise RoomError(422, "That one's yours — you can't vote for your own moment.")
            done[player.id] = entry.id
        if _everyone_in(room):
            room.phase = "thinking"
            step.append(STEP_AFTER[room.stage_index])

    room = mutate(code, record)  # the version guard: only the save that flips to "thinking" wins
    return room, (step[0] if step else None)


def advance(code: str, player_id: str | None, token: str | None) -> tuple[Room, str]:
    """Host stops waiting: allowed once someone has answered and SKIP_AFTER_SECONDS have passed."""
    step: list[str] = []

    def skip(room: Room) -> None:
        step.clear()
        player = _require_player(room, player_id, token)
        if not player.is_host:
            raise RoomError(403, "Only the host can move things along.")
        if room.package.format == "sorting":
            if _seconds_until_skip(room) > 0 and room.phase == "input":
                raise RoomError(409, "Give everyone a little longer.")
            sorting_room.skip(room, step)
            return
        if room.phase != "input" or room.stage_index not in PLAYABLE_STAGES:
            raise RoomError(409, "There's nothing to wait for right now.")
        if not room.submissions.get(room.stage_index):
            raise RoomError(409, "Wait for at least one answer first.")
        if _seconds_until_skip(room) > 0:
            raise RoomError(409, "Give everyone a little longer.")
        room.phase = "thinking"
        step.append(STEP_AFTER[room.stage_index])

    room = mutate(code, skip)
    return room, step[0]


def continue_on(code: str, player_id: str | None, token: str | None) -> tuple[Room, str | None]:
    """Host leaves a reveal. After the decoy the twist must be written first (one caller gets that
    step); after the twist the gift stage opens at once."""
    step: list[str] = []

    def onward(room: Room) -> None:
        step.clear()
        player = _require_player(room, player_id, token)
        if not player.is_host:
            raise RoomError(403, "Only the host can continue.")
        if room.package.format == "sorting":
            sorting_room.next_reveal(room)
            return
        if room.phase != "reveal" or room.stage_index >= gameplay.GIFT:
            raise RoomError(409, "We've already moved on.")
        room.stage_index += 1
        room.stage_started_at = time.time()
        if room.stage_index == gameplay.TWIST:
            room.phase = "thinking"
            step.append("twist_setup")
        else:
            room.phase = "input"

    room = mutate(code, onward)
    return room, (step[0] if step else None)


def spark(code: str, player_id: str | None, token: str | None) -> Spark:
    """A tap on the sky. Any phase; stored apart from the room so it never races a submit."""
    room = get_room(code)
    player = _require_player(room, player_id, token)
    sent = Spark(player_id=player.id, at=time.time())
    if not store.add_spark(room.code, sent, SPARK_GAP_SECONDS):
        raise RoomError(429, "One spark at a time.")
    return sent


def _seconds_until_skip(room: Room) -> float:
    started = room.stage_started_at or room.created_at
    return max(0.0, SKIP_AFTER_SECONDS - (time.time() - started))


# Each step: the stage it belongs to, and whether its output already exists (then it never runs again).
_STEP_GUARD: dict[str, tuple[int, Callable[[Room], bool]]] = {
    "decoy": (gameplay.GATHER, lambda r: bool(r.decoy_entries)),
    "chronicle": (gameplay.DECOY, lambda r: r.chronicle is not None),
    "twist_setup": (gameplay.TWIST, lambda r: r.twist is not None),
    "twist_resolve": (gameplay.TWIST, lambda r: r.twist is None or bool(r.twist_lines)),
    "finale": (gameplay.GIFT, lambda r: r.finale is not None),
}


def _due(room: Room, step: str) -> bool:
    stage, done = _STEP_GUARD[step]
    return room.phase == "thinking" and room.stage_index == stage and not done(room)


def _safely(step: str, write: Callable[[], tuple], fallback: Callable[[], object]) -> tuple:
    try:
        return write()
    except Exception:  # never leave a room stuck in "thinking"
        log.exception("%s step crashed; using fallback", step)
        return fallback(), "fallback"


def run_step(code: str, step: str) -> None:
    """The AI step for a room in "thinking". Writes content, then sets the next phase.

    Only called by the one request that flipped the room to "thinking". Content always arrives
    (AI or fallback), and the final save checks the step is still due, so a stray repeat is a no-op.
    """
    if step in ("personal", "readings", "identity"):
        sorting_room.run_step(code, step)
        return
    room = get_room(code)
    if not _due(room, step):
        return

    if step == "decoy":
        real = [t for _, _, t in gameplay.real_entries(room)]
        text, source = _safely(step, lambda: gameplay.write_decoy(room), lambda: gameplay.fallback_decoy(real))
        entries = gameplay.build_entries(room, text)

        def apply(r: Room) -> None:
            r.decoy_entries = entries
            r.sources["decoy"] = source
            r.stage_index = gameplay.DECOY
            r.phase = "input"
            r.stage_started_at = time.time()

    elif step == "chronicle":
        results = gameplay.tally(room)
        chronicle, source = _safely(
            step, lambda: gameplay.write_chronicle(room, results), lambda: gameplay.fallback_chronicle(room, results)
        )
        awards = gameplay.awards_for(results)

        def apply(r: Room) -> None:
            r.chronicle = chronicle
            r.awards = awards
            r.sources["chronicle"] = source
            r.phase = "reveal"

    elif step == "twist_setup":
        twist, source = _safely(step, lambda: gameplay.write_twist(room), lambda: gameplay.fallback_twist(room))

        def apply(r: Room) -> None:
            r.twist = twist
            r.sources["twist"] = source
            r.phase = "input"
            r.stage_started_at = time.time()

    elif step == "twist_resolve":
        lines, source = _safely(
            step, lambda: gameplay.write_resolution(room), lambda: gameplay.fallback_resolution(room).lines
        )
        pairs = gameplay.gift_pairs(room)

        def apply(r: Room) -> None:
            r.twist_lines = lines
            r.gift_pairs = pairs
            r.sources["resolution"] = source
            r.phase = "reveal"

    else:  # finale
        finale, source = _safely(step, lambda: gameplay.write_finale(room), lambda: gameplay.fallback_finale(room))

        def apply(r: Room) -> None:
            r.finale = finale
            r.sources["finale"] = source
            r.phase = "finale"

    def guarded(r: Room) -> None:
        if _due(r, step):
            apply(r)

    mutate(code, guarded)


def public_view(room: Room) -> PublicRoomView:
    x = room.package
    return PublicRoomView(
        code=room.code,
        title=x.title,
        tagline=x.tagline,
        premise=x.premise,
        host_name=x.host_name,
        joinable=room.phase == "lobby" and len(room.players) < MAX_PLAYERS,
        player_count=len(room.players),
    )


def _entries_view(room: Room, you: Player) -> list[EntryView]:
    return [EntryView(id=e.id, text=e.text, yours=e.author_id == you.id) for e in room.decoy_entries]


def _reveal_view(room: Room) -> RevealView | None:
    if room.chronicle is None:
        return None
    results = gameplay.tally(room)
    names = {p.id: p.name for p in room.players}
    host = gameplay.short_host(room)
    return RevealView(
        fake_id=results.fake_id,
        entries=[
            RevealEntry(
                id=e.id,
                text=e.text,
                author=host if e.author_id == gameplay.HOST_ID else names.get(e.author_id, "Someone"),
                is_fake=e.author_id == gameplay.HOST_ID,
                voters=[names[v] for v in results.votes[e.id] if v in names],
            )
            for e in room.decoy_entries
        ],
        spotted_by=[names[v] for v in results.spotted_by if v in names],
        awards=[
            AwardView(title=a.title, line=a.line, names=[names[i] for i in a.player_ids if i in names])
            for a in room.awards
        ],
        chronicle=room.chronicle,
    )


def _twist_view(room: Room, you: Player) -> TwistView | None:
    if room.twist is None or room.stage_index != gameplay.TWIST:
        return None
    t = room.twist
    return TwistView(title=t.title, event=t.event, your_prompt=t.prompts.get(you.id) or room.package.experience.stages[gameplay.TWIST].prompt)


def _twist_reveal_view(room: Room) -> TwistRevealView | None:
    if room.stage_index != gameplay.TWIST or room.phase != "reveal" or not room.twist_lines:
        return None
    return TwistRevealView(
        lines=room.twist_lines,
        answers=[TwistAnswer(player_id=pid, name=n, role=r, text=t) for pid, n, r, t in gameplay.twist_answers(room)],
    )


def _gift_view(room: Room, you: Player) -> GiftView | None:
    target = room.gift_pairs.get(you.id)
    if room.stage_index != gameplay.GIFT or room.phase == "finale" or target is None:
        return None
    names = {p.id: p.name for p in room.players}
    return GiftView(name=room.package.experience.gift_name, target_id=target, target_name=names.get(target, "someone"))


def _finale_view(room: Room) -> FinaleView | None:
    if room.phase != "finale" or room.finale is None:
        return None
    f = room.finale
    names = {p.id: p.name for p in room.players}
    written = room.submissions.get(gameplay.GIFT, {})
    gifts = [
        GiftEntry(from_id=g, from_name=names[g], to_id=r, to_name=names.get(r, "someone"), text=written[g])
        for g, r in room.gift_pairs.items()
        if g in written and g in names
    ]
    order = {p.id: i for i, p in enumerate(room.players)}
    gifts.sort(key=lambda e: order.get(e.from_id, 0))
    return FinaleView(
        finale_name=room.package.experience.finale_name,
        headline=f.headline,
        story=f.story,
        highlights=f.highlights,
        closing=f.closing,
        gifts=gifts,
        players=[p.name for p in room.players],
        created_at=room.created_at,
    )


def player_view(room: Room, you: Player) -> RoomView:
    x = room.package.experience
    roles = x.roles
    current = x.stages[room.stage_index] if 0 <= room.stage_index < len(x.stages) else None
    done = room.submissions.get(room.stage_index, {})
    on_decoy = room.stage_index == gameplay.DECOY
    # Authors (and which entry is the fake) exist only in the reveal; before it, entries are anonymous.
    revealed = on_decoy and room.phase == "reveal"
    can_skip = you.is_host and room.phase == "input" and room.stage_index in PLAYABLE_STAGES
    return RoomView(
        code=room.code,
        version=room.version,
        phase=room.phase,
        stage_index=room.stage_index,
        stage_started_at=room.stage_started_at,
        source=room.package.source,
        experience=ExperienceView(
            title=x.title,
            tagline=x.tagline,
            premise=x.premise,
            host_name=x.host_name,
            roles=roles,
            stages=[StageTitle(kind=s.kind, title=s.title) for s in x.stages],
            finale_name=x.finale_name,
        ),
        players=[
            PlayerView(id=p.id, name=p.name, role=roles[p.role_index].name, is_host=p.is_host)
            for p in room.players
        ],
        current_stage=current,
        you=YouView(
            id=you.id,
            name=you.name,
            role=roles[you.role_index],
            role_index=you.role_index,
            is_host=you.is_host,
        ),
        submitted=[p.id for p in room.players if p.id in done],
        your_submission=done.get(you.id),
        advance_in=round(_seconds_until_skip(room), 1) if can_skip else None,
        entries=_entries_view(room, you) if on_decoy and not revealed else None,
        reveal=_reveal_view(room) if revealed else None,
        sources=room.sources,
        sparks=store.get_sparks(room.code, time.time() - SPARK_SHOWN_SECONDS),
        gift_name=x.gift_name,
        twist=_twist_view(room, you),
        twist_reveal=_twist_reveal_view(room),
        gift=_gift_view(room, you),
        finale=_finale_view(room),
    )


def view_for(room: Room, player_id: str | None, token: str | None) -> RoomView | PublicRoomView:
    you = authenticate(room, player_id, token)
    if you is None:
        return public_view(room)
    if room.package.format == "sorting":
        return sorting_room.player_view(room, you)
    return player_view(room, you)


def keepsake(code: str):
    """The finished keepsake, public by room code so it can be shared. Sorting format only."""
    room = get_room(code)
    view = sorting_room.finale_view(room) if room.package.format == "sorting" else None
    if view is None:
        raise RoomError(404, "This keepsake isn't ready yet.")
    return view


from app import sorting_room  # noqa: E402  (sorting_room uses this module's helpers)
