from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, HTTPException  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from app import ai, engine  # noqa: E402
from app.models import Context, ExperiencePackage, FollowUp, Source  # noqa: E402
from app.store import store  # noqa: E402

app = FastAPI(title="AFTERGLOW API")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "service": "afterglow"}


@app.get("/api/ai-check")
def ai_check():
    try:
        reply = ai.ask("Reply with one short, warm line greeting a winter festival. No emoji.")
    except ai.AIError as exc:
        return JSONResponse(
            status_code=503,
            content={"ok": False, "provider": ai.provider(), "error": str(exc)},
        )
    return {"ok": True, "provider": ai.provider(), "reply": reply}


class ContextRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ContextResponse(BaseModel):
    context: Context
    follow_up: FollowUp | None
    source: Source


class ExperienceRequest(BaseModel):
    context: Context


@app.post("/api/context")
def read_context(body: ContextRequest) -> ContextResponse:
    context, follow_up, source = engine.extract_context(body.text)
    return ContextResponse(context=context, follow_up=follow_up, source=source)


@app.post("/api/experiences")
def create_experience(body: ExperienceRequest) -> ExperiencePackage:
    return store.save_package(engine.build_package(body.context))


@app.get("/api/experiences/{package_id}")
def get_experience(package_id: str) -> ExperiencePackage:
    package = store.get_package(package_id)
    if package is None:
        raise HTTPException(status_code=404, detail="Experience not found")
    return package
