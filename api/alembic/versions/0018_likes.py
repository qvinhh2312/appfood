"""gộp "muốn đi", "đã đi" thành thích; lượt "hữu ích" cho đánh giá; phường của quán"""

from alembic import op

revision = "0018"
down_revision = "0017"


def upgrade():
    # "save" giờ nghĩa là Thích. Quán chỉ có "been" thì thành thích, trừ quán đã bị đánh dấu không
    # thích; không gộp ngược lại được.
    op.execute("""
        INSERT INTO interactions (user_hash, place_id, kind, value, net_hash, updated_at)
        SELECT user_hash, place_id, 'save', value, net_hash, updated_at
        FROM interactions AS been
        WHERE kind = 'been' AND NOT EXISTS (
            SELECT 1 FROM interactions AS other
            WHERE other.user_hash = been.user_hash AND other.place_id = been.place_id
              AND other.kind IN ('save', 'hide')
        )
    """)
    op.execute("DELETE FROM interactions WHERE kind = 'been'")
    # Hai danh sách mặc định chỉ là cách xem "muốn đi", "đã đi": bỏ, kể cả link chia sẻ của chúng.
    op.execute("DELETE FROM lists WHERE kind <> 'custom'")
    op.execute("ALTER TABLE lists DROP COLUMN kind CASCADE")
    op.execute("ALTER TABLE lists ALTER COLUMN name SET NOT NULL")
    op.execute("""
        CREATE TABLE review_helpful (
            review_id uuid NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
            user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (review_id, user_id)
        )
    """)
    op.execute("ALTER TABLE places ADD COLUMN ward varchar(80)")


def downgrade():
    op.execute("ALTER TABLE places DROP COLUMN ward")
    op.execute("DROP TABLE review_helpful")
    op.execute("ALTER TABLE lists ADD COLUMN kind varchar(6) NOT NULL DEFAULT 'custom'")
    op.execute("ALTER TABLE lists ALTER COLUMN name DROP NOT NULL")
