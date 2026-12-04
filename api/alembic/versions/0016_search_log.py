"""log lượt tìm: phiên, danh sách đã hiện và người dùng chạm gì trong đó"""

from alembic import op

revision = "0016"
down_revision = "0015"


def upgrade():
    op.execute("""
        CREATE TABLE search_sessions (
            id uuid PRIMARY KEY,
            source varchar(8) NOT NULL CHECK (source IN ('box', 'criteria', 'chat')),
            -- Mã máy đã băm, chỉ khi người tìm đăng nhập hoặc đã đồng ý ghi nhớ gu.
            actor varchar(64),
            query varchar(100),
            filters jsonb,
            -- Làm tròn ba chữ số, khoảng 100 m.
            lat numeric(6, 3) NOT NULL,
            lng numeric(6, 3) NOT NULL,
            radius_m int NOT NULL,
            results int NOT NULL,
            took_ms int,
            ranking_version varchar(24) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX search_sessions_time_idx ON search_sessions (created_at)")
    op.execute("CREATE INDEX search_sessions_actor_idx ON search_sessions (actor, created_at)")
    op.execute("""
        CREATE TABLE search_impressions (
            session_id uuid NOT NULL REFERENCES search_sessions(id) ON DELETE CASCADE,
            position smallint NOT NULL,
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            score real,
            reason varchar(300),
            PRIMARY KEY (session_id, position)
        )
    """)
    op.execute("""
        CREATE TABLE search_events (
            session_id uuid NOT NULL REFERENCES search_sessions(id) ON DELETE CASCADE,
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            kind varchar(10) NOT NULL
                CHECK (kind IN ('open', 'directions', 'save', 'been', 'share', 'dismiss')),
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (session_id, place_id, kind)
        )
    """)


def downgrade():
    op.execute("DROP TABLE search_events, search_impressions, search_sessions")
