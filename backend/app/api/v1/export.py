import uuid
import json
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.services import conversation as conv_svc
from app.services.export_service import (
    export_branch_markdown,
    export_full_tree_markdown,
    export_branch_json,
    export_full_tree_json,
)

router = APIRouter(prefix="/conversations/{conv_id}/export", tags=["export"])


@router.get("")
async def export_conversation(
    conv_id: uuid.UUID,
    format: str = Query("markdown", pattern="^(markdown|json)$"),
    scope: str = Query("branch", pattern="^(branch|full)$"),
    node_id: uuid.UUID = Query(None),
    db: AsyncSession = Depends(get_db),
):
    conv = await conv_svc.get_conversation(db, conv_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    if scope == "branch":
        # Require a node_id to know which branch to export
        target_id = node_id or conv.last_opened_node_id
        if not target_id:
            raise HTTPException(
                status_code=422,
                detail="node_id required for branch export when no last_opened_node_id is set",
            )
        path = await conv_svc.get_node_path(db, target_id)

        if format == "markdown":
            content = export_branch_markdown(path, conv)
            filename = f"{conv.title[:40]}_branch.md"
            return Response(
                content=content,
                media_type="text/markdown",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
        else:
            data = export_branch_json(path, conv)
            filename = f"{conv.title[:40]}_branch.json"
            return Response(
                content=json.dumps(data, indent=2),
                media_type="application/json",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )

    else:  # full
        nodes = await conv_svc.get_conversation_nodes(db, conv_id)

        if format == "markdown":
            content = export_full_tree_markdown(nodes, conv)
            filename = f"{conv.title[:40]}_full_tree.md"
            return Response(
                content=content,
                media_type="text/markdown",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
        else:
            data = export_full_tree_json(nodes, conv)
            filename = f"{conv.title[:40]}_full_tree.json"
            return Response(
                content=json.dumps(data, indent=2),
                media_type="application/json",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
