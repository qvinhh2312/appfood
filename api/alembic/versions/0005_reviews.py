"""đánh giá kèm ảnh, chờ duyệt"""

from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade():
    op.execute("""
        CREATE TABLE reviews (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
            text text,
            author_name text,
            tags text[] NOT NULL DEFAULT '{}',
            photos text[] NOT NULL DEFAULT '{}',
            verified boolean NOT NULL DEFAULT false,
            status varchar(16) NOT NULL DEFAULT 'pending',
            author_hash varchar(64) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            reviewed_at timestamptz
        )
    """)
    op.execute("CREATE INDEX reviews_place_idx ON reviews (place_id, status)")
    op.execute("CREATE INDEX reviews_status_idx ON reviews (status, created_at)")
    # Mỗi người một đánh giá cho một quán; bị từ chối thì được gửi lại.
    op.execute("""
        CREATE UNIQUE INDEX reviews_once_idx ON reviews (place_id, author_hash)
        WHERE status <> 'rejected'
    """)


def downgrade():
    op.execute("DROP TABLE reviews")
