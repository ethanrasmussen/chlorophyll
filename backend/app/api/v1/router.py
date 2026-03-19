from fastapi import APIRouter
from app.api.v1 import (
    conversations,
    nodes,
    generation,
    settings_router,
    models_router,
    search,
    export,
    decks_router,
)

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(conversations.router)
api_router.include_router(nodes.router)
api_router.include_router(generation.router)
api_router.include_router(settings_router.router)
api_router.include_router(models_router.router)
api_router.include_router(search.router)
api_router.include_router(export.router)
api_router.include_router(decks_router.router)
