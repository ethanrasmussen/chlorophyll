from pydantic_settings import BaseSettings
from pydantic import field_validator
from typing import List, Optional
import os


class ProviderConfig:
    def __init__(
        self,
        name: str,
        base_url: str,
        api_key: str,
        models: List[str],
        api_key_header: Optional[str] = None,
        provider_type: str = "openai",
    ):
        self.name = name
        self.base_url = base_url
        self.api_key = api_key
        self.models = models
        # If set, the API key is sent in this header instead of Authorization: Bearer.
        # e.g. "X-API-Key" for Apigee-style gateways.
        self.api_key_header = api_key_header
        # "openai" (default) or "anthropic" — determines which SDK/format is used.
        self.provider_type = provider_type


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql+asyncpg://branching:branching@db:5432/branching"
    DEFAULT_MODEL: str = "gpt-4o"
    MAX_NODES_PER_CONVERSATION: int = 1000

    # Optional image generation provider (e.g. OpenAI DALL-E)
    IMAGE_PROVIDER_BASE_URL: Optional[str] = None
    IMAGE_PROVIDER_API_KEY: Optional[str] = None
    IMAGE_PROVIDER_MODEL: str = "dall-e-3"

    # Presenton deck generation service URL (internal Docker network)
    PRESENTON_URL: str = "http://presenton:80"

    # Set to false to disable LLM tool calling (use if your gateway doesn't support it)
    TOOLS_ENABLED: bool = True

    # Web search provider: "brave" or "duckduckgo" (default, no key required)
    SEARCH_PROVIDER: str = "duckduckgo"
    SEARCH_API_KEY: Optional[str] = None

    model_config = {"env_file": ".env", "extra": "allow"}

    def get_image_config(self) -> Optional[dict]:
        if self.IMAGE_PROVIDER_BASE_URL and self.IMAGE_PROVIDER_API_KEY:
            return {
                "base_url": self.IMAGE_PROVIDER_BASE_URL,
                "api_key": self.IMAGE_PROVIDER_API_KEY,
                "model": self.IMAGE_PROVIDER_MODEL,
            }
        return None

    def get_providers(self) -> List[ProviderConfig]:
        providers = []
        i = 1
        while True:
            name = os.environ.get(f"LLM_PROVIDER_{i}_NAME")
            if not name:
                break
            base_url = os.environ.get(f"LLM_PROVIDER_{i}_BASE_URL", "")
            api_key = os.environ.get(f"LLM_PROVIDER_{i}_API_KEY", "")
            models_str = os.environ.get(f"LLM_PROVIDER_{i}_MODELS", "")
            models = [m.strip() for m in models_str.split(",") if m.strip()]
            api_key_header = os.environ.get(f"LLM_PROVIDER_{i}_API_KEY_HEADER", None)
            provider_type = os.environ.get(f"LLM_PROVIDER_{i}_TYPE", "openai").lower()
            providers.append(ProviderConfig(
                name=name,
                base_url=base_url,
                api_key=api_key,
                models=models,
                api_key_header=api_key_header,
                provider_type=provider_type,
            ))
            i += 1
        return providers

    def get_provider_for_model(self, model_id: str) -> Optional[ProviderConfig]:
        for provider in self.get_providers():
            if model_id in provider.models:
                return provider
        return None

    def get_all_models(self) -> List[dict]:
        result = []
        for provider in self.get_providers():
            result.append({
                "provider": provider.name,
                "models": provider.models,
            })
        return result


settings = Settings()
