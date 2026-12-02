"""lịch sử chat"""

from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade():
    op.execute("""
        CREATE TABLE conversations (
            id uuid PRIMARY KEY,
            prompt_version varchar(16) NOT NULL,
            refs jsonb NOT NULL DEFAULT '[]',
            turns integer NOT NULL DEFAULT 0,
            input_tokens bigint NOT NULL DEFAULT 0,
            output_tokens bigint NOT NULL DEFAULT 0,
            cache_read_tokens bigint NOT NULL DEFAULT 0,
            cache_write_tokens bigint NOT NULL DEFAULT 0,
            cost_usd numeric(12, 6) NOT NULL DEFAULT 0,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE messages (
            conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            seq integer NOT NULL,
            role varchar(16) NOT NULL,
            content jsonb NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (conversation_id, seq)
        )
    """)
    op.execute("CREATE INDEX conversations_updated_idx ON conversations (updated_at)")


def downgrade():
    op.execute("DROP TABLE messages")
    op.execute("DROP TABLE conversations")
