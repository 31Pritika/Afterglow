"""The Lantern Sorting as a room state machine, and what each player is allowed to see.

lobby → questions (input) → thinking → personal + predict (input) → thinking → sorting (reveal,
one player at a time, host taps Next) → glow (input) → thinking → finale.

The AI only writes words (sorting.py). Types come from score(); who guessed right is counted here.
Nobody's answers, type or reading leave the server before that player's turn in the reveal.
"""

import time

from app import rooms as R
from app import sorting
from app.models import (
    N_TYPES,
    TYPE_PALETTE,
    ExperienceView,
    GuesserView,
    PersonalView,
    PlayerView,
    PromiseChoice,
    PromiseView,
    QuestionView,
    RevealCard,
    Room,
    RoomView,
    SortedView,
    SortFinaleView,
    SortingExperience,
    SortingState,
    SortingView,
    SortStep,
    TypeView,
    YouView,
)
from app.store import store

STAGE_OF: dict[SortStep, int] = {"questions": 0, "personal": 1, "sorting": 2, "glow": 3, "finale": 4}
# The AI step that runs once an input step closes, and the step it belongs to.
STEP_AFTER: dict[SortStep, str] = {"questions": "personal", "personal": "readings", "glow": "identity"}


def _set(room: Room) -> SortingExperience:
    assert room.package.sorting is not None
    return room.package.sorting


def _sort(room: Room) -> SortingState:
    if room.sort is None:
        raise R.RoomError(409, "This room isn't playing The Lantern Sorting.")
    return room.sort


def begin(room: Room) -> None:
    room.sort = SortingState()
    _enter(room, "questions", "input")


def _enter(room: Room, step: SortStep, phase: str) -> None:
    room.sort.step = step  # type: ignore[union-attr]
    room.phase = phase  # type: ignore[assignment]
    room.stage_index = STAGE_OF[step]
    room.stage_started_at = time.time()


def done_ids(room: Room) -> set[str]:
    """Who has finished the current input step."""
    s = room.sort
    if s is None:
        return set()
    n = len(_set(room).questions)
    if s.step == "questions":
        return {pid for pid, a in s.answers.items() if len(a) >= n}
    if s.step == "personal":
        return set(s.predictions)
    if s.step == "glow":
        return set(s.promises)
    return set()


def _close_if_everyone(room: Room, step: list[str]) -> None:
    if room.phase == "input" and all(p.id in done_ids(room) for p in room.players):
        room.phase = "thinking"
        step.append(STEP_AFTER[room.sort.step])  # type: ignore[union-attr]


def _open(room: Room, player_id: str | None, token: str | None, want: SortStep):
    player = R._require_player(room, player_id, token)
    s = _sort(room)
    if room.phase != "input" or s.step != want:
        raise R.RoomError(409, "This moment has passed — the host has moved on.")
    return player, s


# ——— Player actions ———


def answer(code: str, player_id: str | None, token: str | None, question: int, option: int) -> tuple[Room, str | None]:
    """One tap on one shared question. Questions are answered in order; a repeated tap is harmless."""
    step: list[str] = []

    def record(room: Room) -> None:
        step.clear()
        player, s = _open(room, player_id, token, "questions")
        qs = _set(room).questions
        mine = s.answers.setdefault(player.id, [])
        if question < len(mine) and mine[question] == option:
            return  # the same tap arriving twice
        if question != len(mine) or question >= len(qs):
            raise R.RoomError(409, "That question has already been answered.")
        if not 0 <= option < len(qs[question].options):
            raise R.RoomError(422, "That isn't one of the choices.")
        mine.append(option)
        _close_if_everyone(room, step)

    room = R.mutate(code, record)
    return room, (step[0] if step else None)


def answer_personal(code: str, player_id: str | None, token: str | None, option: int) -> Room:
    def record(room: Room) -> None:
        player, s = _open(room, player_id, token, "personal")
        q = s.personal.get(player.id)
        if q is None:
            raise R.RoomError(409, "Your question is still being written.")
        if player.id in s.personal_answers:
            if s.personal_answers[player.id] == option:
                return
            raise R.RoomError(409, "You've already answered this one.")
        if not 0 <= option < len(q.options):
            raise R.RoomError(422, "That isn't one of the choices.")
        s.personal_answers[player.id] = option

    return R.mutate(code, record)


def predict(code: str, player_id: str | None, token: str | None, guesses: dict[str, int]) -> tuple[Room, str | None]:
    """Your guess of each other player's lantern. An empty dict is a skip."""
    step: list[str] = []

    def record(room: Room) -> None:
        step.clear()
        player, s = _open(room, player_id, token, "personal")
        if player.id not in s.personal_answers:
            raise R.RoomError(409, "Answer your own question first.")
        if player.id in s.predictions:
            raise R.RoomError(409, "Your guesses are already in.")
        others = {p.id for p in room.players if p.id != player.id}
        for target, t in guesses.items():
            if target not in others:
                raise R.RoomError(422, "You can only guess for the others in the room.")
            if not 0 <= t < N_TYPES:
                raise R.RoomError(422, "That isn't one of the lanterns.")
        s.predictions[player.id] = dict(guesses)
        _close_if_everyone(room, step)

    room = R.mutate(code, record)
    return room, (step[0] if step else None)


def promise(code: str, player_id: str | None, token: str | None, choice: int, to: str) -> tuple[Room, str | None]:
    step: list[str] = []

    def record(room: Room) -> None:
        step.clear()
        player, s = _open(room, player_id, token, "glow")
        if player.id in s.promises:
            raise R.RoomError(409, "Your promise is already made.")
        if not 0 <= choice < len(_set(room).promises):
            raise R.RoomError(422, "That isn't one of the promises.")
        if to == player.id or to not in {p.id for p in room.players}:
            raise R.RoomError(422, "Choose someone else in the room.")
        s.promises[player.id] = PromiseChoice(promise=choice, to=to)
        _close_if_everyone(room, step)

    room = R.mutate(code, record)
    return room, (step[0] if step else None)


# ——— Host actions ———


def skip(room: Room, step: list[str]) -> None:
    """Host stops waiting (rooms.advance checked the host and the timer)."""
    s = _sort(room)
    if room.phase != "input" or s.step not in STEP_AFTER:
        raise R.RoomError(409, "There's nothing to wait for right now.")
    if not done_ids(room) and not (s.step == "questions" and any(s.answers.values())):
        raise R.RoomError(409, "Wait for at least one answer first.")
    room.phase = "thinking"
    step.append(STEP_AFTER[s.step])


def next_reveal(room: Room) -> None:
    """Host taps Next when the group has finished talking."""
    s = _sort(room)
    if room.phase != "reveal" or s.step != "sorting":
        raise R.RoomError(409, "We've already moved on.")
    if s.reveal_index + 1 < len(s.order):
        s.reveal_index += 1
        room.stage_started_at = time.time()
    else:
        _enter(room, "glow", "input")


# ——— AI steps ———


def due(room: Room, step: str) -> bool:
    s = room.sort
    if s is None or room.phase != "thinking":
        return False
    if step == "personal":
        return s.step == "questions" and not s.personal
    if step == "readings":
        return s.step == "personal" and not s.readings
    if step == "identity":
        return s.step == "glow" and s.identity is None
    return False


def run_step(code: str, step: str) -> None:
    """Writes the words for one step (AI or fallback), then moves the room on. Never runs twice."""
    room = R.get_room(code)
    if not due(room, step):
        return
    x = _set(room)
    s = room.sort
    assert s is not None
    ctx = room.package.context
    players = [(p.id, p.name) for p in room.players]

    if step == "personal":
        questions, source = R._safely(
            step,
            lambda: sorting.write_personal(x, ctx, players, s.answers),
            lambda: {pid: sorting.fallback_personal(x, s.answers.get(pid, [])) for pid, _ in players},
        )
        for pid, _ in players:  # nobody is left without a question
            questions.setdefault(pid, sorting.fallback_personal(x, s.answers.get(pid, [])))

        def apply(r: Room) -> None:
            r.sort.personal = questions  # type: ignore[union-attr]
            r.sources["personal"] = source
            _enter(r, "personal", "input")

    elif step == "readings":
        types = {
            pid: sorting.score(x, s.answers.get(pid, []), s.personal.get(pid), s.personal_answers.get(pid))[0]
            for pid, _ in players
        }
        readings, source = R._safely(
            step,
            lambda: sorting.write_readings(x, ctx, players, s.answers, types),
            lambda: {pid: sorting.fallback_reading(x, n, s.answers.get(pid, []), types[pid]) for pid, n in players},
        )
        for pid, name in players:
            readings.setdefault(pid, sorting.fallback_reading(x, name, s.answers.get(pid, []), types[pid]))

        def apply(r: Room) -> None:
            r.sort.types = types  # type: ignore[union-attr]
            r.sort.readings = readings  # type: ignore[union-attr]
            r.sort.order = [pid for pid, _ in players]  # type: ignore[union-attr]
            r.sort.reveal_index = 0  # type: ignore[union-attr]
            r.sources["readings"] = source
            _enter(r, "sorting", "reveal")

    else:  # identity
        names = dict(players)
        members = [(n, s.types.get(pid, 0)) for pid, n in players]
        made = [
            (names[g], names.get(c.to, "someone"), x.promises[c.promise])
            for g, c in _ordered_promises(room)
        ]
        identity, source = R._safely(
            step,
            lambda: sorting.write_identity(x, ctx, members, made),
            lambda: sorting.fallback_identity(x, [t for _, t in members], len(made)),
        )

        def apply(r: Room) -> None:
            r.sort.identity = identity  # type: ignore[union-attr]
            r.sources["identity"] = source
            _enter(r, "finale", "finale")

    def guarded(r: Room) -> None:
        if due(r, step):
            apply(r)

    R.mutate(code, guarded)


def _ordered_promises(room: Room):
    s = room.sort
    order = {p.id: i for i, p in enumerate(room.players)}
    return sorted(((g, c) for g, c in s.promises.items() if g in order), key=lambda gc: order[gc[0]])  # type: ignore[union-attr]


# ——— Views ———


def type_views(x: SortingExperience) -> list[TypeView]:
    return [TypeView(name=t.name, essence=t.essence, colour=t.colour, hex=TYPE_PALETTE[t.colour]) for t in x.types]


def guessers(room: Room) -> list[GuesserView]:
    """Predictions, scored. Only meaningful once everyone is sorted."""
    s = room.sort
    names = {p.id: p.name for p in room.players}
    out = []
    for p in room.players:
        guesses = s.predictions.get(p.id) or {}  # type: ignore[union-attr]
        if not guesses:
            continue
        right = sum(1 for target, t in guesses.items() if s.types.get(target) == t)  # type: ignore[union-attr]
        out.append(GuesserView(player_id=p.id, name=names[p.id], right=right, total=len(guesses)))
    out.sort(key=lambda g: (-g.right, -g.total))
    return out


def finale_view(room: Room) -> SortFinaleView | None:
    s = room.sort
    if s is None or s.step != "finale" or s.identity is None:
        return None
    x = _set(room)
    names = {p.id: p.name for p in room.players}
    return SortFinaleView(
        keepsake_name=x.keepsake_name,
        title=x.title,
        host_name=x.host_name,
        identity_name=s.identity.name,
        identity_lines=s.identity.lines,
        types=type_views(x),
        members=[SortedView(player_id=p.id, name=p.name, type_index=s.types.get(p.id, 0)) for p in room.players],
        promises=[
            PromiseView(from_id=g, from_name=names[g], to_id=c.to, to_name=names.get(c.to, "someone"), text=x.promises[c.promise])
            for g, c in _ordered_promises(room)
        ],
        guessers=guessers(room),
        created_at=room.created_at,
    )


def _reveal_card(room: Room) -> RevealCard | None:
    s = room.sort
    if s is None or s.step != "sorting" or room.phase != "reveal" or not s.order:
        return None
    pid = s.order[s.reveal_index]
    names = {p.id: p.name for p in room.players}
    t = s.types[pid]
    guesses = [(g, preds[pid]) for g, preds in s.predictions.items() if pid in preds]
    order = {p.id: i for i, p in enumerate(room.players)}
    right = sorted((g for g, guess in guesses if guess == t), key=lambda g: order.get(g, 99))
    r = s.readings[pid]
    return RevealCard(
        index=s.reveal_index,
        total=len(s.order),
        player_id=pid,
        name=names.get(pid, "Someone"),
        type_index=t,
        reading=r.reading,
        talk=r.talk,
        predicted_right=right,
        guessed=len(guesses),
    )


def _revealed(room: Room) -> list[SortedView]:
    s = room.sort
    if s is None or not s.order:
        return []
    if s.step == "sorting":
        shown = s.order[: s.reveal_index + 1] if room.phase == "reveal" else []
    elif s.step in ("glow", "finale"):
        shown = s.order
    else:
        shown = []
    names = {p.id: p.name for p in room.players}
    return [SortedView(player_id=pid, name=names.get(pid, ""), type_index=s.types[pid]) for pid in shown]


def player_view(room: Room, you) -> RoomView:
    x = _set(room)
    s = room.sort
    personal = s.personal.get(you.id) if s else None
    done = done_ids(room)
    can_skip = you.is_host and room.phase == "input" and s is not None and s.step in STEP_AFTER
    sorting_view = SortingView(
        step=s.step if s else "questions",
        types=type_views(x),
        questions=[QuestionView(text=q.text, kind=q.kind, options=[o.text for o in q.options]) for q in x.questions],
        progress={pid: len(a) for pid, a in s.answers.items()} if s else {},
        your_answers=list(s.answers.get(you.id, [])) if s else [],
        personal=PersonalView(question=personal.question, options=[o.text for o in personal.options]) if personal else None,
        your_personal=s.personal_answers.get(you.id) if s else None,
        predicted=bool(s and you.id in s.predictions),
        promises=x.promises,
        your_promise=s.promises.get(you.id) if s else None,
        revealed=_revealed(room),
        reveal=_reveal_card(room),
        finale=finale_view(room),
    )
    return RoomView(
        format="sorting",
        code=room.code,
        version=room.version,
        phase=room.phase,
        stage_index=room.stage_index,
        stage_started_at=room.stage_started_at,
        source=room.package.source,
        experience=ExperienceView(
            title=x.title, tagline=x.tagline, premise=x.premise, host_name=x.host_name,
            roles=[], stages=[], finale_name=x.keepsake_name,
        ),
        players=[PlayerView(id=p.id, name=p.name, role="", is_host=p.is_host) for p in room.players],
        current_stage=None,
        you=YouView(id=you.id, name=you.name, role=None, role_index=0, is_host=you.is_host),
        submitted=[p.id for p in room.players if p.id in done],
        advance_in=round(R._seconds_until_skip(room), 1) if can_skip else None,
        sources=room.sources,
        sparks=store.get_sparks(room.code, time.time() - R.SPARK_SHOWN_SECONDS),
        sorting=sorting_view,
    )
