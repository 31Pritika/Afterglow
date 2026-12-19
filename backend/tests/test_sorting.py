"""The Lantern Sorting: set validation, deterministic scoring, the room flow and what may leak.
No network: the model is forced to fail or stubbed."""

import json

import pytest
from fastapi.testclient import TestClient

from app import ai, sorting, sorting_room
from app.main import app
from app.models import (
    Context,
    GroupIdentity,
    PersonalDraft,
    PersonalDraftItem,
    PersonalOptionDraft,
    ReadingDraftItem,
    ReadingsDraft,
    SortingDraft,
    SortingExperience,
    sorting_problems,
)
from app.store import store

client = TestClient(app)
SET = sorting.FALLBACK_SORTING
CTX = Context(occasion="New Year's Eve", group="family", participants=3, duration_minutes=40, remote=True)


@pytest.fixture
def offline(monkeypatch):
    calls: list[str] = []

    def fail(prompt, model_cls, system_prompt=None):
        calls.append(model_cls.__name__)
        raise ai.AIError("simulated provider outage")

    monkeypatch.setattr(ai, "ask_structured", fail)
    return calls


def stub(monkeypatch, replies: dict):
    """ask_structured returns replies[model name] (a list is consumed one reply per call)."""
    calls: list[str] = []

    def answer(prompt, model_cls, system_prompt=None):
        calls.append(model_cls.__name__)
        r = replies.get(model_cls.__name__)
        if isinstance(r, list):
            r = r.pop(0)
        if r is None:
            raise ai.AIError("no stub")
        return r

    monkeypatch.setattr(ai, "ask_structured", answer)
    return calls


def draft(**changes) -> SortingDraft:
    data = SET.model_dump()
    data.update(changes)
    return SortingDraft(**data)


# ---------- set validation ----------


def test_fallback_set_is_valid():
    assert sorting_problems(SET) == []
    assert len(SET.types) == 4 and len(SET.questions) == 4 and len(SET.promises) == 4
    assert {q.kind for q in SET.questions} == {"pick", "this_or_that", "scale"}


@pytest.mark.parametrize(
    "mutate, problem",
    [
        (lambda d: d["types"].pop(), "exactly 4 types"),
        (lambda d: d["questions"].pop(), "exactly 4 questions"),
        (lambda d: d["promises"].pop(), "exactly 4 promises"),
        (lambda d: d["questions"][0]["options"][0].update(weights=[4, 0, 0, 0]), "outside 0-3"),
        (lambda d: d["questions"][0]["options"][0].update(weights=[-1, 2, 0, 0]), "outside 0-3"),
        (lambda d: d["questions"][0]["options"][0].update(weights=[1, 0, 0]), "exactly 4 weights"),
        (lambda d: d["questions"][0]["options"][0].update(weights=[0, 0, 0, 0]), "points to no type"),
        (lambda d: d["questions"][1]["options"].append({"text": "Both", "weights": [1, 1, 0, 0]}), "this_or_that"),
        (lambda d: d["questions"][2]["options"].pop(), "scale"),
        (lambda d: [q.update(kind="pick") for q in d["questions"][1:3]] and None, "mix the question kinds"),
        (lambda d: d["questions"][0]["options"][0].update(text="one two three four five six seven eight nine ten eleven"), "longer than 8 words"),
        (lambda d: d["types"][1].update(name=d["types"][0]["name"]), "its own non-empty name"),
    ],
)
def test_validation_catches_broken_sets(mutate, problem):
    data = SET.model_dump()
    mutate(data)
    found = sorting_problems(SortingDraft(**data))
    assert any(problem in p for p in found), found


def test_mix_rule_needs_two_kinds():
    data = SET.model_dump()
    for q in data["questions"]:
        q["kind"] = "pick"
        while len(q["options"]) < 3:
            q["options"].append({"text": f"Another {len(q['options'])}", "weights": [1, 0, 0, 0]})
    assert any("mix the question kinds" in p for p in sorting_problems(SortingDraft(**data)))


def test_unreachable_type_is_rejected():
    data = SET.model_dump()
    for q in data["questions"]:
        for o in q["options"]:
            o["weights"][3] = 0
            if not any(o["weights"]):
                o["weights"][0] = 1
    assert any("can never be reached" in p for p in sorting_problems(SortingDraft(**data)))


def test_playable_set_refuses_bad_colours_and_repair_fixes_them():
    data = SET.model_dump()
    data["types"][0]["colour"] = "purple"
    data["types"][1]["colour"] = data["types"][2]["colour"]
    with pytest.raises(ValueError):
        SortingExperience(**data)
    d = SortingDraft(**data)
    sorting.repair_colours(d)
    colours = [t.colour for t in d.types]
    assert len(set(colours)) == 4 and "purple" not in colours
    SortingExperience(**d.model_dump())  # now playable


def test_invalid_ai_set_is_retried_once_then_falls_back(monkeypatch):
    broken = draft(promises=["Just one"])
    calls = stub(monkeypatch, {"SortingDraft": [broken, broken]})
    s, source = sorting.generate_sorting(CTX)
    assert calls == ["SortingDraft", "SortingDraft"]
    assert source == "fallback" and s.title == SET.title


def test_valid_ai_set_is_used(monkeypatch):
    good = draft(title="Lanterns Across the Map")
    stub(monkeypatch, {"SortingDraft": good})
    s, source = sorting.generate_sorting(CTX)
    assert source == "ai" and s.title == "Lanterns Across the Map"


def test_new_experiences_are_sortings(offline):
    pkg = client.post("/api/experiences", json={"context": CTX.model_dump()}).json()
    assert pkg["format"] == "sorting" and pkg["experience"] is None
    assert pkg["sorting"]["title"] == "The Lantern Sorting"
    assert "4 questions, 4 lanterns" in [c["label"] for c in pkg["checks"]]


# ---------- scoring ----------


def test_score_sums_weights():
    # weights [Hearth, Way, Firefly, Star]: option 0 everywhere → 3+3+1+3 Hearth
    t, totals = sorting.score(SET, [0, 0, 0, 0])
    assert totals == [10, 0, 4, 2] and t == 0
    t, totals = sorting.score(SET, [3, 1, 2, 3])
    assert totals == [1, 4, 3, 9] and t == 3


def test_tie_breaks_on_personal_question_then_stable_order():
    answers = [1, 1, 1, 1]  # [0,3,1,0]+[0,2,3,0]+[1,2,0,1]+[1,3,0,0] = [2,10,4,1]
    assert sorting.shared_totals(SET, answers) == [2, 10, 4, 1]
    # A personal option that adds 0 to Wayfinder and 3 to Firefly creates no tie → highest wins.
    q = sorting._personal(1, 2, "Q?", [("A", 3, 0), ("B", 0, 3), ("Both", 1, 1)])
    assert sorting.score(SET, answers, q, 0)[0] == 1
    # Firefly 4 + 6 = 10 ties Wayfinder 10: the personal question's weight decides it.
    q2 = sorting._personal(1, 2, "Q?", [("A", 0, 6), ("B", 0, 0)])
    t, totals = sorting.score(SET, answers, q2, 0)
    assert totals[1] == totals[2] == 10 and t == 2
    # Personal weights equal for both tied types → the earlier type wins.
    q3 = sorting._personal(1, 2, "Q?", [("A", 3, 9)])
    t, totals = sorting.score(SET, answers, q3, 0)  # [2, 13, 13, 1]
    assert totals[1] == totals[2] == 13 and t == 2  # Firefly's personal weight (9) is higher
    q4 = sorting._personal(0, 2, "Q?", [("A", 2, 2)])
    t, totals = sorting.score(SET, [2, 0, 0, 0], q4, 0)  # [9, 0, 9, 1]
    assert totals[0] == totals[2] and t == 0


def test_tie_without_personal_goes_to_the_earlier_type():
    # [0,0,3,0]+[3,0,0,1]+[1,0,3,0]+[3,0,1,0] = [7,0,7,1]: Hearthkeeper and Firefly tie
    answers = [2, 0, 0, 0]
    assert sorting.shared_totals(SET, answers) == [7, 0, 7, 1]
    assert sorting.score(SET, answers)[0] == 0
    assert sorting.top_two(SET, answers) == (0, 2)


def test_personal_question_breaks_that_tie():
    answers = [2, 0, 0, 0]
    q = sorting.fallback_personal(SET, answers)
    assert q.contrast == (0, 2)
    assert sorting.score(SET, answers, q, 1)[0] == 2  # "The Firefly"
    assert sorting.score(SET, answers, q, 0)[0] == 0
    assert sorting.score(SET, answers, q, 2)[0] == 0  # "a bit of both" ties again → earlier type


# ---------- the in-play AI steps ----------


def test_personal_ai_weights_map_onto_the_two_types(monkeypatch):
    players = [("p1", "Asha"), ("p2", "Ravi")]
    answers = {"p1": [0, 0, 0, 0], "p2": [3, 1, 2, 3]}
    item = lambda pid: PersonalDraftItem(player_id=pid, question="Which is closer tonight?", options=[
        PersonalOptionDraft(text="The kitchen", first_weight=3, second_weight=0),
        PersonalOptionDraft(text="The road", first_weight=0, second_weight=2),
    ])
    stub(monkeypatch, {"PersonalDraft": PersonalDraft(questions=[item("p1"), item("p2")])})
    out, source = sorting.write_personal(SET, CTX, players, answers)
    assert source == "ai"
    a, b = sorting.top_two(SET, answers["p1"])
    assert out["p1"].contrast == (a, b)
    assert out["p1"].options[0].weights[a] == 3 and out["p1"].options[1].weights[b] == 2
    assert sum(out["p1"].options[0].weights) == 3


def test_personal_that_does_not_contrast_is_retried(monkeypatch):
    flat = PersonalDraft(questions=[PersonalDraftItem(player_id="p1", question="Q?", options=[
        PersonalOptionDraft(text="A", first_weight=2, second_weight=0),
        PersonalOptionDraft(text="B", first_weight=3, second_weight=1),
    ])])
    calls = stub(monkeypatch, {"PersonalDraft": [flat, flat]})
    out, source = sorting.write_personal(SET, CTX, [("p1", "Asha")], {"p1": [0, 0, 0, 0]})
    assert calls == ["PersonalDraft", "PersonalDraft"] and source == "fallback"
    assert out["p1"].question.startswith("You chose “")


def test_reading_must_cite_answers_and_talk_must_name_the_player(monkeypatch):
    answers = {"p1": [0, 0, 0, 0]}
    vague = ReadingsDraft(readings=[ReadingDraftItem(player_id="p1", reading="You glow. Truly.", talk="Asha, why?")])
    unnamed = ReadingsDraft(readings=[ReadingDraftItem(
        player_id="p1", reading="Someone at home, always. The same as every year.", talk="Why that one?")])
    good = ReadingsDraft(readings=[ReadingDraftItem(
        player_id="p1",
        reading="You keep someone at home close, and you love the same tradition every year. Pure hearth.",
        talk="Asha, who is the someone at home you meant?",
    )])
    check = sorting._check_readings(SET, [("p1", "Asha")], answers)
    assert "cite" in check(vague)
    assert "by name" in check(unnamed)
    assert check(good) is None
    calls = stub(monkeypatch, {"ReadingsDraft": [vague, good]})
    out, source = sorting.write_readings(SET, CTX, [("p1", "Asha")], answers, {"p1": 0})
    assert calls == ["ReadingsDraft", "ReadingsDraft"] and source == "ai"
    assert out["p1"].talk.startswith("Asha")


def test_fallback_reading_uses_real_choices():
    r = sorting.fallback_reading(SET, "Mira", [3, 1, 2, 3], 3)
    assert "“A quiet place to think”" in r.reading or "“Someone from years ago”" in r.reading
    assert sum(sorting.mentions(r.reading, o) for o in sorting.chosen_texts(SET, [3, 1, 2, 3])) >= 2
    assert r.talk.startswith("Mira, ") and r.talk.endswith("?")


def test_identity_fallback_and_ai(monkeypatch):
    stub(monkeypatch, {"GroupIdentity": GroupIdentity(name="The Long-Distance Hearth", lines=["One.", "Two."])})
    ident, source = sorting.write_identity(SET, CTX, [("Asha", 0)], [("Asha", "Ravi", "A call")])
    assert source == "ai" and ident.name == "The Long-Distance Hearth"
    fb = sorting.fallback_identity(SET, [0, 0, 2], 3)
    assert fb.name == "The Hearthkeeper Constellation" and len(fb.lines) == 2 and "three promises" in fb.lines[1]


# ---------- the room ----------


def creds(c):
    return {"player_id": c["player_id"], "token": c["token"]}


def view(code, c):
    return client.get(f"/api/rooms/{code}", params=creds(c)).json()


def post(code, path, c, **body):
    return client.post(f"/api/rooms/{code}/{path}", json={**creds(c), **body})


def started(names=("Asha", "Ravi", "Mira")):
    pkg = client.post("/api/experiences", json={"context": CTX.model_dump()}).json()
    host = client.post("/api/rooms", json={"package_id": pkg["id"], "host_name": names[0]}).json()
    code = host["code"]
    players = {names[0]: host}
    for n in names[1:]:
        players[n] = client.post(f"/api/rooms/{code}/join", json={"name": n}).json()
    assert client.post(f"/api/rooms/{code}/start", json=creds(host)).status_code == 200
    return code, players


ANSWERS = {"Asha": [0, 0, 0, 0], "Ravi": [1, 1, 1, 1], "Mira": [3, 1, 2, 3]}


def answer_all(code, p, answers=ANSWERS):
    for name, opts in answers.items():
        for q, o in enumerate(opts):
            assert post(code, "answer", p[name], question=q, option=o).status_code == 200


def test_whole_sorting_flow_offline(offline):
    code, p = started()
    ids = {n: c["player_id"] for n, c in p.items()}
    v = view(code, p["Ravi"])
    assert v["format"] == "sorting" and v["sorting"]["step"] == "questions" and v["phase"] == "input"
    assert "weights" not in json.dumps(v)  # weights never leave the server

    # Questions: in order, live progress counts only, nobody else's choices.
    assert post(code, "answer", p["Ravi"], question=1, option=0).status_code == 409  # out of order
    assert post(code, "answer", p["Ravi"], question=0, option=9).status_code == 422
    assert post(code, "answer", p["Ravi"], question=0, option=1).status_code == 200
    assert post(code, "answer", p["Ravi"], question=0, option=1).status_code == 200  # same tap twice: fine
    assert post(code, "answer", p["Ravi"], question=0, option=2).status_code == 409  # no changing
    v = view(code, p["Mira"])
    assert v["sorting"]["progress"] == {ids["Ravi"]: 1}
    assert v["sorting"]["your_answers"] == []
    assert view(code, p["Ravi"])["sorting"]["your_answers"] == [1]
    for q, o in enumerate(ANSWERS["Ravi"][1:], 1):
        post(code, "answer", p["Ravi"], question=q, option=o)
    answer_all(code, p, {"Asha": ANSWERS["Asha"], "Mira": ANSWERS["Mira"]})

    # Personal question: everyone gets their own, contrasting their top two types.
    v = view(code, p["Mira"])
    assert v["sorting"]["step"] == "personal" and v["phase"] == "input"
    assert v["sorting"]["personal"]["question"].startswith("You chose “")
    assert v["sources"]["personal"] == "fallback"
    room = store.get_room(code)
    assert room.sort.personal[ids["Mira"]].contrast == sorting.top_two(SET, ANSWERS["Mira"])
    assert offline.count("PersonalDraft") == 2  # one call (+ one retry) for everyone

    # Predict: only after your own question; only for others; an empty guess is a skip.
    assert post(code, "predict", p["Asha"], guesses={}).status_code == 409
    for n in p:
        assert post(code, "personal", p[n], option=0).status_code == 200
    assert post(code, "predict", p["Asha"], guesses={ids["Asha"]: 0}).status_code == 422
    assert post(code, "predict", p["Asha"], guesses={ids["Ravi"]: 7}).status_code == 422
    expected = {
        n: sorting.score(SET, ANSWERS[n], room.sort.personal[ids[n]], 0)[0] for n in p
    }
    wrong = (expected["Asha"] + 1) % 4
    assert post(code, "predict", p["Ravi"], guesses={ids["Asha"]: expected["Asha"], ids["Mira"]: expected["Mira"]}).status_code == 200
    assert post(code, "predict", p["Mira"], guesses={ids["Asha"]: wrong}).status_code == 200
    v = view(code, p["Asha"])  # nothing about anyone's type before the sorting
    assert v["sorting"]["revealed"] == [] and v["sorting"]["reveal"] is None
    assert post(code, "predict", p["Asha"], guesses={}).status_code == 200  # skip; closes the step

    # Sorting: types are exactly the deterministic score; one player at a time.
    room = store.get_room(code)
    assert room.sort.types == {ids[n]: t for n, t in expected.items()}
    v = view(code, p["Mira"])
    card = v["sorting"]["reveal"]
    assert v["phase"] == "reveal" and card["name"] == "Asha" and card["index"] == 0 and card["total"] == 3
    assert card["type_index"] == expected["Asha"]
    assert card["predicted_right"] == [ids["Ravi"]] and card["guessed"] == 2
    assert card["talk"].startswith("Asha, ")
    assert [r["name"] for r in v["sorting"]["revealed"]] == ["Asha"]
    blob = json.dumps(v)
    assert room.sort.readings[ids["Ravi"]].reading not in blob  # later players stay hidden
    assert room.sort.readings[ids["Mira"]].talk not in blob
    assert post(code, "continue", p["Ravi"]).status_code == 403  # only the host moves on
    assert post(code, "continue", p["Asha"]).status_code == 200
    v = view(code, p["Mira"])
    assert v["sorting"]["reveal"]["name"] == "Ravi" and len(v["sorting"]["revealed"]) == 2
    post(code, "continue", p["Asha"])
    post(code, "continue", p["Asha"])

    # Keep the glow: one promise each, for someone else.
    v = view(code, p["Mira"])
    assert v["sorting"]["step"] == "glow" and len(v["sorting"]["revealed"]) == 3
    assert post(code, "promise", p["Mira"], promise=0, to=ids["Mira"]).status_code == 422
    assert post(code, "promise", p["Mira"], promise=9, to=ids["Asha"]).status_code == 422
    for giver, choice, to in [("Asha", 0, "Ravi"), ("Ravi", 1, "Mira"), ("Mira", 2, "Asha")]:
        assert post(code, "promise", p[giver], promise=choice, to=ids[to]).status_code == 200
    assert post(code, "promise", p["Mira"], promise=1, to=ids["Ravi"]).status_code == 409

    # Finale: identity, every name + type, every promise, guesses scored.
    v = view(code, p["Ravi"])
    f = v["sorting"]["finale"]
    assert v["phase"] == "finale" and f["identity_name"] and len(f["identity_lines"]) == 2
    assert [(m["name"], m["type_index"]) for m in f["members"]] == [(n, expected[n]) for n in p]
    assert [(x["from_name"], x["to_name"], x["text"]) for x in f["promises"]] == [
        ("Asha", "Ravi", SET.promises[0]), ("Ravi", "Mira", SET.promises[1]), ("Mira", "Asha", SET.promises[2]),
    ]
    assert [(g["name"], g["right"], g["total"]) for g in f["guessers"]] == [("Ravi", 2, 2), ("Mira", 0, 1)]
    assert client.get(f"/api/rooms/{code}/keepsake").json()["identity_name"] == f["identity_name"]


def test_keepsake_is_not_public_before_the_finale(offline):
    code, _ = started()
    assert client.get(f"/api/rooms/{code}/keepsake").status_code == 404


def test_each_sorting_step_is_written_once(offline):
    code, p = started(("Asha", "Ravi"))
    answer_all(code, p, {"Asha": ANSWERS["Asha"], "Ravi": ANSWERS["Ravi"]})
    room = store.get_room(code)
    before = room.sort.personal
    sorting_room.run_step(code, "personal")  # a stray repeat
    sorting_room.run_step(code, "readings")  # not due yet
    room = store.get_room(code)
    assert room.sort.personal == before and room.sort.readings == {}
    assert offline.count("PersonalDraft") == 2


def test_host_can_stop_waiting_on_the_questions(offline, monkeypatch):
    code, p = started()
    for q, o in enumerate(ANSWERS["Ravi"][:2]):
        post(code, "answer", p["Ravi"], question=q, option=o)
    assert post(code, "advance", p["Asha"]).status_code == 409  # too soon
    monkeypatch.setattr("app.rooms.SKIP_AFTER_SECONDS", 0)
    assert post(code, "advance", p["Ravi"]).status_code == 403
    assert post(code, "advance", p["Asha"]).status_code == 200
    v = view(code, p["Mira"])
    assert v["sorting"]["step"] == "personal" and v["sorting"]["personal"]  # even with no answers
    room = store.get_room(code)
    assert room.sort.personal[p["Mira"]["player_id"]].contrast == (0, 1)
