"""nguồn gốc của bản ghi lấy từ Overture: bộ dữ liệu nào, ghi ngày nào"""

from alembic import op

revision = "0020"
down_revision = "0019"


def upgrade():
    # data_updated_at là ngày app lấy dữ liệu về, không nói được nguồn cũ tới đâu.
    op.execute("ALTER TABLE places ADD COLUMN origin varchar(64), ADD COLUMN source_date date")


def downgrade():
    op.execute("ALTER TABLE places DROP COLUMN origin, DROP COLUMN source_date")
