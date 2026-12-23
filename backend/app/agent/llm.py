"""LLM factory. Provider and model are configuration (LLM_PROVIDER / LLM_MODEL)."""
from collections.abc import Callable

from langchain_core.language_models.chat_models import BaseChatModel

from app.core.config import get_settings
from app.core.errors import AppError

LLM_FACTORY: Callable[[], BaseChatModel] | None = None  # tests inject a scripted model here


def build_llm() -> BaseChatModel:
    if LLM_FACTORY is not None:
        return LLM_FACTORY()
    s = get_settings()
    if s.llm_provider.lower() == "gemini":
        if not s.gemini_api_key:
            raise AppError("LLM_NOT_CONFIGURED", "GEMINI_API_KEY is not set. Add it to .env to enable the Genie assistant.", 503)
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(model=s.llm_model, google_api_key=s.gemini_api_key, temperature=s.llm_temperature)
    raise AppError("LLM_PROVIDER_UNSUPPORTED", f"Unsupported LLM_PROVIDER '{s.llm_provider}'. Supported: gemini", 503)
