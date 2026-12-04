"""tài khoản, phiên đăng nhập, ghi chú quán, lịch sử chat và đánh giá theo tài khoản"""

from alembic import op

revision = "0008"
down_revision = "0007"


def upgrade():
    # device_hash: mã băm của mã máy gắn với tài khoản, để quán đã lưu đi theo người dùng.
    op.execute("""
        CREATE TABLE users (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            email varchar(254) NOT NULL UNIQUE,
            password_hash text NOT NULL,
            name varchar(40) NOT NULL,
            birth_year smallint NOT NULL,
            gender varchar(8),
            likes text[] NOT NULL DEFAULT '{}',
            note varchar(200),
            device uuid NOT NULL UNIQUE,
            device_hash varchar(64) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE sessions (
            token_hash varchar(64) PRIMARY KEY,
            user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at timestamptz NOT NULL
        )
    """)
    op.execute("CREATE INDEX sessions_user_idx ON sessions (user_id)")
    op.execute("""
        CREATE TABLE place_notes (
            user_hash varchar(64) NOT NULL,
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            note varchar(300) NOT NULL,
            updated_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (user_hash, place_id)
        )
    """)
    # log: những gì đã hiện trên màn hình, để mở lại cuộc cũ.
    op.execute("""
        ALTER TABLE conversations
            ADD COLUMN user_id uuid REFERENCES users(id) ON DELETE CASCADE,
            ADD COLUMN title varchar(120),
            ADD COLUMN log jsonb NOT NULL DEFAULT '[]'
    """)
    op.execute("CREATE INDEX conversations_user_idx ON conversations (user_id, updated_at DESC)")
    op.execute("ALTER TABLE reviews ADD COLUMN user_id uuid REFERENCES users(id) ON DELETE CASCADE")
    op.execute("CREATE INDEX reviews_user_idx ON reviews (user_id)")


def downgrade():
    op.execute("ALTER TABLE reviews DROP COLUMN user_id")
    op.execute("ALTER TABLE conversations DROP COLUMN user_id, DROP COLUMN title, DROP COLUMN log")
    op.execute("DROP TABLE place_notes")
    op.execute("DROP TABLE sessions")
    op.execute("DROP TABLE users")
