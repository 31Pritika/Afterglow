from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI  # noqa: E402

app = FastAPI(title="AFTERGLOW API")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "service": "afterglow"}
