"""Room rules: codes, joining, the stage phase machine and per-player views. State lives in store.py."""

import logging
import secrets
import time
from collections.abc import Callable

from app import gameplay
from app.models import (
    SUBMISSION_MAX,
    AwardView,
    EntryView,
    ExperiencePackage,
    ExperienceView,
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
PLAYABLE_STAGES = (gameplay.GATHER, gameplay.DECOY)  # Phase 6 adds twist and gift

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
        roles = room.package.experience.roles
        player = Player(name=cleaned, role_index=len(room.players) % len(roles))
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


def submit(code: str, player_id: str | None, token: str | None, value: str) -> tuple[Room, int | None]:
    """Record one player's answer. Returns the saved room and, if this submission completed the
    stage, the stage index whose AI step the caller must now run (exactly one caller ever gets it)."""
    step: list[int] = []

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
        if room.stage_index == gameplay.GATHER:
            text = " ".join(value.split())
            if not text:
                raise RoomError(422, "Write a few words first.")
            if len(text) > SUBMISSION_MAX:
                raise RoomError(422, f"Keep it under {SUBMISSION_MAX} characters.")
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
            step.append(room.stage_index)

    room = mutate(code, record)  # the version guard: only the save that flips to "thinking" wins
    return room, (step[0] if step else None)


def advance(code: str, player_id: str | None, token: str | None) -> tuple[Room, int]:
    """Host stops waiting: allowed once someone has answered and SKIP_AFTER_SECONDS have passed."""
    step: list[int] = []

    def skip(room: Room) -> None:
        step.clear()
        player = _require_player(room, player_id, token)
        if not player.is_host:
            raise RoomError(403, "Only the host can move things along.")
        if room.phase != "input" or room.stage_index not in PLAYABLE_STAGES:
            raise RoomError(409, "There's nothing to wait for right now.")
        if not room.submissions.get(room.stage_index):
            raise RoomError(409, "Wait for at least one answer first.")
        if _seconds_until_skip(room) > 0:
            raise RoomError(409, "Give everyone a little longer.")
        room.phase = "thinking"
        step.append(room.stage_index)

    room = mutate(code, skip)
    return room, step[0]


def continue_on(code: str, player_id: str | None, token: str | None) -> Room:
    """Host leaves the reveal for the next stage."""

    def onward(room: Room) -> None:
        player = _require_player(room, player_id, token)
        if not player.is_host:
            raise RoomError(403, "Only the host can continue.")
        if room.phase != "reveal":
            raise RoomError(409, "We've already moved on.")
        room.stage_index += 1
        room.phase = "input"
        room.stage_started_at = time.time()

    return mutate(code, onward)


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


def run_step(code: str, stage_index: int) -> None:
    """The AI step after a stage closes. Writes content, then sets the next phase.

    Only called by the one request that flipped the room to "thinking". Content always arrives
    (AI or fallback), and the final save checks the room is still where we left it.
    """
    room = get_room(code)
    if room.phase != "thinking" or room.stage_index != stage_index:
        return

    if stage_index == gameplay.GATHER:
        try:
            text, source = gameplay.write_decoy(room)
        except Exception:  # never leave a room stuck in "thinking"
            log.exception("decoy step crashed; using fallback")
            text, source = gameplay.fallback_decoy([t for _, _, t in gameplay.real_entries(room)]), "fallback"
        entries = gameplay.build_entries(room, text)

        def open_vote(r: Room) -> None:
            if r.phase != "thinking" or r.stage_index != stage_index:
                return
            r.decoy_entries = entries
            r.sources["decoy"] = source
            r.stage_index = gameplay.DECOY
            r.phase = "input"
            r.stage_started_at = time.time()

        mutate(code, open_vote)
        return

    if stage_index == gameplay.DECOY:
        results = gameplay.tally(room)
        try:
            chronicle, source = gameplay.write_chronicle(room, results)
        except Exception:
            log.exception("chronicle step crashed; using fallback")
            chronicle, source = gameplay.fallback_chronicle(room, results), "fallback"
        awards = gameplay.awards_for(results)

        def open_reveal(r: Room) -> None:
            if r.phase != "thinking" or r.stage_index != stage_index:
                return
            r.chronicle = chronicle
            r.awards = awards
            r.sources["chronicle"] = source
            r.phase = "reveal"

        mutate(code, open_reveal)


def public_view(room: Room) -> PublicRoomView:
    x = room.package.experience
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
    )


def view_for(room: Room, player_id: str | None, token: str | None) -> RoomView | PublicRoomView:
    you = authenticate(room, player_id, token)
    return player_view(room, you) if you else public_view(room)
