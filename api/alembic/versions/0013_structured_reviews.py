"""đánh giá theo tiêu chí, sửa được, và đánh dấu tài khoản đội khảo sát"""

from alembic import op

revision = "0013"
down_revision = "0012"


def upgrade():
    # criteria: {"wifi": true, "quietness": false}; không có khoá là "không để ý".
    op.execute("""
        ALTER TABLE reviews
            ADD COLUMN criteria jsonb,
            ADD COLUMN criteria_version smallint,
            ADD COLUMN updated_at timestamptz
    """)
    # Đánh giá của đội khảo sát có nhãn riêng và không tính vào chỉ tiêu pilot.
    op.execute("ALTER TABLE users ADD COLUMN team boolean NOT NULL DEFAULT false")


def downgrade():
    op.execute("ALTER TABLE users DROP COLUMN team")
    op.execute(
        "ALTER TABLE reviews DROP COLUMN criteria, DROP COLUMN criteria_version, "
        "DROP COLUMN updated_at"
    )
