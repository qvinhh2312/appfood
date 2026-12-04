"""đếm lượt xem và hỏi đường theo quán và ngày"""

from alembic import op

revision = "0007"
down_revision = "0006"


def upgrade():
    op.execute("""
        CREATE TABLE place_counts (
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            day date NOT NULL,
            views integer NOT NULL DEFAULT 0,
            directions integer NOT NULL DEFAULT 0,
            PRIMARY KEY (place_id, day)
        )
    """)
    op.execute("CREATE INDEX place_counts_day_idx ON place_counts (day)")


def downgrade():
    op.execute("DROP TABLE place_counts")
