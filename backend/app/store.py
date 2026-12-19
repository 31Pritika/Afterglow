"""The ONE storage interface. In-memory now; a DynamoDB implementation can replace it later.

Rooms use optimistic concurrency: save_room only succeeds if the stored version still matches the
version the caller read (a DynamoDB conditional write later). Callers retry on VersionConflict.
"""

from collections import deque
from threading import Lock
from typing import Protocol

from app.models import ExperiencePackage, Room, Spark

SPARKS_KEPT = 30  # per room; sparks are ephemeral and never touch the room's version


class VersionConflict(Exception):
    """The room changed since it was read."""


class Store(Protocol):
    def save_package(self, package: ExperiencePackage) -> ExperiencePackage: ...
    def get_package(self, package_id: str) -> ExperiencePackage | None: ...
    def create_room(self, room: Room) -> bool: ...
    def get_room(self, code: str) -> Room | None: ...
    def save_room(self, room: Room) -> Room: ...
    def add_spark(self, code: str, spark: Spark, min_gap: float) -> bool: ...
    def get_sparks(self, code: str, since: float) -> list[Spark]: ...


class MemoryStore:
    def __init__(self) -> None:
        self._packages: dict[str, ExperiencePackage] = {}
        self._rooms: dict[str, Room] = {}
        self._sparks: dict[str, deque[Spark]] = {}
        self._lock = Lock()

    def save_package(self, package: ExperiencePackage) -> ExperiencePackage:
        with self._lock:
            self._packages[package.id] = package.model_copy(deep=True)
        return package

    def get_package(self, package_id: str) -> ExperiencePackage | None:
        with self._lock:
            found = self._packages.get(package_id)
        return found.model_copy(deep=True) if found else None

    def create_room(self, room: Room) -> bool:
        """Store a new room; False if the code is already taken."""
        with self._lock:
            if room.code in self._rooms:
                return False
            self._rooms[room.code] = room.model_copy(deep=True)
        return True

    def get_room(self, code: str) -> Room | None:
        with self._lock:
            found = self._rooms.get(code)
        return found.model_copy(deep=True) if found else None

    def save_room(self, room: Room) -> Room:
        """Save if the stored version equals room.version; the saved copy gets version + 1."""
        with self._lock:
            current = self._rooms.get(room.code)
            if current is None or current.version != room.version:
                raise VersionConflict(room.code)
            saved = room.model_copy(deep=True, update={"version": room.version + 1})
            self._rooms[room.code] = saved
        return saved.model_copy(deep=True)

    def add_spark(self, code: str, spark: Spark, min_gap: float) -> bool:
        """Keep the spark unless the same player sparked less than min_gap seconds ago."""
        with self._lock:
            kept = self._sparks.setdefault(code, deque(maxlen=SPARKS_KEPT))
            last = next((s for s in reversed(kept) if s.player_id == spark.player_id), None)
            if last is not None and spark.at - last.at < min_gap:
                return False
            kept.append(spark)
        return True

    def get_sparks(self, code: str, since: float) -> list[Spark]:
        with self._lock:
            return [s.model_copy() for s in self._sparks.get(code, ()) if s.at >= since]


store: Store = MemoryStore()
