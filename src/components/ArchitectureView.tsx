import { useState } from 'react';

type ArchTab = 'wireframe' | 'auth' | 'schema' | 'devops';

const POSTGRES_SNIPPET = `-- Core Partitioned Schema (committed in db/schema.sql)
CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('team', 'enterprise', 'sovereign')),
  kms_key_arn TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE messages (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  owner_user_id UUID NOT NULL REFERENCES users(id),
  encrypted_payload BYTEA NOT NULL, -- AES-256-GCM ciphertext
  iv_nonce BYTEA NOT NULL,          -- 96-bit unique IV
  key_fingerprint TEXT NOT NULL,
  folder TEXT NOT NULL,
  smart_folder TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE audit_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL,
  actor_email CITEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  status TEXT NOT NULL,
  prev_chain_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);`;

const K8S_SNIPPET = `# Multi-Region HA & Auto-Scaling (committed in Dockerfile & k8s/deployment.yaml)
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: webmailclient-hpa
  namespace: webmailclient-prod
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: webmailclient-api
  minReplicas: 4
  maxReplicas: 40
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 65`;

export function ArchitectureView() {
  const [tab, setTab] = useState<ArchTab>('wireframe');

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0B0F17] px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
              System Architecture & Deployment Blueprints
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Primary dashboard wireframe, JWT authentication flow, PostgreSQL schema, error matrix, and Kubernetes multi-region HA design.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0">
            {(
              [
                ['wireframe', 'Wireframe & Nav'],
                ['auth', 'Auth & Errors'],
                ['schema', 'PostgreSQL'],
                ['devops', 'Docker & K8s HA'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'wireframe' && (
          <div className="space-y-6">
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 bg-white dark:bg-[#111827] space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                01. Primary User Dashboard Wireframe (1440px Desktop & Responsive Drawer)
              </h2>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 font-mono text-xs">
                <div className="lg:col-span-3 border border-slate-300 dark:border-slate-700 rounded-lg p-3 space-y-3 bg-white dark:bg-[#111827]">
                  <div className="font-semibold text-slate-900 dark:text-white">256px Sidebar Rail</div>
                  <div className="p-2 rounded bg-blue-700 text-white text-center">Primary CTA: Compose</div>
                  <div className="space-y-1 text-slate-600 dark:text-slate-400">
                    <div>1. Mail (Active)</div>
                    <div>2. Overview Dashboard</div>
                    <div>3. Calendar &amp; Tasks</div>
                    <div>4. Real-Time Collaboration</div>
                    <div>5. API, Swagger &amp; Audit</div>
                    <div>6. Architecture Blueprint</div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-500">
                    Mailboxes + Smart Folders + Custom Rules
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-500">
                    Footer: Offline Toggle · Theme · Auth
                  </div>
                </div>

                <div className="lg:col-span-4 border border-slate-300 dark:border-slate-700 rounded-lg p-3 space-y-2.5 bg-white dark:bg-[#111827]">
                  <div className="font-semibold text-slate-900 dark:text-white">390px Thread List Pane</div>
                  <div className="p-2 rounded border border-slate-200 dark:border-slate-700 text-slate-500">
                    Live Search + Segmented Filters (All | Unread | E2EE | Starred)
                  </div>
                  <div className="p-2.5 rounded border border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30">
                    Selected Thread · Avatar · Timestamp · AES-256-GCM
                  </div>
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500">
                    Thread Item · Unboxed Metadata · Domain
                  </div>
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500">
                    Thread Item · Offline Queue Indicator
                  </div>
                </div>

                <div className="lg:col-span-5 border border-slate-300 dark:border-slate-700 rounded-lg p-3 flex flex-col justify-between gap-3 bg-white dark:bg-[#111827]">
                  <div className="space-y-2.5">
                    <div className="font-semibold text-slate-900 dark:text-white">Fluid Reading &amp; E2EE Inspector</div>
                    <div className="p-2 rounded border border-slate-200 dark:border-slate-700 text-slate-500">
                      Actions: Star · Archive · Delete · Create Task · Schedule · Inspect Cipher
                    </div>
                    <div className="p-2 rounded border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400">
                      Verified AES-256-GCM · Fingerprint A4F8-92C1...
                    </div>
                    <div className="p-4 rounded border border-slate-200 dark:border-slate-800 text-slate-500">
                      Decrypted Message Prose (max 70ch measure) + Encrypted Cloud Attachments
                    </div>
                  </div>
                  <div className="p-2 rounded border border-slate-200 dark:border-slate-700 text-slate-500">
                    Sticky Footer: Inline Encrypted Quick-Reply Composer
                  </div>
                </div>
              </div>
            </section>

            <section className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 bg-white dark:bg-[#111827] space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                02. Primary Navigation Hierarchy
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600 dark:text-slate-300">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-white">Workspace Views</p>
                  <p>Mail · Overview Dashboard · Calendar &amp; Tasks · Collaboration · API &amp; Audit · Architecture</p>
                </div>
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-white">Smart Organization</p>
                  <p>Priority Queue · Encrypted Vault · Team Shared · Reports &amp; Digests · User Custom Rules</p>
                </div>
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-white">Accessibility &amp; Offline</p>
                  <p>Light/Dark Theme · Compact/Comfortable Density · Offline Queue Mode · Mobile Drawer</p>
                </div>
              </div>
            </section>
          </div>
        )}

        {tab === 'auth' && (
          <div className="space-y-6">
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 bg-white dark:bg-[#111827] space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                01. Authentication & Zero-Knowledge Key Derivation Flow
              </h2>
              <ol className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                {[
                  ['Step 1: Identity Sign-In', 'Client authenticates via Google OAuth / Firebase Auth popup with email verification check.'],
                  ['Step 2: Scoped JWT Exchange', 'Backend /api/v1/auth/token signs an HS256 Bearer JWT with least-privilege scopes kept in memory only.'],
                  ['Step 3: Client E2EE Key', 'Web Crypto PBKDF2 derives an AES-256-GCM key locally; plaintext never leaves the client unsealed.'],
                  ['Step 4: Audited Execution', 'Every /api/v1/* request validates JWT signature, enforces ownership, and appends an audit log entry.'],
                ].map(([title, desc]) => (
                  <li key={title} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{desc}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#111827]">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  02. Standardized RFC-7807 Error Handling Matrix
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">HTTP Status</th>
                      <th className="px-4 py-2.5 font-medium">Error Code</th>
                      <th className="px-4 py-2.5 font-medium">Trigger &amp; Recovery Strategy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[
                      ['400 Bad Request', 'VALIDATION_ERROR', 'Schema or field validation failed; returns structured fields map for inline form feedback.'],
                      ['401 Unauthorized', 'UNAUTHORIZED', 'Missing, malformed, or expired Bearer JWT; client triggers silent token rotation.'],
                      ['403 Forbidden', 'FORBIDDEN', 'Valid token lacks required scope or resource ownership; recorded in immutable audit trail.'],
                      ['404 Not Found', 'NOT_FOUND', 'Requested message, task, or domain ID does not exist in tenant scope.'],
                      ['429 Too Many Requests', 'RATE_LIMITED', 'Per-token burst limit exceeded; returns Retry-After header with exponential backoff guidance.'],
                      ['500 Internal Error', 'INTERNAL_ERROR', 'Sanitized opaque detail with correlation X-Request-Id header; stack traces never leaked to clients.'],
                    ].map(([status, code, desc]) => (
                      <tr key={code}>
                        <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-white whitespace-nowrap">{status}</td>
                        <td className="px-4 py-2.5 font-mono text-blue-700 dark:text-blue-400 whitespace-nowrap">{code}</td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === 'schema' && (
          <section className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 bg-white dark:bg-[#111827] space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Scalable PostgreSQL 16+ Relational Schema (db/schema.sql)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Range-partitioned messages and audit_logs tables, blind-index search support, custom domain verification tables, and UUID tenant isolation.
              </p>
            </div>
            <pre className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-relaxed">
              {POSTGRES_SNIPPET}
            </pre>
          </section>
        )}

        {tab === 'devops' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                ['Multi-Stage Docker Image', 'Non-root Node 22 Alpine runtime (Dockerfile) with /api/v1/health probe and reproducible CI builds.'],
                ['Kubernetes HPA Auto-Scaling', 'Scales 4 to 40 replicas across availability zones (k8s/deployment.yaml) on 65% CPU / 75% memory targets with zero-downtime rolling updates.'],
                ['Cross-Region Active-Active HA', 'Global Anycast ingress routes between US-East and EU-West clusters with synchronous database failover and PodDisruptionBudget (minAvailable: 3).'],
              ].map(([title, desc]) => (
                <div key={title} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    {title}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>

            <section className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 bg-white dark:bg-[#111827] space-y-3">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Kubernetes HorizontalPodAutoscaler &amp; Zero-Downtime Rollout (k8s/deployment.yaml)
              </h2>
              <pre className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-relaxed">
                {K8S_SNIPPET}
              </pre>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
