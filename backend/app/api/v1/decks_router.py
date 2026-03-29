"""Serve deck files (PPTX, PDF, slide images) from the shared Presenton data volume."""
import base64
import os

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

router = APIRouter(prefix="/decks", tags=["decks"])

# The presenton_data Docker volume is mounted here in the backend container.
PRESENTON_DATA = "/presenton_data"


def _decode_file_id(file_id: str) -> str:
    """Decode a base64url file_id back to a relative path (e.g. 'exports/My.pptx')."""
    padded = file_id + "=" * (-len(file_id) % 4)
    try:
        return base64.urlsafe_b64decode(padded).decode("utf-8")
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid file ID")


@router.get("/{file_id}/thumbnail")
async def design_thumbnail(file_id: str):
    """Return the thumbnail for a design widget (JPEG screenshot preferred, SVG fallback)."""
    relative_path = _decode_file_id(file_id)
    if ".." in relative_path or relative_path.startswith("/"):
        raise HTTPException(status_code=400, detail="Invalid file path")
    base = os.path.realpath(PRESENTON_DATA)
    for suffix, media_type in [("_thumb.jpg", "image/jpeg"), ("_thumb.svg", "image/svg+xml")]:
        thumb_relative = relative_path.replace(".html", suffix)
        filepath = os.path.realpath(os.path.join(PRESENTON_DATA, thumb_relative))
        if not filepath.startswith(base + os.sep):
            continue
        if os.path.isfile(filepath):
            return FileResponse(filepath, media_type=media_type)
    raise HTTPException(status_code=404, detail="Thumbnail not found")


@router.get("/{file_id}")
async def download_deck(file_id: str):
    relative_path = _decode_file_id(file_id)

    # Security: reject traversal attempts and absolute paths
    if ".." in relative_path or relative_path.startswith("/"):
        raise HTTPException(status_code=400, detail="Invalid file path")

    # Resolve to absolute path and ensure it stays within the data directory
    base = os.path.realpath(PRESENTON_DATA)
    filepath = os.path.realpath(os.path.join(PRESENTON_DATA, relative_path))
    if not filepath.startswith(base + os.sep) and filepath != base:
        raise HTTPException(status_code=400, detail="Invalid file path")

    if not os.path.isfile(filepath):
        raise HTTPException(status_code=404, detail="File not found")

    ext = os.path.splitext(filepath)[1].lower()
    filename = os.path.basename(filepath)

    if ext == ".html":
        media_type = "text/html"
        disposition = f'inline; filename="{filename}"'
    elif ext == ".pdf":
        media_type = "application/pdf"
        disposition = f'inline; filename="{filename}"'
    elif ext in (".jpg", ".jpeg"):
        media_type = "image/jpeg"
        disposition = f'inline; filename="{filename}"'
    elif ext == ".png":
        media_type = "image/png"
        disposition = f'inline; filename="{filename}"'
    else:
        media_type = (
            "application/vnd.openxmlformats-officedocument"
            ".presentationml.presentation"
        )
        disposition = f'attachment; filename="{filename}"'

    return FileResponse(
        filepath,
        media_type=media_type,
        headers={"Content-Disposition": disposition},
    )
