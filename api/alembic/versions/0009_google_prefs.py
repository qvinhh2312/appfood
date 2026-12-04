"""đăng nhập Google, sở thích theo nhu cầu, mỗi tài khoản một đánh giá cho một quán"""

from alembic import op

revision = "0009"
down_revision = "0008"


def upgrade():
    op.execute("""
        ALTER TABLE users
            ADD COLUMN google_sub varchar(64) UNIQUE,
            ADD COLUMN prefs jsonb NOT NULL DEFAULT '{}'
    """)
    # Đánh giá giờ cần đăng nhập: tính theo tài khoản, không theo mạng (nhiều người chung wifi).
    # Đánh giá cũ gửi không đăng nhập vẫn giữ.
    op.execute("DROP INDEX reviews_once_idx")
    op.execute("""
        CREATE UNIQUE INDEX reviews_once_idx ON reviews (place_id, user_id)
        WHERE status <> 'rejected'
    """)


def downgrade():
    op.execute("DROP INDEX reviews_once_idx")
    op.execute("""
        CREATE UNIQUE INDEX reviews_once_idx ON reviews (place_id, author_hash)
        WHERE status <> 'rejected'
    """)
    op.execute("ALTER TABLE users DROP COLUMN google_sub, DROP COLUMN prefs")
