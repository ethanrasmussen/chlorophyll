"""Proxy endpoint: streams deck files from Presenton's static file server."""
import base64
import os

import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from app.config import settings

router = APIRouter(prefix="/decks", tags=["decks"])


def _decode_file_id(file_id: str) -> str:
    """Decode a base64url file_id back to a relative path (e.g. 'exports/My.pptx')."""
    # Restore padding
    padded = file_id + "=" * (-len(file_id) % 4)
    try:
        return base64.urlsafe_b64decode(padded).decode("utf-8")
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid file ID")


@router.get("/{file_id}")
async def download_deck(file_id: str):
    relative_path = _decode_file_id(file_id)

    # Security: only allow paths inside "exports/", no traversal
    if not relative_path.startswith("exports/") or ".." in relative_path:
        raise HTTPException(status_code=400, detail="Invalid file path")

    presenton_url = f"{settings.PRESENTON_URL}/app_data/{relative_path}"
    filename = os.path.basename(relative_path) or "deck.pptx"

    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(presenton_url)

    if resp.status_code == 404:
        raise HTTPException(status_code=404, detail="Deck not found")
    if not resp.is_success:
        raise HTTPException(status_code=502, detail="Failed to fetch deck from Presenton")

    return Response(
        content=resp.content,
        media_type=(
            "application/vnd.openxmlformats-officedocument"
            ".presentationml.presentation"
        ),
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
