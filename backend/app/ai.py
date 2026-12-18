"""The ONLY module that talks to a model. Provider is chosen by AI_PROVIDER in the environment."""

import os


class AIError(Exception):
    """Raised when the model can't be configured or called. Message is safe to show."""


def provider() -> str:
    return os.getenv("AI_PROVIDER", "gemini").strip().lower()


def _build_model():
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
