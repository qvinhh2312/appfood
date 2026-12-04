"""điểm từng khía cạnh đọc từ chữ đánh giá"""

from alembic import op

revision = "0010"
down_revision = "0009"


def upgrade():
    op.execute("ALTER TABLE reviews ADD COLUMN aspects jsonb")


def downgrade():
    op.execute("ALTER TABLE reviews DROP COLUMN aspects")
