"""cách liên lạc người đề xuất để lại, để người quản trị hỏi lại khi cần"""

from alembic import op

revision = "0023"
down_revision = "0022"


def upgrade():
    op.execute("ALTER TABLE place_suggestions ADD COLUMN contact text")


def downgrade():
    op.execute("ALTER TABLE place_suggestions DROP COLUMN contact")
