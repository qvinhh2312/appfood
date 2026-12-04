"""nửa sao, hồ sơ công khai và theo dõi nhau"""

from alembic import op

revision = "0011"
down_revision = "0010"


def upgrade():
    op.execute("ALTER TABLE reviews DROP CONSTRAINT reviews_rating_check")
    op.execute("ALTER TABLE reviews ALTER COLUMN rating TYPE numeric(2,1)")
    op.execute(
        "ALTER TABLE reviews ADD CONSTRAINT reviews_rating_check "
        "CHECK (rating BETWEEN 0.5 AND 5 AND rating * 2 = trunc(rating * 2))"
    )
    # Mặc định kín: chỉ ai tự bật mới có trang cho người khác xem.
    op.execute("ALTER TABLE users ADD COLUMN public boolean NOT NULL DEFAULT false")
    op.execute("""
        CREATE TABLE follows (
            follower_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            followee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (follower_id, followee_id),
            CHECK (follower_id <> followee_id)
        )
    """)
    op.execute("CREATE INDEX follows_followee_idx ON follows (followee_id)")


def downgrade():
    op.execute("DROP TABLE follows")
    op.execute("ALTER TABLE users DROP COLUMN public")
    op.execute("ALTER TABLE reviews DROP CONSTRAINT reviews_rating_check")
    op.execute("ALTER TABLE reviews ALTER COLUMN rating TYPE smallint USING ceil(rating)")
    op.execute(
        "ALTER TABLE reviews ADD CONSTRAINT reviews_rating_check CHECK (rating BETWEEN 1 AND 5)"
    )
