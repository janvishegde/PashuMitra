"""Provider-independent answer-model adapter (BL-5.15, ADR-018).

No provider, key or budget is chosen yet (MV-5.6). ``NullProvider`` means "no model":
the answer service then returns extractive quotes. ``OpenAICompatibleProvider`` works with
any server that implements ``/chat/completions``; it has never been run against a real
service here, only against a mocked transport.
"""

from collections.abc import Callable
from typing import Protocol

import httpx

from app.core.config import Settings


class ProviderError(Exception):
    """The model could not produce an answer (not configured, network, bad response)."""


class LlmProvider(Protocol):
    name: str

    def generate(self, system: str, user: str) -> str: ...


class NullProvider:
    name = "none"

    def generate(self, system: str, user: str) -> str:
        raise ProviderError("no answer model is configured")


class MockProvider:
    """Deterministic provider for tests: answers with a scripted function or a fixed text."""

    name = "mock"

    def __init__(self, respond: Callable[[str, str], str] | str = "") -> None:
        self._respond = respond
        self.calls: list[tuple[str, str]] = []

    def generate(self, system: str, user: str) -> str:
        self.calls.append((system, user))
        if callable(self._respond):
            return self._respond(system, user)
        return self._respond


class OpenAICompatibleProvider:
    name = "openai_compatible"

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        timeout: float = 20.0,
        client: httpx.Client | None = None,
    ) -> None:
        if not base_url or not model:
            raise ProviderError("llm_api_base and llm_model are required")
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._key = api_key
        self._model = model
        self._timeout = timeout
        self._client = client

    def generate(self, system: str, user: str) -> str:
        headers = {"Authorization": f"Bearer {self._key}"} if self._key else {}
        body = {
            "model": self._model,
            "temperature": 0,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        }
        try:
            client = self._client or httpx.Client(timeout=self._timeout)
            response = client.post(self._url, json=body, headers=headers)
            response.raise_for_status()
            content = response.json()["choices"][0]["message"]["content"]
        except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
            # Never include the response body or key in the error.
            raise ProviderError(f"model request failed ({type(exc).__name__})") from exc
        if not isinstance(content, str) or not content.strip():
            raise ProviderError("model returned no text")
        return content.strip()


def build_provider(settings: Settings) -> LlmProvider:
    kind = settings.llm_provider.lower()
    if kind == "mock":
        return MockProvider()
    if kind == "openai_compatible":
        try:
            return OpenAICompatibleProvider(
                settings.llm_api_base,
                settings.llm_api_key.get_secret_value(),
                settings.llm_model,
                settings.llm_timeout_seconds,
            )
        except ProviderError:
            return NullProvider()
    return NullProvider()
