-- webmailclient.ai — Production Scalable PostgreSQL 16+ Schema Blueprint
-- Designed for multi-tenant isolation, end-to-end encrypted payloads, full-text search,
-- range-partitioned audit compliance logs, and cross-region read replicas.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "citext";

-- 1. Organizations & Custom Domains
CREATE TABLE organizations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  plan_tier         TEXT NOT NULL CHECK (plan_tier IN ('team', 'enterprise', 'sovereign')),
  kms_key_arn       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE custom_domains (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  domain            CITEXT NOT NULL UNIQUE,
  spf_verified      BOOLEAN NOT NULL DEFAULT FALSE,
  dkim_selector     TEXT NOT NULL DEFAULT 'wmc2026',
  dkim_verified     BOOLEAN NOT NULL DEFAULT FALSE,
  dmarc_policy      TEXT NOT NULL DEFAULT 'p=quarantine' CHECK (dmarc_policy IN ('p=none', 'p=quarantine', 'p=reject')),
  e2ee_policy       TEXT NOT NULL DEFAULT 'enforce' CHECK (e2ee_policy IN ('enforce', 'optional')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users & Public Key Directory (E2EE)
CREATE TABLE users (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  external_auth_uid     TEXT NOT NULL UNIQUE,
  email                 CITEXT NOT NULL UNIQUE,
  display_name          TEXT NOT NULL,
  role                  TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member', 'auditor')),
  timezone              TEXT NOT NULL DEFAULT 'UTC',
  public_key_pem        TEXT NOT NULL,
  key_fingerprint       TEXT NOT NULL,
  preferences_json      JSONB NOT NULL DEFAULT '{"theme":"light","density":"comfortable"}'::jsonb,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Encrypted Messages (Range-partitioned by created_at for horizontal scale)
CREATE TABLE messages (
  id                    UUID NOT NULL DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  owner_user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id             UUID NOT NULL,
  sender_email          CITEXT NOT NULL,
  recipient_emails      CITEXT[] NOT NULL,
  subject_blind_index   TEXT NOT NULL,
  encrypted_payload     BYTEA NOT NULL, -- AES-256-GCM ciphertext
  iv_nonce              BYTEA NOT NULL, -- 96-bit unique nonce
  key_fingerprint       TEXT NOT NULL,
  folder                TEXT NOT NULL CHECK (folder IN ('inbox', 'sent', 'drafts', 'archive', 'snoozed', 'trash')),
  smart_folder          TEXT NOT NULL CHECK (smart_folder IN ('priority', 'encrypted', 'team', 'updates', 'general')),
  is_encrypted          BOOLEAN NOT NULL DEFAULT TRUE,
  is_read               BOOLEAN NOT NULL DEFAULT FALSE,
  is_starred            BOOLEAN NOT NULL DEFAULT FALSE,
  priority              TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('high', 'normal', 'low')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE INDEX idx_messages_owner_folder ON messages (owner_user_id, folder, created_at DESC);
CREATE INDEX idx_messages_smart_folder ON messages (owner_user_id, smart_folder, is_read);
CREATE INDEX idx_messages_thread ON messages (thread_id, created_at ASC);

-- 4. Smart Folder Deterministic Rules
CREATE TABLE smart_folder_rules (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                  TEXT NOT NULL,
  match_field           TEXT NOT NULL CHECK (match_field IN ('sender', 'subject', 'domain', 'encryption')),
  match_value           TEXT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Calendar Events & Synchronized Tasks
CREATE TABLE calendar_events (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  owner_user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title                 TEXT NOT NULL,
  start_at              TIMESTAMPTZ NOT NULL,
  end_at                TIMESTAMPTZ NOT NULL,
  timezone              TEXT NOT NULL DEFAULT 'UTC',
  location_encrypted    BYTEA,
  linked_message_id     UUID,
  is_encrypted          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE workspace_tasks (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  owner_user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assignee_user_id      UUID REFERENCES users(id),
  title                 TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done', 'archived')),
  priority              TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  due_date              DATE,
  linked_message_id     UUID,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Third-Party API Keys & Webhooks
CREATE TABLE api_keys (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by_user_id    UUID NOT NULL REFERENCES users(id),
  name                  TEXT NOT NULL,
  key_prefix            TEXT NOT NULL,
  key_hash              TEXT NOT NULL UNIQUE,
  scopes                TEXT[] NOT NULL,
  revoked_at            TIMESTAMPTZ,
  last_used_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Immutable Compliance Audit Logs (Append-only partitioned table)
CREATE TABLE audit_logs (
  id                    UUID NOT NULL DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL,
  actor_email           CITEXT NOT NULL,
  action                TEXT NOT NULL,
  resource              TEXT NOT NULL,
  http_method           TEXT NOT NULL,
  status                TEXT NOT NULL CHECK (status IN ('success', 'denied', 'warning')),
  ip_hash               TEXT NOT NULL,
  request_id            TEXT NOT NULL,
  prev_chain_hash       TEXT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE INDEX idx_audit_logs_org_time ON audit_logs (org_id, created_at DESC);
