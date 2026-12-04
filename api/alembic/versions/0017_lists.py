"""danh sách đặt tên và link chia sẻ"""

from alembic import op

revision = "0017"
down_revision = "0016"


def upgrade():
    op.execute("""
        CREATE TABLE lists (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            -- "want", "been" là hai danh sách mặc định, quán lấy từ bảng interactions.
            kind varchar(6) NOT NULL CHECK (kind IN ('custom', 'want', 'been')),
            name varchar(60),
            -- Có mã là đang chia sẻ; xoá mã thì link chết.
            share_token varchar(32) UNIQUE,
            created_at timestamptz NOT NULL DEFAULT now(),
            CHECK ((kind = 'custom') = (name IS NOT NULL))
        )
    """)
    op.execute("CREATE INDEX lists_user_idx ON lists (user_id, created_at)")
    op.execute(
        "CREATE UNIQUE INDEX lists_default_idx ON lists (user_id, kind) WHERE kind <> 'custom'"
    )
    op.execute("""
        CREATE TABLE list_items (
            list_id uuid NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            added_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (list_id, place_id)
        )
    """)


def downgrade():
    op.execute("DROP TABLE list_items, lists")
