"""Gather → decoy → reveal. No network: the model is forced to fail or stubbed."""

import json
import threading
import time

import pytest
from fastapi.testclient import TestClient

from app import ai, gameplay, rooms
from app.main import app
from app.models import Chronicle, Context, DecoyDraft, Finale, TwistDraft, TwistPrompt, TwistResolution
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
    package_id = client.post("/api/experiences", json={"context": ctx.model_dump(), "format": "story"}).json()["id"]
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

    # Host continues: the twist is written first (thinking), then opens; guests can't continue.
    assert client.post(f"/api/rooms/{code}/continue", json=creds(ravi)).status_code == 403
    res = client.post(f"/api/rooms/{code}/continue", json=creds(asha))
    assert res.status_code == 200 and res.json()["phase"] == "thinking" and res.json()["current_stage"]["kind"] == "twist"
    assert client.post(f"/api/rooms/{code}/continue", json=creds(asha)).status_code == 409

    play_twist_and_gifts(code, p)

    v = view(code, mira)
    assert v["phase"] == "finale"
    f = v["finale"]
    assert f["finale_name"] == "The 2027 Time Capsule" and f["players"] == ["Asha", "Ravi", "Mira"]
    assert len(f["highlights"]) == 3 and 2 <= len(f["story"]) <= 4 and f["headline"] and f["closing"]
    story = " ".join(f["story"])
    assert sum(n in story for n in MEMORIES) >= 2
    # gifts verbatim, one per giver, from → to the assigned receiver
    pairs = store.get_room(code).gift_pairs
    names = {c["player_id"]: n for n, c in p.items()}
    assert {(g["from_name"], g["to_name"], g["text"]) for g in f["gifts"]} == {
        (names[g], names[r], GIFTS[names[g]]) for g, r in pairs.items()
    }
    assert v["sources"] == {k: "fallback" for k in ("decoy", "chronicle", "twist", "resolution", "finale")}
    assert v["gift"] is None and v["twist"] is None


GIFTS = {
    "Asha": "In 2027 you will finally beat Dad at chess, and he will demand a rematch by video call.",
    "Ravi": "Next year the banana man will be behind YOU at the finish line.",
    "Mira": "Your laddoos will be perfect, and the smoke alarm will feel left out.",
}
TWIST_ANSWERS = {
    "Asha": "The page is about learning to be patient with each other.",
    "Ravi": "It was the year we all kept running, even in the rain.",
    "Mira": "Smoke means something was cooking, and we were all there.",
}


def play_twist_and_gifts(code, p):
    """From a room in twist "thinking" (already run inside TestClient) to the finale."""
    asha = p["Asha"]
    for name, c in p.items():
        v = view(code, c)
        assert v["phase"] == "input" and v["stage_index"] == 2
        t = v["twist"]
        assert t["title"] and t["event"] and t["your_prompt"].startswith(f"As {v['you']['role']['name']}")
        assert submit(code, c, "x" * 241).status_code == 422
    for name, c in p.items():
        assert submit(code, c, TWIST_ANSWERS[name]).status_code == 200
    v = view(code, p["Ravi"])
    assert v["phase"] == "reveal" and v["stage_index"] == 2
    tr = v["twist_reveal"]
    assert [a["name"] for a in tr["answers"]] == list(p)
    assert {a["text"] for a in tr["answers"]} == set(TWIST_ANSWERS.values())
    lines = " ".join(tr["lines"])
    assert all(n in lines for n in p)

    res = client.post(f"/api/rooms/{code}/continue", json=creds(asha))
    assert res.status_code == 200 and res.json()["phase"] == "input" and res.json()["stage_index"] == 3
    targets = {}
    for name, c in p.items():
        g = view(code, c)["gift"]
        assert g["name"] == "2027 prophecy" and g["target_id"] != c["player_id"]
        targets[c["player_id"]] = g["target_id"]
    assert sorted(targets.values()) == sorted(targets)  # a permutation: everyone receives one
    assert submit(code, p["Ravi"], "y" * 201).status_code == 422
    for name, c in p.items():
        assert submit(code, c, GIFTS[name]).status_code == 200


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
    assert sorted(steps, key=lambda s: s is None) == ["decoy", None]  # exactly one caller owns the step
    room = store.get_room(code)
    assert room.phase == "thinking" and len(room.submissions[0]) == 3

    generated = []
    monkeypatch.setattr(gameplay, "write_decoy", lambda r: (generated.append(1), ("A quiet invented night.", "ai"))[1])
    rooms.run_step(code, "decoy")
    rooms.run_step(code, "decoy")  # a stray second call is a no-op: the room has moved on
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


def to_twist(code, p):
    """Gather and vote (everyone spots the fake), then continue into the twist."""
    gather_all(code, p)
    entries = view(code, p["Asha"])["entries"]
    fake = next(e for e in entries if e["text"] not in MEMORIES.values())
    for c in p.values():
        submit(code, c, fake["id"])
    assert client.post(f"/api/rooms/{code}/continue", json=creds(next(iter(p.values())))).status_code == 200


@pytest.mark.parametrize("n", range(2, 9))
def test_gift_pairs_are_a_derangement(n):
    ids = [f"p{i}" for i in range(n)]
    for seed in ("ABC234", "ZZZZZZ", "Q7Q7Q7"):
        pairs = gameplay.derangement(ids, seed)
        assert sorted(pairs) == ids and sorted(pairs.values()) == ids  # everyone gives and receives once
        assert all(g != r for g, r in pairs.items())  # nobody draws themselves
        assert pairs == gameplay.derangement(ids, seed)  # deterministic
    if n == 2:
        assert gameplay.derangement(ids, "ABC234") == {"p0": "p1", "p1": "p0"}


def test_each_later_step_generates_exactly_once(offline, monkeypatch):
    code, p = started_room()
    gather_all(code, p)
    entries = view(code, p["Asha"])["entries"]
    fake = next(e for e in entries if e["text"] not in MEMORIES.values())
    for c in p.values():
        submit(code, c, fake["id"])

    counts = {"twist": 0, "resolve": 0, "finale": 0}

    def counted(key, real):
        def run(room):
            counts[key] += 1
            return real(room)
        return run

    monkeypatch.setattr(gameplay, "write_twist", counted("twist", gameplay.write_twist))
    monkeypatch.setattr(gameplay, "write_resolution", counted("resolve", gameplay.write_resolution))
    monkeypatch.setattr(gameplay, "write_finale", counted("finale", gameplay.write_finale))

    # Two Continue presses race: only one gets the twist step.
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
    steps, errors = [], []
    host = p["Asha"]

    def go():
        try:
            steps.append(rooms.continue_on(code, host["player_id"], host["token"])[1])
        except rooms.RoomError as exc:
            errors.append(exc.status)

    threads = [threading.Thread(target=go) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    monkeypatch.setattr(store, "get_room", real_get)
    assert steps == ["twist_setup"] and errors == [409]

    for _ in range(2):
        rooms.run_step(code, "twist_setup")
    assert counts["twist"] == 1 and store.get_room(code).phase == "input"
    rooms.run_step(code, "twist_resolve")  # not due: the room is taking answers
    assert counts["resolve"] == 0

    for name, c in p.items():
        rooms.submit(code, c["player_id"], c["token"], TWIST_ANSWERS[name])
    for _ in range(2):
        rooms.run_step(code, "twist_resolve")
    assert counts["resolve"] == 1 and store.get_room(code).phase == "reveal"
    rooms.continue_on(code, host["player_id"], host["token"])
    for name, c in p.items():
        rooms.submit(code, c["player_id"], c["token"], GIFTS[name])
    for _ in range(2):
        rooms.run_step(code, "finale")
    assert counts["finale"] == 1 and store.get_room(code).phase == "finale"


def test_no_twist_answers_gifts_or_pairs_leak_early(offline):
    code, p = started_room()
    to_twist(code, p)
    room = store.get_room(code)
    prompts = room.twist.prompts
    asha, ravi, mira = p["Asha"], p["Ravi"], p["Mira"]
    submit(code, asha, TWIST_ANSWERS["Asha"])
    submit(code, ravi, TWIST_ANSWERS["Ravi"])
    raw = json.dumps(view(code, mira))
    assert TWIST_ANSWERS["Asha"] not in raw and TWIST_ANSWERS["Ravi"] not in raw
    assert prompts[asha["player_id"]] not in raw and prompts[ravi["player_id"]] not in raw
    assert view(code, mira)["twist_reveal"] is None

    # Thinking after the last answer: still nothing (patch the step so it doesn't finish).
    room = store.get_room(code)
    room.submissions[2][mira["player_id"]] = TWIST_ANSWERS["Mira"]
    room.phase = "thinking"
    store.save_room(room)
    raw = json.dumps(view(code, mira))
    assert TWIST_ANSWERS["Asha"] not in raw and "twist_lines" not in raw
    rooms.run_step(code, "twist_resolve")

    client.post(f"/api/rooms/{code}/continue", json=creds(asha))
    submit(code, asha, GIFTS["Asha"])
    pairs = store.get_room(code).gift_pairs
    for name, c in p.items():
        v = view(code, c)
        raw = json.dumps(v)
        assert GIFTS["Asha"] not in raw or name == "Asha"
        others = [g for g in pairs if g != c["player_id"]]
        # only your own target is known; others' receivers appear only as players, never as a pairing
        assert v["gift"]["target_id"] == pairs[c["player_id"]]
        assert v["finale"] is None
        assert "gift_pairs" not in raw and all(f'"{g}": "' not in raw for g in others)


def test_twist_and_gift_skip_after_45s(offline):
    code, p = started_room()
    to_twist(code, p)
    host, guest = p["Asha"], p["Ravi"]
    adv = lambda: client.post(f"/api/rooms/{code}/advance", json=creds(host))  # noqa: E731
    submit(code, guest, TWIST_ANSWERS["Ravi"])
    assert adv().status_code == 409  # too early
    room = store.get_room(code)
    room.stage_started_at = time.time() - 46
    store.save_room(room)
    assert adv().status_code == 200
    v = view(code, host)
    assert v["phase"] == "reveal" and [a["name"] for a in v["twist_reveal"]["answers"]] == ["Ravi"]

    client.post(f"/api/rooms/{code}/continue", json=creds(host))
    submit(code, guest, GIFTS["Ravi"])
    room = store.get_room(code)
    room.stage_started_at = time.time() - 46
    store.save_room(room)
    assert adv().status_code == 200
    f = view(code, guest)["finale"]
    assert [g["text"] for g in f["gifts"]] == [GIFTS["Ravi"]]  # only the gift that was written


def test_twist_resolution_and_finale_ai_path_checked(monkeypatch):
    calls = []
    ids = {}

    def fake(prompt, model_cls, system_prompt=None):
        if model_cls not in (TwistDraft, TwistResolution, Finale):
            raise ai.AIError("offline")
        calls.append(model_cls.__name__)
        assert "In 2027" not in prompt  # gift texts never go to the model
        if model_cls is TwistDraft:
            prompts = [TwistPrompt(player_id=i, prompt=f"Question for {n}?") for n, i in ids.items()]
            if calls.count("TwistDraft") == 1:  # misses a player → rejected, retried
                return TwistDraft(twist_title="A turn", twist_event="Asha and Ravi met.", prompts=prompts[:1])
            return TwistDraft(twist_title="A turn", twist_event="Asha's ceiling fan and Ravi's banana were one.", prompts=prompts)
        if model_cls is TwistResolution:
            return TwistResolution(lines=["Asha saw patience.", "Ravi kept running.", "Mira found the smoke.", "The end."])
        return Finale(
            headline="One year, three lights",
            story=["Asha filmed a fan.", "Ravi chased a banana.", "Mira fed the alarm."],
            highlights=["The fan", "The banana", "The smoke"],
            closing="Goodnight.",
        )

    monkeypatch.setattr(ai, "ask_structured", fake)
    code, p = started_room()
    ids.update({n: c["player_id"] for n, c in p.items()})
    to_twist(code, p)
    v = view(code, p["Mira"])
    assert v["sources"]["twist"] == "ai" and v["twist"]["your_prompt"] == "Question for Mira?"
    assert calls.count("TwistDraft") == 2
    play_twist_and_gifts_ai(code, p)
    v = view(code, p["Mira"])
    assert v["sources"]["resolution"] == "ai" and v["sources"]["finale"] == "ai"
    assert v["finale"]["headline"] == "One year, three lights"


def play_twist_and_gifts_ai(code, p):
    for name, c in p.items():
        submit(code, c, TWIST_ANSWERS[name])
    client.post(f"/api/rooms/{code}/continue", json=creds(p["Asha"]))
    for name, c in p.items():
        submit(code, c, GIFTS[name])


def test_twist_check_needs_two_real_players_and_every_prompt(offline):
    code, p = started_room()
    gather_all(code, p)
    room = store.get_room(code)
    check = gameplay._check_twist(room)
    all_prompts = [TwistPrompt(player_id=c["player_id"], prompt="Q?") for c in p.values()]
    assert check(TwistDraft(twist_title="t", twist_event="Something vague happened.", prompts=all_prompts))
    assert check(TwistDraft(twist_title="t", twist_event="Asha and Ravi swapped years.", prompts=all_prompts[:2]))
    # one name plus another player's real detail (the laddoos) counts as two
    assert check(TwistDraft(twist_title="t", twist_event="Asha found the laddoos.", prompts=all_prompts)) is None
