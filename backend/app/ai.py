"""The ONLY module that talks to a model. Provider is chosen by AI_PROVIDER in the environment."""

import json
import os
import re
from typing import TypeVar

from pydantic import BaseModel, ValidationError

T = TypeVar("T", bound=BaseModel)


class AIError(Exception):
    """Raised when the model can't be configured or called. Message is safe to show."""


def provider() -> str:
    return os.getenv("AI_PROVIDER", "gemini").strip().lower()


def _forced_offline() -> bool:
    """AI_FORCE_FALLBACK=1 makes every call fail fast: used by tests and offline demos."""
    return os.getenv("AI_FORCE_FALLBACK", "").strip().lower() in ("1", "true", "yes")


def _build_model():
    if _forced_offline():
        raise AIError("AI is switched off (AI_FORCE_FALLBACK=1).")
    name = provider()

    if name == "gemini":
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            raise AIError("GEMINI_API_KEY is not set. Add it to backend/.env and restart the server.")
        from strands.models.gemini import GeminiModel

        return GeminiModel(
            client_args={"api_key": api_key},
            model_id=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip(),
        )

    if name == "bedrock":
        # Later: from strands.models import BedrockModel
        #        return BedrockModel(model_id=os.getenv("BEDROCK_MODEL_ID"), region_name=os.getenv("AWS_REGION"))
        raise AIError("AI_PROVIDER=bedrock is not wired up yet. Use AI_PROVIDER=gemini.")

    raise AIError(f"Unknown AI_PROVIDER '{name}'. Use 'gemini' (or 'bedrock' later).")


def ask(prompt: str, system_prompt: str | None = None) -> str:
    """Send one prompt through a Strands Agent and return the reply text."""
    model = _build_model()
    from strands import Agent

    agent = Agent(model=model, system_prompt=system_prompt, callback_handler=None)
    try:
        result = agent(prompt)
    except Exception as exc:  # provider/network errors
        raise AIError(f"{provider()} call failed: {type(exc).__name__}: {exc}") from exc

    text = str(result).strip()
    if not text:
        raise AIError(f"{provider()} returned an empty reply.")
    return text


def _extract_json(text: str) -> str:
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)
    start, end = text.find("{"), text.rfind("}")
    return text[start : end + 1] if start != -1 and end > start else text


def ask_structured(prompt: str, model_cls: type[T], system_prompt: str | None = None) -> T:
    """Ask for output shaped like model_cls.

    Uses Strands structured output first; if the provider can't do that, asks for strict JSON
    and parses it. Raises AIError (with the validation error) if both fail.
    """
    model = _build_model()
    from strands import Agent

    try:
        agent = Agent(model=model, system_prompt=system_prompt, callback_handler=None)
        result = agent(prompt, structured_output_model=model_cls)
        if isinstance(result.structured_output, model_cls):
            return result.structured_output
    except ValidationError as exc:
        raise AIError(f"Output did not match {model_cls.__name__}: {exc}") from exc
    except Exception:  # provider lacks tool-based structured output: try plain JSON below
        pass

    schema = json.dumps(model_cls.model_json_schema())
    text = ask(
        f"{prompt}\n\nReply with ONLY one JSON object matching this JSON Schema, no prose, no code fences:\n{schema}",
        system_prompt,
    )
    try:
        return model_cls.model_validate_json(_extract_json(text))
    except ValidationError as exc:
        raise AIError(f"Output did not match {model_cls.__name__}: {exc}") from exc
