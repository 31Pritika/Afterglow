from dotenv import load_dotenv

load_dotenv()

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from app import ai, engine, rooms, sorting_room  # noqa: E402
from app.models import (  # noqa: E402
    Context,
    ExperiencePackage,
    Format,
    FollowUp,
    PublicRoomView,
    RoomView,
    SortFinaleView,
    Source,
    Spark,
)
from app.store import store  # noqa: E402

app = FastAPI(title="AFTERGLOW API")


@app.exception_handler(rooms.RoomError)
def room_error(_: Request, exc: rooms.RoomError) -> JSONResponse:
    return JSONResponse(status_code=exc.status, content={"detail": exc.message})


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
    format: Format = "sorting"  # every new experience is a Lantern Sorting; "story" is kept for tests


@app.post("/api/context")
def read_context(body: ContextRequest) -> ContextResponse:
    context, follow_up, source = engine.extract_context(body.text)
    return ContextResponse(context=context, follow_up=follow_up, source=source)


@app.post("/api/experiences")
def create_experience(body: ExperienceRequest) -> ExperiencePackage:
    return store.save_package(engine.build_package(body.context, body.format))


@app.get("/api/experiences/{package_id}")
def get_experience(package_id: str) -> ExperiencePackage:
    package = store.get_package(package_id)
    if package is None:
        raise HTTPException(status_code=404, detail="Experience not found")
    return package


# ——— Rooms ———


class CreateRoomRequest(BaseModel):
    package_id: str
    host_name: str = Field(min_length=1, max_length=40)


class JoinRequest(BaseModel):
    name: str = Field(min_length=1, max_length=40)


class Credentials(BaseModel):
    player_id: str
    token: str


class Joined(BaseModel):
    player_id: str
    token: str


class RoomCreated(Joined):
    code: str


@app.post("/api/rooms")
def create_room(body: CreateRoomRequest) -> RoomCreated:
    package = store.get_package(body.package_id)
    if package is None:
        raise HTTPException(status_code=404, detail="Experience not found")
    room, host = rooms.create_room(package, body.host_name)
    return RoomCreated(code=room.code, player_id=host.id, token=host.token)


@app.post("/api/rooms/{code}/join")
def join_room(code: str, body: JoinRequest) -> Joined:
    player = rooms.join(code, body.name)
    return Joined(player_id=player.id, token=player.token)


@app.get("/api/rooms/{code}")
def get_room(code: str, player_id: str | None = None, token: str | None = None) -> RoomView | PublicRoomView:
    return rooms.view_for(rooms.get_room(code), player_id, token)


@app.post("/api/rooms/{code}/start")
def start_room(code: str, body: Credentials) -> RoomView:
    room = rooms.start(code, body.player_id, body.token)
    return rooms.view_for(room, body.player_id, body.token)  # type: ignore[return-value]


class SubmitRequest(Credentials):
    value: str = Field(max_length=2000)


@app.post("/api/rooms/{code}/submit")
def submit(code: str, body: SubmitRequest, background: BackgroundTasks) -> RoomView:
    room, step = rooms.submit(code, body.player_id, body.token, body.value)
    if step is not None:  # this request closed the stage: write the next content after replying
        background.add_task(rooms.run_step, room.code, step)
    return rooms.view_for(room, body.player_id, body.token)  # type: ignore[return-value]


@app.post("/api/rooms/{code}/advance")
def advance(code: str, body: Credentials, background: BackgroundTasks) -> RoomView:
    room, step = rooms.advance(code, body.player_id, body.token)
    background.add_task(rooms.run_step, room.code, step)
    return rooms.view_for(room, body.player_id, body.token)  # type: ignore[return-value]


@app.post("/api/rooms/{code}/continue")
def continue_room(code: str, body: Credentials, background: BackgroundTasks) -> RoomView:
    room, step = rooms.continue_on(code, body.player_id, body.token)
    if step is not None:  # leaving the decoy reveal: write the twist after replying
        background.add_task(rooms.run_step, room.code, step)
    return rooms.view_for(room, body.player_id, body.token)  # type: ignore[return-value]


@app.post("/api/rooms/{code}/spark")
def spark(code: str, body: Credentials) -> Spark:
    return rooms.spark(code, body.player_id, body.token)


# ——— The Lantern Sorting ———


class AnswerRequest(Credentials):
    question: int = Field(ge=0, le=20)
    option: int = Field(ge=0, le=10)


class OptionRequest(Credentials):
    option: int = Field(ge=0, le=10)


class PredictRequest(Credentials):
    guesses: dict[str, int] = Field(default_factory=dict, max_length=8)


class PromiseRequest(Credentials):
    promise: int = Field(ge=0, le=10)
    to: str = Field(min_length=1, max_length=40)


@app.post("/api/rooms/{code}/answer")
def answer(code: str, body: AnswerRequest, background: BackgroundTasks) -> RoomView:
    room, step = sorting_room.answer(code, body.player_id, body.token, body.question, body.option)
    if step is not None:  # this tap closed the questions: write the personal questions after replying
        background.add_task(rooms.run_step, room.code, step)
    return rooms.view_for(room, body.player_id, body.token)  # type: ignore[return-value]


@app.post("/api/rooms/{code}/personal")
def personal(code: str, body: OptionRequest) -> RoomView:
    room = sorting_room.answer_personal(code, body.player_id, body.token, body.option)
    return rooms.view_for(room, body.player_id, body.token)  # type: ignore[return-value]


@app.post("/api/rooms/{code}/predict")
def predict(code: str, body: PredictRequest, background: BackgroundTasks) -> RoomView:
    room, step = sorting_room.predict(code, body.player_id, body.token, body.guesses)
    if step is not None:
        background.add_task(rooms.run_step, room.code, step)
    return rooms.view_for(room, body.player_id, body.token)  # type: ignore[return-value]


@app.post("/api/rooms/{code}/promise")
def make_promise(code: str, body: PromiseRequest, background: BackgroundTasks) -> RoomView:
    room, step = sorting_room.promise(code, body.player_id, body.token, body.promise, body.to)
    if step is not None:
        background.add_task(rooms.run_step, room.code, step)
    return rooms.view_for(room, body.player_id, body.token)  # type: ignore[return-value]


@app.get("/api/rooms/{code}/keepsake")
def get_keepsake(code: str) -> SortFinaleView:
    return rooms.keepsake(code)
