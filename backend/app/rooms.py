"""Room rules: codes, joining, starting and per-player views. State lives in store.py."""

import secrets
import time
from collections.abc import Callable

from app.models import (
    ExperiencePackage,
    ExperienceView,
    Player,
    PlayerView,
    PublicRoomView,
    Room,
    RoomView,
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


def player_view(room: Room, you: Player) -> RoomView:
    x = room.package.experience
    roles = x.roles
    current = x.stages[room.stage_index] if 0 <= room.stage_index < len(x.stages) else None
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
    )


def view_for(room: Room, player_id: str | None, token: str | None) -> RoomView | PublicRoomView:
    you = authenticate(room, player_id, token)
    return player_view(room, you) if you else public_view(room)
