"""máy tự kiểm quán: điểm tin cậy, kết quả từng phép kiểm, thứ tự cần người xem"""

from alembic import op

revision = "0019"
down_revision = "0018"


def upgrade():
    # Tách khỏi verified_at: máy khớp nguồn không phải người đã kiểm tại quán.
    op.execute("""
        ALTER TABLE places
            ADD COLUMN auto_status varchar(8),
            ADD COLUMN auto_score smallint,
            ADD COLUMN auto_priority integer,
            ADD COLUMN auto_checks jsonb,
            ADD COLUMN auto_checked_at timestamptz
    """)
    op.execute("CREATE INDEX places_auto_queue ON places (auto_status, auto_priority DESC)")


def downgrade():
    op.execute("DROP INDEX places_auto_queue")
    op.execute("""
        ALTER TABLE places
            DROP COLUMN auto_status, DROP COLUMN auto_score, DROP COLUMN auto_priority,
            DROP COLUMN auto_checks, DROP COLUMN auto_checked_at
    """)
