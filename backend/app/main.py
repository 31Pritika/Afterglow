from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402

from app import ai  # noqa: E402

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
