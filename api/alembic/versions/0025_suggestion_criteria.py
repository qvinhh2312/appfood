"""quán đề xuất: tick tiêu chí và điều "hợp để làm gì" người dùng tự ghi"""

from alembic import op

revision = "0025"
down_revision = "0024"


def upgrade():
    op.execute("ALTER TABLE place_suggestions ADD COLUMN criteria jsonb")
    op.execute("ALTER TABLE place_suggestions ADD COLUMN purpose_note text")


def downgrade():
    op.execute("ALTER TABLE place_suggestions DROP COLUMN purpose_note")
    op.execute("ALTER TABLE place_suggestions DROP COLUMN criteria")
