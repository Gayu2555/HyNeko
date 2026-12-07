-- Skema DB untuk st-core (PostgreSQL)
CREATE TABLE IF NOT EXISTS documents (
    user_handle  TEXT NOT NULL,
    type         TEXT NOT NULL,
    id           TEXT NOT NULL,
    data         JSONB NOT NULL,
    created_at   BIGINT NOT NULL,
    updated_at   BIGINT NOT NULL,
    PRIMARY KEY (user_handle, type, id)
);
CREATE INDEX IF NOT EXISTS idx_documents_user_type ON documents (user_handle, type);