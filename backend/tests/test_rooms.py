"""Room tests: permissions, capacity, names and the per-player view. No network."""

import json

import pytest
from fastapi.testclient import TestClient

from app import ai, rooms
from app.main import app
from app.models import Context, Room
from app.store import VersionConflict, store

client = TestClient(app)


@pytest.fixture
def package_id(monkeypatch):
    def fail(prompt, model_cls, system_prompt=None):
        raise ai.AIError("offline")

    monkeypatch.setattr(ai, "ask_structured", fail)
    ctx = Context(occasion="New Year's Eve", group="family", participants=4, duration_minutes=40, remote=True)
    return client.post("/api/experiences", json={"context": ctx.model_dump()}).json()["id"]


def open_room(package_id, host="Asha"):
    res = client.post("/api/rooms", json={"package_id": package_id, "host_name": host})
    assert res.status_code == 200
    return res.json()


def join(code, name):
    return client.post(f"/api/rooms/{code}/join", json={"name": name})


def view(code, creds=None):
    params = {"player_id": creds["player_id"], "token": creds["token"]} if creds else {}
    return client.get(f"/api/rooms/{code}", params=params).json()


def start(code, creds):
    return client.post(f"/api/rooms/{code}/start", json={"player_id": creds["player_id"], "token": creds["token"]})


def test_room_code_alphabet():
    for _ in range(200):
        code = rooms.new_code()
        assert len(code) == 6
        assert not set(code) & set("0O1IL")


def test_create_and_join_assigns_roles_in_order(package_id):
    host = open_room(package_id)
    code = host["code"]
    ravi = join(code, "Ravi").json()
    mira = join(code, "Mira").json()
    v = view(code, mira)
    roles = [r["name"] for r in v["experience"]["roles"]]
    assert [(p["name"], p["role"], p["is_host"]) for p in v["players"]] == [
        ("Asha", roles[0], True),
        ("Ravi", roles[1], False),
        ("Mira", roles[2], False),
    ]
    assert v["you"]["id"] == mira["player_id"] and v["you"]["role_index"] == 2
    assert v["phase"] == "lobby" and v["stage_index"] == -1 and v["current_stage"] is None
    assert view(code, ravi)["you"]["is_host"] is False
    assert view(code.lower(), host)["you"]["is_host"] is True  # codes are case-insensitive


def test_start_permissions(package_id):
    host = open_room(package_id)
    code = host["code"]
    assert start(code, host).status_code == 409  # alone
    guest = join(code, "Ravi").json()
    assert start(code, guest).status_code == 403
    assert start(code, {"player_id": host["player_id"], "token": "wrong"}).status_code == 403
    res = start(code, host)
    assert res.status_code == 200
    body = res.json()
    assert body["phase"] == "input" and body["stage_index"] == 0
    assert body["current_stage"]["kind"] == "gather"
    assert view(code, guest)["current_stage"]["title"] == body["current_stage"]["title"]
    assert start(code, host).status_code == 409  # already begun
    late = join(code, "Mira")
    assert late.status_code == 409 and "begun" in late.json()["detail"]


def test_max_eight_players(package_id):
    code = open_room(package_id)["code"]
    for i in range(7):
        assert join(code, f"Guest {i}").status_code == 200
    res = join(code, "One Too Many")
    assert res.status_code == 409 and "full" in res.json()["detail"]
    assert view(code)["joinable"] is False


def test_duplicate_names_rejected_politely(package_id):
    code = open_room(package_id)["code"]
    res = join(code, "  asha ")
    assert res.status_code == 409
    assert "already here" in res.json()["detail"]
    assert join(code, "Asha 2").status_code == 200


def test_view_never_leaks_tokens(package_id):
    host = open_room(package_id)
    code = host["code"]
    guests = [join(code, n).json() for n in ("Ravi", "Mira")]
    everyone = [host, *guests]
    for creds in everyone:
        raw = json.dumps(view(code, creds))
        assert '"token"' not in raw
        for other in everyone:
            assert other["token"] not in raw
    started = json.dumps(start(code, host).json())
    assert all(c["token"] not in started for c in everyone)


def test_unknown_credentials_get_public_view(package_id):
    host = open_room(package_id)
    code = host["code"]
    for creds in (None, {"player_id": host["player_id"], "token": "nope"}, {"player_id": "x", "token": host["token"]}):
        v = view(code, creds)
        assert v["kind"] == "public"
        assert v["title"] == "The Year We Had" and v["joinable"] is True
        assert "players" not in v and "you" not in v
    assert client.get("/api/rooms/ZZZZZZ").status_code == 404


def test_store_rejects_stale_version(package_id):
    room = Room(code="TESTAB", package=store.get_package(package_id))
    assert store.create_room(room)
    assert not store.create_room(room)
    first = store.get_room("TESTAB")
    second = store.get_room("TESTAB")
    first.phase = "input"
    saved = store.save_room(first)
    assert saved.version == 1
    with pytest.raises(VersionConflict):
        store.save_room(second)
