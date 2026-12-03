"""tương tác ẩn danh để gợi ý theo gu"""

from alembic import op

revision = "0006"
down_revision = "0005"


def upgrade():
    # user_hash là mã băm của mã ngẫu nhiên trên máy người dùng, net_hash là mã băm của IP.
    op.execute("""
        CREATE TABLE interactions (
            user_hash varchar(64) NOT NULL,
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            kind varchar(16) NOT NULL,
            value smallint,
            net_hash varchar(64) NOT NULL,
            updated_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (user_hash, place_id, kind)
        )
    """)
    op.execute("CREATE INDEX interactions_place_idx ON interactions (place_id)")


def downgrade():
    op.execute("DROP TABLE interactions")
