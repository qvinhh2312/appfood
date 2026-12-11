"""số nguồn độc lập cùng ghi một nơi, và kết quả đối chiếu với danh sách trên web của chuỗi"""

from alembic import op

revision = "0021"
down_revision = "0020"


def upgrade():
    # source_count do app/jobs/auto_verify.py ghi; NULL = chưa đối chiếu.
    # chain_listed do app/jobs/import_chains.py ghi: {"brand", "listed", "m", "day"}.
    op.execute("ALTER TABLE places ADD COLUMN source_count smallint, ADD COLUMN chain_listed jsonb")


def downgrade():
    op.execute("ALTER TABLE places DROP COLUMN source_count, DROP COLUMN chain_listed")
