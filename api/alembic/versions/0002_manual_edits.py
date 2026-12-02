"""theo dõi dữ liệu nhập tay"""

from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade():
    # edited_fields: trường đã sửa tay, job nhập OSM không được ghi đè.
    op.execute("ALTER TABLE places ADD COLUMN edited_fields text[] NOT NULL DEFAULT '{}'")
    op.execute("ALTER TABLE places ADD COLUMN verified_at timestamptz")


def downgrade():
    op.execute("ALTER TABLE places DROP COLUMN verified_at")
    op.execute("ALTER TABLE places DROP COLUMN edited_fields")
