import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySmartFiltersToMailbox,
  classifyMessage,
  computeFolderCounts,
  evaluateSmartFiltersForMessage,
  filterMessages,
  matchesCustomRule,
  matchesPattern,
  previewRuleMatches,
} from '../smartFolders';
import type { EmailMessage, SmartFolderRule } from '../../types/workspace';

const sampleMessages: EmailMessage[] = [
  {
    id: 'm1',
    ownerId: 'u1',
    senderName: 'Elena Rostova',
    senderEmail: 'elena@webmailclient.ai',
    recipientEmail: 'team@webmailclient.ai',
    subject: 'URGENT: Security audit sign-off required',
    preview: 'Please review the SOC2 controls.',
    body: 'Please review the SOC2 controls before Friday.',
    encryptedPayload: 'cipher1',
    iv: 'iv1',
    keyFingerprint: 'AAAA-BBBB-CCCC-DDDD-EEEE',
    folder: 'inbox',
    smartFolder: 'priority',
    isEncrypted: true,
    isRead: false,
    isStarred: true,
    priority: 'high',
    domain: 'webmailclient.ai',
    createdAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
  },
  {
    id: 'm2',
    ownerId: 'u1',
    senderName: 'Marcus Chen',
    senderEmail: 'marcus@acme-corp.io',
    recipientEmail: 'team@webmailclient.ai',
    subject: 'Weekly infrastructure digest',
    preview: 'Cluster uptime was 99.995%.',
    body: 'Cluster uptime was 99.995% across all regions.',
    encryptedPayload: '',
    iv: '',
    keyFingerprint: '',
    folder: 'inbox',
    smartFolder: 'updates',
    isEncrypted: false,
    isRead: true,
    isStarred: false,
    priority: 'low',
    domain: 'acme-corp.io',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'm3',
    ownerId: 'u1',
    senderName: 'Sara Lindqvist',
    senderEmail: 'sara@nordicops.se',
    recipientEmail: 'team@webmailclient.ai',
    subject: 'Q1 Roadmap Draft',
    preview: 'Sharing early milestones.',
    body: 'Sharing early milestones for Q1.',
    encryptedPayload: 'cipher3',
    iv: 'iv3',
    keyFingerprint: '1111-2222-3333-4444-5555',
    folder: 'sent',
    smartFolder: 'team',
    isEncrypted: true,
    isRead: true,
    isStarred: false,
    priority: 'normal',
    domain: 'nordicops.se',
    createdAt: '2026-12-02T12:00:00.000Z',
    updatedAt: '2026-12-02T12:00:00.000Z',
  },
];

test('classifyMessage routes urgent security messages to priority smart folder', () => {
  const result = classifyMessage({
    subject: 'Urgent security incident response',
    body: 'Immediate rotation needed.',
    senderEmail: 'sec@external.org',
    isEncrypted: true,
  });
  assert.equal(result.smartFolder, 'priority');
  assert.equal(result.priority, 'high');
});

test('classifyMessage routes internal team domain mail to team folder', () => {
  const result = classifyMessage({
    subject: 'Architecture sync notes',
    body: 'Attached notes from today.',
    senderEmail: 'marcus@webmailclient.ai',
    isEncrypted: true,
  });
  assert.equal(result.smartFolder, 'team');
  assert.equal(result.priority, 'normal');
});

test('filterMessages filters by smart folder, search query, and unread status', () => {
  const encrypted = filterMessages(sampleMessages, { smartFolder: 'encrypted' });
  assert.equal(encrypted.length, 2);
  assert.equal(encrypted[0].id, 'm3');

  const unreadInbox = filterMessages(sampleMessages, { folder: 'inbox', onlyUnread: true });
  assert.equal(unreadInbox.length, 1);
  assert.equal(unreadInbox[0].id, 'm1');

  const searched = filterMessages(sampleMessages, { searchQuery: '99.995' });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, 'm2');
});

test('matchesPattern handles contains, exact, and safe wildcard patterns', () => {
  assert.equal(matchesPattern('sara@nordicops.se', '*@nordicops.se', 'wildcard'), true);
  assert.equal(matchesPattern('sara@acme-corp.io', '*@nordicops.se', 'wildcard'), false);
  assert.equal(matchesPattern('Weekly infrastructure digest', 'weekly*digest', 'wildcard'), true);
  assert.equal(matchesPattern('Q1 Roadmap Draft', 'q1 roadmap draft', 'exact'), true);
  assert.equal(matchesPattern('Q1 Roadmap Draft', 'q1 roadmap', 'exact'), false);
});

test('matchesCustomRule evaluates keyword, sender, subject, and domain rules', () => {
  const domainRule: SmartFolderRule = {
    id: 'r1',
    name: 'Nordic Ops',
    matchField: 'domain',
    matchMode: 'contains',
    matchValue: 'nordicops.se',
    targetFolder: 'inbox',
    enabled: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(matchesCustomRule(sampleMessages[2], domainRule), true);
  assert.equal(matchesCustomRule(sampleMessages[0], domainRule), false);

  const keywordRule: SmartFolderRule = {
    id: 'r2',
    name: 'Archive Digests',
    matchField: 'keyword',
    matchMode: 'contains',
    matchValue: 'invoice, 99.995%',
    targetFolder: 'archive',
    enabled: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(matchesCustomRule(sampleMessages[1], keywordRule), true);
  assert.equal(matchesCustomRule(sampleMessages[0], keywordRule), false);

  const senderWildcard: SmartFolderRule = {
    id: 'r3',
    name: 'Snooze Marcus',
    matchField: 'sender',
    matchMode: 'wildcard',
    matchValue: 'marcus@*.io',
    targetFolder: 'snoozed',
    enabled: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(matchesCustomRule(sampleMessages[1], senderWildcard), true);
});

test('applySmartFiltersToMailbox moves matching emails and respects enabled flag & idempotency', () => {
  const rules: SmartFolderRule[] = [
    {
      id: 'disabled-rule',
      name: 'Disabled Rule',
      matchField: 'subject',
      matchMode: 'contains',
      matchValue: 'digest',
      targetFolder: 'snoozed',
      enabled: false,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'archive-digest',
      name: 'Archive Digests',
      matchField: 'keyword',
      matchMode: 'contains',
      matchValue: 'digest',
      targetFolder: 'archive',
      enabled: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  const firstRun = applySmartFiltersToMailbox(sampleMessages, rules, '2026-12-02T15:00:00.000Z');
  assert.equal(firstRun.movedCount, 1);
  assert.deepEqual(firstRun.movedIds, ['m2']);
  assert.equal(firstRun.messages.find((m) => m.id === 'm2')?.folder, 'archive');
  assert.equal(firstRun.ruleMatches['archive-digest'], 1);
  assert.equal(firstRun.ruleMatches['disabled-rule'], 0);

  // Second run is idempotent — already in target folder
  const secondRun = applySmartFiltersToMailbox(firstRun.messages, rules, '2026-12-02T15:01:00.000Z');
  assert.equal(secondRun.movedCount, 0);
  assert.equal(secondRun.movedIds.length, 0);
});

test('evaluateSmartFiltersForMessage and previewRuleMatches identify target folder accurately', () => {
  const rules: SmartFolderRule[] = [
    {
      id: 'r-subj',
      name: 'Snooze Audits',
      matchField: 'subject',
      matchMode: 'contains',
      matchValue: 'audit',
      targetFolder: 'snoozed',
      enabled: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  const evaluated = evaluateSmartFiltersForMessage(sampleMessages[0], rules);
  assert.equal(evaluated.folder, 'snoozed');
  assert.equal(evaluated.matchedRule?.id, 'r-subj');

  const preview = previewRuleMatches(sampleMessages, {
    matchField: 'subject',
    matchMode: 'contains',
    matchValue: 'audit',
  });
  assert.equal(preview.length, 1);
  assert.equal(preview[0].id, 'm1');
});

test('computeFolderCounts returns accurate counts for folders, trash, and smart filters', () => {
  const counts = computeFolderCounts(sampleMessages);
  assert.equal(counts.inbox, 2);
  assert.equal(counts.inboxUnread, 1);
  assert.equal(counts.sent, 1);
  assert.equal(counts.trash, 0);
  assert.equal(counts.encrypted, 2);
  assert.equal(counts.priority, 1);

  const withTrash: EmailMessage[] = [
    ...sampleMessages,
    {
      ...sampleMessages[0],
      id: 'm4-trashed',
      folder: 'trash',
      trashedFromFolder: 'inbox',
    },
  ];
  const trashCounts = computeFolderCounts(withTrash);
  assert.equal(trashCounts.trash, 1);
  assert.equal(trashCounts.inbox, 2);
  assert.equal(trashCounts.priority, 1);
  assert.equal(filterMessages(withTrash, { folder: 'inbox' }).length, 2);
  assert.equal(filterMessages(withTrash, { folder: 'trash' }).length, 1);
  assert.equal(filterMessages(withTrash, { smartFolder: 'priority' }).length, 1);
});

test('filterMessages supports per-grant and per-grant-folder filtering', () => {
  const grantMessages: EmailMessage[] = [
    {
      ...sampleMessages[0],
      id: 'g1-inbox',
      grantId: 'grant-1',
      nylasFolders: ['fld_inbox_1'],
      folder: 'inbox',
    },
    {
      ...sampleMessages[1],
      id: 'g1-archive',
      grantId: 'grant-1',
      nylasFolders: ['fld_archive_1'],
      folder: 'archive',
    },
    {
      ...sampleMessages[2],
      id: 'g2-sent',
      grantId: 'grant-2',
      nylasFolders: ['fld_sent_2'],
      folder: 'sent',
    },
  ];

  const allGrant1 = filterMessages(grantMessages, { grantId: 'grant-1' });
  assert.equal(allGrant1.length, 2);

  const onlyArchive = filterMessages(grantMessages, {
    grantId: 'grant-1',
    grantFolderId: 'fld_archive_1',
    grantFolderMapped: 'archive',
  });
  assert.equal(onlyArchive.length, 1);
  assert.equal(onlyArchive[0].id, 'g1-archive');

  // Searching within grant-1 only does not return grant-2 messages
  const singleGrantSearch = filterMessages(grantMessages, {
    grantId: 'grant-1',
    searchQuery: 'Roadmap',
    searchAllFolders: true,
    searchAllGrants: false,
  });
  assert.equal(singleGrantSearch.length, 0);

  // Enabling searchAllGrants spans grant-1 and grant-2 seamlessly
  const allGrantsSearch = filterMessages(grantMessages, {
    grantId: 'grant-1',
    searchQuery: 'Roadmap',
    searchAllGrants: true,
  });
  assert.equal(allGrantsSearch.length, 1);
  assert.equal(allGrantsSearch[0].id, 'g2-sent');
});

test('filterMessages supports scoped search (subject, sender, content), all-folder search, attachments, and sorting', () => {
  const bySubject = filterMessages(sampleMessages, {
    searchQuery: 'SOC2',
    searchScope: 'subject',
  });
  assert.equal(bySubject.length, 0);

  const byContent = filterMessages(sampleMessages, {
    searchQuery: 'SOC2',
    searchScope: 'content',
  });
  assert.equal(byContent.length, 1);
  assert.equal(byContent[0].id, 'm1');

  const bySender = filterMessages(sampleMessages, {
    searchQuery: 'nordicops',
    searchScope: 'sender',
  });
  assert.equal(bySender.length, 1);
  assert.equal(bySender[0].id, 'm3');

  const acrossFolders = filterMessages(sampleMessages, {
    folder: 'inbox',
    searchQuery: 'Roadmap',
    searchAllFolders: true,
  });
  assert.equal(acrossFolders.length, 1);
  assert.equal(acrossFolders[0].id, 'm3');

  const oldestFirst = filterMessages(sampleMessages, { sortBy: 'oldest' });
  assert.equal(oldestFirst[0].id, 'm2');

  const unreadFirst = filterMessages(sampleMessages, { sortBy: 'unread' });
  assert.equal(unreadFirst[0].id, 'm1');

  const withAttachment: EmailMessage[] = [
    ...sampleMessages,
    {
      ...sampleMessages[0],
      id: 'm-att',
      attachments: [{ id: 'a1', name: 'spec.pdf', sizeKb: 120, provider: 'Vault', encrypted: true }],
    },
  ];
  assert.equal(filterMessages(withAttachment, { onlyAttachments: true }).length, 1);
});


