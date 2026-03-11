from fastapi import APIRouter
from app.schemas.schemas import ModelsResponse, ProviderModels
from app.config import settings

router = APIRouter(prefix="/models", tags=["models"])


@router.get("", response_model=ModelsResponse)
async def list_models():
    providers = [
        ProviderModels(provider=p["provider"], models=p["models"])
        for p in settings.get_all_models()
    ]
    return ModelsResponse(providers=providers, default_model=settings.DEFAULT_MODEL)
