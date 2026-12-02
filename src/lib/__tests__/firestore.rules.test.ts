import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesSource = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));

test('firestore.rules starts with global default-deny catch-all', () => {
  assert.match(rulesSource, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('firestore.rules covers every collection declared in firebase-blueprint.json', () => {
  const paths = Object.keys(blueprint.firestore);
  for (const collectionPath of paths) {
    assert.ok(
      rulesSource.includes(`match ${collectionPath}`),
      `Missing match block for ${collectionPath}`
    );
  }
});

test('firestore.rules enforces email_verified on admin email and avoids blanket reads', () => {
  assert.ok(rulesSource.includes('request.auth.token.email_verified == true'));
  assert.ok(!/allow read:\s*if\s*isSignedIn\(\);/.test(rulesSource));
  assert.ok(!/allow list:\s*if\s*isSignedIn\(\);/.test(rulesSource));
});

test('firestore.rules enforces immutable audit logs and terminal state lock on archived tasks', () => {
  assert.match(rulesSource, /match \/auditLogs\/\{logId\}[\s\S]*?allow update: if false;/);
  assert.ok(rulesSource.includes("existing().status != 'archived'"));
});
