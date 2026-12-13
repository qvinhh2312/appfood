"""quán do người dùng đề xuất, chờ người quản trị duyệt mới thành quán trên bản đồ"""

from alembic import op

revision = "0022"
down_revision = "0021"


def upgrade():
    op.execute(
        """
        CREATE TABLE place_suggestions (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name text NOT NULL,
            category varchar(16) NOT NULL CHECK (category IN ('restaurant', 'cafe')),
            geom geography(Point, 4326) NOT NULL,
            address text,
            opening_hours text,
            tags text[] NOT NULL DEFAULT '{}',
            rating numeric(2, 1) NOT NULL,
            text text,
            photos text[] NOT NULL DEFAULT '{}',
            author_name text,
            author_hash varchar(64) NOT NULL,
            status varchar(16) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'approved', 'rejected')),
            place_id uuid REFERENCES places(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            reviewed_at timestamptz
        )
        """
    )
    op.execute("CREATE INDEX place_suggestions_queue ON place_suggestions (status, created_at)")
    op.execute(
        "CREATE INDEX place_suggestions_user ON place_suggestions (user_id, created_at DESC)"
    )
    op.execute("CREATE INDEX place_suggestions_geom ON place_suggestions USING gist (geom)")


def downgrade():
    op.execute("DROP TABLE place_suggestions")
