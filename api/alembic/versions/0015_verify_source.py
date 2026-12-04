"""ghi nguồn của lần kiểm quán gần nhất"""

from alembic import op

revision = "0015"
down_revision = "0014"


def upgrade():
    # seen | asked | sign | remote; trống là lần kiểm không ghi nguồn.
    op.execute("ALTER TABLE places ADD COLUMN verify_source varchar(8)")


def downgrade():
    op.execute("ALTER TABLE places DROP COLUMN verify_source")
