"""Gather → decoy → reveal. No network: the model is forced to fail or stubbed."""

import json
import threading
import time

import pytest
from fastapi.testclient import TestClient

from app import ai, gameplay, rooms
from app.main import app
from app.models import Chronicle, Context, DecoyDraft
from app.store import store

client = TestClient(app)

MEMORIES = {
    "Asha": "Taught Dad to video call and he spent the first ten minutes filming his ceiling fan.",
    "Ravi": "Ran the Mumbai half marathon in the rain and finished right behind a man dressed as a banana.",
    "Mira": "Burnt the Diwali laddoos so badly the smoke alarm joined the celebration.",
}


@pytest.fixture
def offline(monkeypatch):
    calls: list[str] = []

    def fail(prompt, model_cls, system_prompt=None):
        calls.append(model_cls.__name__)
        raise ai.AIError("simulated provider outage")

    monkeypatch.setattr(ai, "ask_structured", fail)
    return calls


def creds(c):
    return {"player_id": c["player_id"], "token": c["token"]}


def view(code, c):
    return client.get(f"/api/rooms/{code}", params=creds(c)).json()


def submit(code, c, value):
    return client.post(f"/api/rooms/{code}/submit", json={**creds(c), "value": value})


def started_room(names=("Asha", "Ravi", "Mira")):
    ctx = Context(occasion="New Year's Eve", group="family", participants=4, duration_minutes=40, remote=True)
    package_id = client.post("/api/experiences", json={"context": ctx.model_dump()}).json()["id"]
    host = client.post("/api/rooms", json={"package_id": package_id, "host_name": names[0]}).json()
    code = host["code"]
    players = {names[0]: host}
    for name in names[1:]:
        players[name] = client.post(f"/api/rooms/{code}/join", json={"name": name}).json()
    assert client.post(f"/api/rooms/{code}/start", json=creds(host)).status_code == 200
    return code, players


def gather_all(code, players):
    for name, c in players.items():
        assert submit(code, c, MEMORIES[name]).status_code == 200


def test_full_flow_in_fallback_mode(offline):
    code, p = started_room()
    asha, ravi, mira = p["Asha"], p["Ravi"], p["Mira"]

    # Gather: others see THAT you submitted, never WHAT.
    assert submit(code, ravi, MEMORIES["Ravi"]).status_code == 200
    v = view(code, mira)
    assert v["phase"] == "input" and v["submitted"] == [ravi["player_id"]]
    assert MEMORIES["Ravi"] not in json.dumps(v)
    assert view(code, ravi)["your_submission"] == MEMORIES["Ravi"]
    assert submit(code, ravi, "again").status_code == 409  # one per stage

    submit(code, asha, MEMORIES["Asha"])
    submit(code, mira, MEMORIES["Mira"])  # last one: the background step runs inside TestClient

    # Decoy: 3 real + 1 fake, anonymous, yours marked.
    v = view(code, mira)
    assert v["phase"] == "input" and v["stage_index"] == 1 and v["current_stage"]["kind"] == "decoy"
    assert v["sources"] == {"decoy": "fallback"}
    entries = v["entries"]
    assert len(entries) == 4 and v["submitted"] == []
    assert {e["text"] for e in entries} >= set(MEMORIES.values())
    mine = [e for e in entries if e["yours"]]
    assert len(mine) == 1 and mine[0]["text"] == MEMORIES["Mira"]
    fake = next(e for e in entries if e["text"] not in MEMORIES.values())
    assert fake["text"] in gameplay.FALLBACK_DECOYS

    # Votes: Asha and Ravi find the fake; Mira is fooled by Ravi's real (banana) story.
    by_text = {e["text"]: e["id"] for e in entries}
    assert submit(code, mira, mine[0]["id"]).status_code == 422  # not your own
    submit(code, asha, fake["id"])
    submit(code, ravi, fake["id"])
    submit(code, mira, by_text[MEMORIES["Ravi"]])

    v = view(code, ravi)
    assert v["phase"] == "reveal" and v["entries"] is None
    r = v["reveal"]
    assert r["fake_id"] == fake["id"]
    assert r["spotted_by"] == ["Asha", "Ravi"]
    authors = {e["text"]: (e["author"], e["is_fake"]) for e in r["entries"]}
    assert authors[MEMORIES["Mira"]] == ("Mira", False)
    assert authors[fake["text"]] == ("Old Lamplighter Ines", True)
    awards = {a["title"]: a["names"] for a in r["awards"]}
    assert awards == {"Sharp eye": ["Asha", "Ravi"], "Too good to be true": ["Ravi"]}
    story = " ".join(r["chronicle"]["lines"])
    for name, memory in MEMORIES.items():
        assert name in story and memory in story
    assert fake["text"] not in story
    assert 1 <= len(r["chronicle"]["commentary"]) <= 2
    assert v["sources"] == {"decoy": "fallback", "chronicle": "fallback"}

    # Host continues to the twist (placeholder for now); guests can't.
    assert client.post(f"/api/rooms/{code}/continue", json=creds(ravi)).status_code == 403
    res = client.post(f"/api/rooms/{code}/continue", json=creds(asha))
    assert res.status_code == 200 and res.json()["current_stage"]["kind"] == "twist"
    assert client.post(f"/api/rooms/{code}/continue", json=creds(asha)).status_code == 409
    assert submit(code, ravi, "anything").status_code == 409  # twist opens in Phase 6


def test_no_authors_or_fake_leak_before_reveal(offline):
    code, p = started_room()
    gather_all(code, p)
    room = store.get_room(code)
    fake_id = next(e.id for e in room.decoy_entries if e.author_id == "host")
    # Inspect every player's view during the vote, then during "thinking" after it.
    for c in p.values():
        v = view(code, c)
        raw = json.dumps(v)
        assert '"author' not in raw and '"host"' not in raw and "is_fake" not in raw
        assert v["reveal"] is None
        entries = v["entries"]
        # entry ids are random tokens, never player ids
        assert not {e["id"] for e in entries} & {x["player_id"] for x in p.values()}
    store_room = store.get_room(code)
    store_room.phase = "thinking"
    store.save_room(store_room)
    for c in p.values():
        v = view(code, c)
        assert v["reveal"] is None and fake_id in {e["id"] for e in v["entries"]}
        assert "is_fake" not in json.dumps(v)


def test_cannot_vote_for_own_entry_or_bad_ids(offline):
    code, p = started_room()
    gather_all(code, p)
    entries = view(code, p["Ravi"])["entries"]
    own = next(e for e in entries if e["yours"])
    res = submit(code, p["Ravi"], own["id"])
    assert res.status_code == 422 and "yours" in res.json()["detail"]
    assert submit(code, p["Ravi"], "nope").status_code == 422
    assert submit(code, {"player_id": p["Ravi"]["player_id"], "token": "x"}, own["id"]).status_code == 403
    other = next(e for e in entries if not e["yours"])
    assert submit(code, p["Ravi"], other["id"]).status_code == 200


def test_gather_text_limits(offline):
    code, p = started_room()
    assert submit(code, p["Ravi"], "   ").status_code == 422
    assert submit(code, p["Ravi"], "x" * 241).status_code == 422
    assert submit(code, p["Ravi"], "  two   spaces  ").status_code == 200
    assert view(code, p["Ravi"])["your_submission"] == "two spaces"


def test_concurrent_last_two_submissions_generate_exactly_once(offline, monkeypatch):
    code, p = started_room()
    submit(code, p["Asha"], MEMORIES["Asha"])

    # Make both requests read the same version before either saves, so one MUST hit the conflict path.
    barrier = threading.Barrier(2)
    seen = threading.local()
    real_get = store.get_room

    def racing_get(c):
        room = real_get(c)
        if not getattr(seen, "done", False):
            seen.done = True
            barrier.wait(timeout=5)
        return room

    monkeypatch.setattr(store, "get_room", racing_get)
    steps: list[int | None] = []
    errors: list[Exception] = []

    def go(name):
        try:
            steps.append(rooms.submit(code, p[name]["player_id"], p[name]["token"], MEMORIES[name])[1])
        except Exception as exc:  # pragma: no cover - surfaced below
            errors.append(exc)

    threads = [threading.Thread(target=go, args=(n,)) for n in ("Ravi", "Mira")]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    monkeypatch.setattr(store, "get_room", real_get)

    assert not errors
    assert sorted(steps, key=lambda s: s is None) == [0, None]  # exactly one caller owns the step
    room = store.get_room(code)
    assert room.phase == "thinking" and len(room.submissions[0]) == 3

    generated = []
    monkeypatch.setattr(gameplay, "write_decoy", lambda r: (generated.append(1), ("A quiet invented night.", "ai"))[1])
    rooms.run_step(code, 0)
    rooms.run_step(code, 0)  # a stray second call is a no-op: the room has moved on
    assert generated == [1]
    assert store.get_room(code).phase == "input" and store.get_room(code).stage_index == 1


def test_host_can_stop_waiting_after_45s(offline):
    code, p = started_room()
    host, guest = p["Asha"], p["Ravi"]
    adv = lambda c: client.post(f"/api/rooms/{code}/advance", json=creds(c))  # noqa: E731
    assert view(code, host)["advance_in"] > 40 and view(code, guest)["advance_in"] is None
    assert adv(host).status_code == 409  # nobody has answered
    submit(code, guest, MEMORIES["Ravi"])
    assert adv(host).status_code == 409  # too early
    room = store.get_room(code)
    room.stage_started_at = time.time() - 46
    store.save_room(room)
    assert adv(guest).status_code == 403
    res = adv(host)
    assert res.status_code == 200
    v = view(code, guest)
    assert v["stage_index"] == 1 and len(v["entries"]) == 2  # Ravi's + the decoy
    # Asha didn't write anything, so nothing is hers; she can vote for either.
    assert not any(e["yours"] for e in view(code, host)["entries"])
    assert submit(code, host, MEMORIES["Asha"]).status_code == 422  # not an entry id


def test_ai_path_is_marked_ai_and_checked(monkeypatch):
    calls = []

    def fake(prompt, model_cls, system_prompt=None):
        if model_cls not in (DecoyDraft, Chronicle):
            raise ai.AIError("offline")  # the experience itself comes from the fallback
        calls.append(model_cls.__name__)
        if model_cls is DecoyDraft:
            return DecoyDraft(text="Found my old school diary and read it aloud to everyone on the call.")
        # first chronicle attempt forgets names → rejected by the check → retried
        if calls.count("Chronicle") == 1:
            return Chronicle(lines=["A year.", "It happened.", "The end."], commentary=["Well."])
        return Chronicle(
            lines=["Asha taught Dad to call.", "Ravi ran behind a banana.", "Mira's laddoos smoked.", "What a year."],
            commentary=["Only Asha saw me coming."],
        )

    monkeypatch.setattr(ai, "ask_structured", fake)
    code, p = started_room()
    gather_all(code, p)
    entries = view(code, p["Asha"])["entries"]
    fake_entry = next(e for e in entries if e["text"].startswith("Found my old school diary"))
    for c in p.values():
        assert submit(code, c, fake_entry["id"]).status_code == 200
    v = view(code, p["Asha"])
    assert v["sources"] == {"decoy": "ai", "chronicle": "ai"}
    assert v["reveal"]["chronicle"]["lines"][1] == "Ravi ran behind a banana."
    assert calls.count("Chronicle") == 2


def test_fallback_decoy_avoids_duplicates_and_matches_length():
    short = ["Snow.", "Cake.", "Cards."]
    picked = gameplay.fallback_decoy(short)
    assert picked in gameplay.FALLBACK_DECOYS
    shortest = sorted(gameplay.FALLBACK_DECOYS, key=len)[:3]
    assert picked in shortest
    taken = gameplay.FALLBACK_DECOYS[:15]
    assert gameplay.fallback_decoy(taken) == gameplay.FALLBACK_DECOYS[15]
