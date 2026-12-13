"""quán đề xuất loại khác (tạp hóa, trạm xăng...): người dùng tự ghi, admin chọn loại khi duyệt"""

from alembic import op

revision = "0024"
down_revision = "0023"


def upgrade():
    op.execute("ALTER TABLE place_suggestions DROP CONSTRAINT place_suggestions_category_check")
    op.execute(
        "ALTER TABLE place_suggestions ADD CONSTRAINT place_suggestions_category_check "
        "CHECK (category IN ('restaurant', 'cafe', 'other'))"
    )
    op.execute("ALTER TABLE place_suggestions ADD COLUMN kind_note text")


def downgrade():
    op.execute("DELETE FROM place_suggestions WHERE category = 'other'")
    op.execute("ALTER TABLE place_suggestions DROP COLUMN kind_note")
    op.execute("ALTER TABLE place_suggestions DROP CONSTRAINT place_suggestions_category_check")
    op.execute(
        "ALTER TABLE place_suggestions ADD CONSTRAINT place_suggestions_category_check "
        "CHECK (category IN ('restaurant', 'cafe'))"
    )
