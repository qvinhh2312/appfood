"""link mạng xã hội và lượt quán được nhắc"""

from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade():
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute("""
        CREATE TABLE social_links (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            platform varchar(16) NOT NULL,
            url text NOT NULL UNIQUE,
            author text,
            caption text,
            posted_at timestamptz,
            status varchar(16) NOT NULL DEFAULT 'pending',
            submitted_by varchar(16) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            reviewed_at timestamptz
        )
    """)
    op.execute("CREATE INDEX social_links_status_idx ON social_links (status, created_at)")
    op.execute("""
        CREATE TABLE mentions (
            link_id uuid NOT NULL REFERENCES social_links(id) ON DELETE CASCADE,
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            purposes text[] NOT NULL DEFAULT '{}',
            PRIMARY KEY (link_id, place_id)
        )
    """)
    op.execute("CREATE INDEX mentions_place_idx ON mentions (place_id)")


def downgrade():
    op.execute("DROP TABLE mentions")
    op.execute("DROP TABLE social_links")
