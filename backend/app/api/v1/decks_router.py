"""Download endpoint for generated PowerPoint deck files."""
import os

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.services.deck import DECKS_DIR

router = APIRouter(prefix="/decks", tags=["decks"])


@router.get("/{file_id}")
async def download_deck(file_id: str):
    # Restrict to UUID-like ids to prevent path traversal
    clean = file_id.replace("-", "")
    if not clean.isalnum() or len(file_id) > 64:
        raise HTTPException(status_code=400, detail="Invalid file ID")

    path = os.path.join(DECKS_DIR, f"{file_id}.pptx")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Deck not found")

    return FileResponse(
        path,
        media_type=(
            "application/vnd.openxmlformats-officedocument"
            ".presentationml.presentation"
        ),
        filename="deck.pptx",
    )
