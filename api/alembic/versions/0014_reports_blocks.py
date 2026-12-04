"""báo sai, báo cáo đánh giá và người dùng, chặn, nhật ký thao tác quản trị"""

from alembic import op

revision = "0014"
down_revision = "0013"


def upgrade():
    op.execute("""
        CREATE TABLE reports (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            kind varchar(8) NOT NULL CHECK (kind IN ('place', 'review', 'person')),
            place_id uuid REFERENCES places(id) ON DELETE CASCADE,
            review_id uuid REFERENCES reviews(id) ON DELETE CASCADE,
            person_id uuid REFERENCES users(id) ON DELETE CASCADE,
            reason varchar(24) NOT NULL,
            note varchar(300),
            -- Khách thì để trống; xoá tài khoản là xoá luôn báo cáo đã gửi.
            reporter_id uuid REFERENCES users(id) ON DELETE CASCADE,
            reporter_hash varchar(64) NOT NULL,
            net_hash varchar(64) NOT NULL,
            status varchar(10) NOT NULL DEFAULT 'open'
                CHECK (status IN ('open', 'done', 'dismissed')),
            created_at timestamptz NOT NULL DEFAULT now(),
            resolved_at timestamptz,
            CHECK (num_nonnulls(place_id, review_id, person_id) = 1)
        )
    """)
    # Mỗi người một báo cáo đang mở cho một đối tượng; gửi nữa thì ghi đè.
    op.execute("""
        CREATE UNIQUE INDEX reports_once_idx
            ON reports (reporter_hash, (coalesce(place_id, review_id, person_id)))
            WHERE status = 'open'
    """)
    op.execute("CREATE INDEX reports_status_idx ON reports (status, created_at)")
    op.execute("""
        CREATE TABLE blocks (
            blocker_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            blocked_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (blocker_id, blocked_id),
            CHECK (blocker_id <> blocked_id)
        )
    """)
    op.execute("CREATE INDEX blocks_blocked_idx ON blocks (blocked_id)")
    op.execute("""
        CREATE TABLE admin_actions (
            id bigserial PRIMARY KEY,
            action varchar(32) NOT NULL,
            target_id uuid,
            detail jsonb,
            at timestamptz NOT NULL DEFAULT now()
        )
    """)


def downgrade():
    op.execute("DROP TABLE admin_actions, blocks, reports")
