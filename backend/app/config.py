from pydantic_settings import BaseSettings
from pydantic import field_validator
from typing import List, Optional
import os


class ProviderConfig:
    def __init__(self, name: str, base_url: str, api_key: str, models: List[str]):
        self.name = name
        self.base_url = base_url
        self.api_key = api_key
        self.models = models


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql+asyncpg://branching:branching@db:5432/branching"
    DEFAULT_MODEL: str = "gpt-4o"
    MAX_NODES_PER_CONVERSATION: int = 1000

    model_config = {"env_file": ".env", "extra": "allow"}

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
            providers.append(ProviderConfig(
                name=name,
                base_url=base_url,
                api_key=api_key,
                models=models,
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
