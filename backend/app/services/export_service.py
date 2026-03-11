import json
from typing import List
from datetime import datetime

from app.models.db import Node, Conversation


def export_branch_markdown(path: List[Node], conversation: Conversation) -> str:
    lines = [f"# {conversation.title}", ""]
    if conversation.system_prompt:
        lines += [f"> **System prompt:** {conversation.system_prompt}", ""]

    for node in path:
        role_label = "**You**" if node.role == "user" else f"**Assistant** *(model: {node.model_id or 'unknown'})*"
        lines.append(f"### {role_label}")
        lines.append("")
        lines.append(node.content)
        lines.append("")
        lines.append("---")
        lines.append("")

    return "\n".join(lines)


def export_full_tree_markdown(nodes: List[Node], conversation: Conversation) -> str:
    lines = [f"# {conversation.title} — Full Tree Export", ""]
    if conversation.system_prompt:
        lines += [f"> **System prompt:** {conversation.system_prompt}", ""]

    node_map = {node.id: node for node in nodes}

    def render_subtree(node: Node, indent: int = 0):
        prefix = "  " * indent
        role_label = "You" if node.role == "user" else f"Assistant ({node.model_id or 'unknown'})"
        lines.append(f"{prefix}### {role_label}")
        lines.append("")
        for line in node.content.splitlines():
            lines.append(f"{prefix}{line}")
        lines.append("")
        children = [n for n in nodes if n.parent_id == node.id]
        children.sort(key=lambda n: n.created_at)
        if len(children) > 1:
            for i, child in enumerate(children, 1):
                lines.append(f"{prefix}#### Branch {i}")
                render_subtree(child, indent + 1)
        elif children:
            render_subtree(children[0], indent)

    roots = [n for n in nodes if n.parent_id is None]
    for root in roots:
        render_subtree(root)

    return "\n".join(lines)


def export_branch_json(path: List[Node], conversation: Conversation) -> dict:
    return {
        "conversation": {
            "id": str(conversation.id),
            "title": conversation.title,
            "system_prompt": conversation.system_prompt,
            "created_at": conversation.created_at.isoformat(),
        },
        "scope": "branch",
        "nodes": [_node_to_dict(n) for n in path],
    }


def export_full_tree_json(nodes: List[Node], conversation: Conversation) -> dict:
    return {
        "conversation": {
            "id": str(conversation.id),
            "title": conversation.title,
            "system_prompt": conversation.system_prompt,
            "created_at": conversation.created_at.isoformat(),
        },
        "scope": "full",
        "nodes": [_node_to_dict(n) for n in nodes],
    }


def _node_to_dict(node: Node) -> dict:
    return {
        "id": str(node.id),
        "parent_id": str(node.parent_id) if node.parent_id else None,
        "role": node.role,
        "content": node.content,
        "model_id": node.model_id,
        "depth": node.depth,
        "is_incomplete": node.is_incomplete,
        "created_at": node.created_at.isoformat(),
    }
