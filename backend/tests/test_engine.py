"""Backend tests. No network: the model is always forced to fail or stubbed."""

import pytest
from fastapi.testclient import TestClient

from app import ai, engine
from app.main import app
from app.models import STAGE_ORDER, Context, ExperienceDraft, Role, StagePlan

client = TestClient(app)


@pytest.fixture
def ai_down(monkeypatch):
    calls = []

    def fail(prompt, model_cls, system_prompt=None):
        calls.append(model_cls.__name__)
        raise ai.AIError("simulated provider outage")

    monkeypatch.setattr(ai, "ask_structured", fail)
    return calls


def test_context_falls_back_to_rules_with_one_follow_up(ai_down):
    res = client.post("/api/context", json={"text": "New Year's Eve with my family, 4 of us in 3 cities"})
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "fallback"
    ctx = body["context"]
    assert ctx["occasion"] == "New Year's Eve"
    assert ctx["group"] == "family"
    assert ctx["participants"] == 4
    assert ctx["remote"] is True
    assert ctx["duration_minutes"] is None
    assert body["follow_up"]["field"] == "duration_minutes"
    assert body["follow_up"]["options"] == ["20 min", "40 min", "1 hour"]
    assert ai_down == ["Context", "Context"]  # tried, retried once, then fell back


def test_no_follow_up_when_duration_given(ai_down):
    body = client.post("/api/context", json={"text": "Christmas with 6 friends, 45 minutes"}).json()
    assert body["context"]["duration_minutes"] == 45
    assert body["follow_up"] is None


def test_experience_falls_back_and_is_saved(ai_down):
    ctx = Context(occasion="New Year's Eve", group="family", participants=4, duration_minutes=40, remote=True)
    res = client.post("/api/experiences", json={"context": ctx.model_dump(), "format": "story"})
    assert res.status_code == 200
    pkg = res.json()
    assert pkg["source"] == "fallback"
    assert pkg["experience"]["title"] == "The Year We Had"
    assert [s["kind"] for s in pkg["experience"]["stages"]] == list(STAGE_ORDER)
    assert pkg["minutes_per_stage"] == 10
    labels = [c["label"] for c in pkg["checks"]]
    assert "Fits in 40 minutes" in labels and "Works across cities" in labels
    assert ai_down == ["ExperienceDraft", "ExperienceDraft"]

    again = client.get(f"/api/experiences/{pkg['id']}")
    assert again.status_code == 200 and again.json() == pkg
    assert client.get("/api/experiences/nope").status_code == 404


def test_force_fallback_env_skips_the_model(monkeypatch):
    monkeypatch.setenv("AI_FORCE_FALLBACK", "1")
    body = client.post("/api/context", json={"text": "A snowy evening with my brothers"}).json()
    assert body["source"] == "fallback"


def _stage(kind):
    return StagePlan(kind=kind, title=f"{kind} title", intro="i", prompt="p", placeholder="x")


def test_retry_once_then_ai_succeeds(monkeypatch):
    prompts = []
    good = ExperienceDraft(
        title="T", tagline="t", premise="p", host_name="h", objective="o",
        roles=[Role(name=f"R{i}", description="d") for i in range(5)],
        stages=[_stage(k) for k in STAGE_ORDER], finale_name="F",
    )

    def flaky(prompt, model_cls, system_prompt=None):
        prompts.append(prompt)
        if len(prompts) == 1:
            raise ai.AIError("Output did not match ExperienceDraft: missing title")
        return good

    monkeypatch.setattr(ai, "ask_structured", flaky)
    draft, source = engine.generate_experience(Context(occasion="Diwali", group="friends"))
    assert source == "ai" and draft.title == "T"
    assert len(prompts) == 2 and "missing title" in prompts[1]


def test_feasibility_repairs_order_and_roles():
    draft = ExperienceDraft(
        title="Odd", tagline="t", premise="p", host_name="h", objective="o",
        roles=[Role(name="Only One", description="d")],
        stages=[_stage("gift"), _stage("gather"), _stage("gather"), _stage("twist")],  # no decoy
        finale_name="F",
    )
    ctx = Context(occasion="x", group="y", participants=6, duration_minutes=60)
    exp, checks, per_stage = engine.feasibility(draft, ctx)
    assert [s.kind for s in exp.stages] == list(STAGE_ORDER)
    assert exp.stages[0].title == "gather title"  # kept the AI's own stages
    assert exp.stages[1].title == engine.FALLBACK_EXPERIENCE.stages[1].title  # filled the gap
    assert len(exp.roles) == 6 and exp.roles[0].name == "Only One"
    assert per_stage == 15
    assert any(c.label == "Made for 6 players" for c in checks)
