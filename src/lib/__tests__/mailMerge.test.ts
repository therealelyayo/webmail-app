import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkBccBatches,
  createRecipientFromEmail,
  extractEmailDomain,
  extractEmailDomainName,
  extractEmailUsername,
  parseAddressList,
  parseMailMergeRecipients,
  renderMergeTemplate,
} from '../mailMerge.ts';

test('extractEmailDomainName extracts "mail" from any@mail.com and "shell" from any@shell.com', () => {
  assert.equal(extractEmailDomainName('any@mail.com'), 'mail');
  assert.equal(extractEmailDomainName('any@shell.com'), 'shell');
  assert.equal(extractEmailDomainName('alice@sub.shell.co.uk'), 'shell');
  assert.equal(extractEmailDomainName('ops@acme-corp.io'), 'acme-corp');
  assert.equal(extractEmailDomain('any@shell.com'), 'shell.com');
  assert.equal(extractEmailUsername('you@mail.com'), 'you');
  assert.equal(extractEmailUsername('any@shell.com'), 'any');
});

test('renderMergeTemplate resolves {{you}}, {{domain_name}}, {{mail}}, {{domain}}, and {{email}}', () => {
  const mailRec = createRecipientFromEmail('you@mail.com');
  assert.equal(
    renderMergeTemplate('Hi {{you}} from {{domain_name}} ({{mail}} / {{domain}} / {{email}})', mailRec),
    'Hi you from mail (mail / mail.com / you@mail.com)'
  );

  const shellRec = createRecipientFromEmail('any@shell.com');
  assert.equal(
    renderMergeTemplate('Hello {{you}} at {{mail}} — {{domain_name}} ({{email}})', shellRec),
    'Hello any at shell — shell (any@shell.com)'
  );
});

test('parseMailMergeRecipients parses CSV with headers, deduplicates, and captures custom columns', () => {
  const csv = [
    'email,name,company,role',
    'alice@acme.io,Alice Chen,Acme Corp,Security Lead',
    'bob@nordic.se,"Bob, Jr.",Nordic Ops,CTO',
    'ALICE@acme.io,Alice Duplicate,Acme Corp,Lead',
    'not-an-email,Bad Row,Broken,None',
  ].join('\n');

  const res = parseMailMergeRecipients(csv);
  assert.equal(res.recipients.length, 2);
  assert.equal(res.duplicateCount, 1);
  assert.equal(res.invalidEntries.length, 1);
  assert.deepEqual(res.customHeaders, ['role']);

  assert.equal(res.recipients[0].email, 'alice@acme.io');
  assert.equal(res.recipients[0].firstName, 'Alice');
  assert.equal(res.recipients[0].domainName, 'acme');
  assert.equal(res.recipients[0].company, 'Acme Corp');
  assert.equal(res.recipients[0].customFields.role, 'Security Lead');

  assert.equal(res.recipients[1].email, 'bob@nordic.se');
  assert.equal(res.recipients[1].name, 'Bob, Jr.');
});

test('parseMailMergeRecipients parses headerless mixed lines, angle-bracket names, and comma lists', () => {
  const raw = [
    'Elena Rostova <elena@webmailclient.ai>',
    'Marcus Vance, marcus@partner.io, Partner Co',
    'carol@example.org, dave@example.org',
  ].join('\n');

  const res = parseMailMergeRecipients(raw);
  assert.equal(res.invalidEntries.length, 0);
  assert.equal(res.recipients.length, 4);
  assert.equal(res.recipients[0].name, 'Elena Rostova');
  assert.equal(res.recipients[0].firstName, 'Elena');
  assert.equal(res.recipients[1].name, 'Marcus Vance');
  assert.equal(res.recipients[1].company, 'Partner Co');
  assert.equal(res.recipients[2].firstName, 'Carol');
  assert.equal(res.recipients[3].email, 'dave@example.org');
});

test('renderMergeTemplate substitutes standard and custom CSV placeholders safely', () => {
  const { recipients } = parseMailMergeRecipients(
    'email,name,company,tier\nalice@acme.io,Alice Chen,Acme Corp,Enterprise'
  );
  const rendered = renderMergeTemplate(
    'Hi {{first_name}} from {{company}} ({{tier}}) — sent to {{email}} {{missing_key}}',
    recipients[0]
  );
  assert.equal(rendered, 'Hi Alice from Acme Corp (Enterprise) — sent to alice@acme.io ');
});

test('chunkBccBatches splits recipients into safe batches and parseAddressList cleans CC/BCC strings', () => {
  const items = Array.from({ length: 120 }, (_, i) => `user${i}@example.com`);
  const batches = chunkBccBatches(items, 50);
  assert.equal(batches.length, 3);
  assert.equal(batches[0].length, 50);
  assert.equal(batches[1].length, 50);
  assert.equal(batches[2].length, 20);

  const parsed = parseAddressList('Alice <alice@acme.io>, bob@acme.io; invalid-token; ALICE@acme.io');
  assert.deepEqual(parsed, ['alice@acme.io', 'bob@acme.io']);
});
