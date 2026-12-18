"""The ONE storage interface. In-memory now; a DynamoDB implementation can replace it later."""

from threading import Lock
from typing import Protocol

from app.models import ExperiencePackage


class Store(Protocol):
    def save_package(self, package: ExperiencePackage) -> ExperiencePackage: ...
    def get_package(self, package_id: str) -> ExperiencePackage | None: ...


class MemoryStore:
    def __init__(self) -> None:
        self._packages: dict[str, ExperiencePackage] = {}
        self._lock = Lock()

    def save_package(self, package: ExperiencePackage) -> ExperiencePackage:
        with self._lock:
            self._packages[package.id] = package.model_copy(deep=True)
        return package

    def get_package(self, package_id: str) -> ExperiencePackage | None:
        with self._lock:
            found = self._packages.get(package_id)
        return found.model_copy(deep=True) if found else None


store: Store = MemoryStore()
