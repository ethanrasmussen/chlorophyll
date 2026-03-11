"""Initial schema

Revision ID: 001
Revises:
Create Date: 2026-03-11
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision: str = "001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")

    op.create_table(
        "conversations",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("system_prompt", sa.Text, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_opened_node_id", UUID(as_uuid=True), nullable=True),
    )

    op.create_table(
        "nodes",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "conversation_id",
            UUID(as_uuid=True),
            sa.ForeignKey("conversations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "parent_id",
            UUID(as_uuid=True),
            sa.ForeignKey("nodes.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "role",
            sa.Enum("user", "assistant", name="messagerole"),
            nullable=False,
        ),
        sa.Column("content", sa.Text, nullable=False, server_default=""),
        sa.Column("model_id", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("depth", sa.Integer, nullable=False, server_default="0"),
        sa.Column("is_incomplete", sa.Boolean, nullable=False, server_default="false"),
    )

    op.create_index("ix_nodes_conversation_id", "nodes", ["conversation_id"])
    op.create_index("ix_nodes_parent_id", "nodes", ["parent_id"])
    op.execute(
        "CREATE INDEX ix_nodes_content_fts ON nodes USING gin (content gin_trgm_ops)"
    )

    op.create_foreign_key(
        "fk_conv_last_node",
        "conversations",
        "nodes",
        ["last_opened_node_id"],
        ["id"],
        use_alter=True,
    )

    op.create_table(
        "settings",
        sa.Column("key", sa.String(255), primary_key=True),
        sa.Column("value", sa.Text, nullable=False, server_default=""),
    )

    # Seed default settings
    op.execute(
        "INSERT INTO settings (key, value) VALUES "
        "('global_system_prompt', ''), "
        "('default_model_id', '')"
    )


def downgrade() -> None:
    op.drop_table("settings")
    op.drop_constraint("fk_conv_last_node", "conversations", type_="foreignkey")
    op.drop_table("nodes")
    op.drop_table("conversations")
    op.execute("DROP TYPE IF EXISTS messagerole")
