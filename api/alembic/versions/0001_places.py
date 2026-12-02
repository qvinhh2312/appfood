"""places và place_attributes"""

from alembic import op

revision = "0001"
down_revision = None


def upgrade():
    for ext in ("postgis", "vector", "unaccent"):
        op.execute(f"CREATE EXTENSION IF NOT EXISTS {ext}")
    op.execute("""
        CREATE TABLE places (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            source varchar(16) NOT NULL,
            source_id varchar(64) NOT NULL,
            google_place_id varchar(255),
            name text NOT NULL,
            category varchar(32) NOT NULL,
            sub_tags text[] NOT NULL DEFAULT '{}',
            geom geography(Point, 4326) NOT NULL,
            address text,
            price_level smallint,
            opening_hours jsonb,
            open_minutes int4multirange,
            status varchar(16) NOT NULL DEFAULT 'open'
                CHECK (status IN ('open', 'closed_temp', 'closed_perm')),
            trust_score double precision,
            data_updated_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (source, source_id)
        )
    """)
    op.execute("CREATE INDEX places_geom_idx ON places USING gist (geom)")
    op.execute("CREATE INDEX places_category_idx ON places (category)")
    op.execute("""
        CREATE TABLE place_attributes (
            place_id uuid NOT NULL REFERENCES places(id) ON DELETE CASCADE,
            key varchar(64) NOT NULL,
            source varchar(16) NOT NULL,
            value text NOT NULL DEFAULT 'true',
            confidence double precision NOT NULL DEFAULT 1,
            PRIMARY KEY (place_id, key, source)
        )
    """)
    op.execute("CREATE INDEX place_attributes_key_idx ON place_attributes (key, place_id)")


def downgrade():
    op.execute("DROP TABLE place_attributes")
    op.execute("DROP TABLE places")
