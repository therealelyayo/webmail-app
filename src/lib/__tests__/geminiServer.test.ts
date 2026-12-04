import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAT_MODEL_PROFILES,
  CHAT_ROLE_PRESETS,
  LIVE_TRANSLATE_LANGUAGES,
  resolveChatModelProfile,
  resolveChatRolePreset,
  resolveDocumentMimeType,
  validateTargetLanguageCode,
} from '../aiCatalog.ts';
import { classifyGeminiError } from '../geminiServer.ts';

test('resolveChatModelProfile maps speed modes to valid non-deprecated Gemini models', () => {
  assert.equal(resolveChatModelProfile('fast').model, 'gemini-3.1-flash-lite');
  assert.equal(resolveChatModelProfile('general').model, 'gemini-4-hydrogen');
  assert.equal(resolveChatModelProfile('general').thinkingLevel, 'MEDIUM');
  assert.equal(resolveChatModelProfile('deep').model, 'gemini-4-hydrogen');
  assert.equal(resolveChatModelProfile('deep').thinkingLevel, 'XHIGH');
  assert.equal(resolveChatModelProfile('unknown').model, CHAT_MODEL_PROFILES.general.model);
});

test('resolveChatRolePreset returns role system instructions and falls back cleanly', () => {
  const copilot = resolveChatRolePreset('mail-copilot');
  assert.ok(copilot.systemInstruction.includes('webmailclient.ai'));
  assert.ok(copilot.suggestedPrompts.length >= 3);

  const compliance = resolveChatRolePreset('compliance-analyst');
  assert.equal(compliance.id, 'compliance-analyst');

  assert.equal(resolveChatRolePreset('invalid-role').id, CHAT_ROLE_PRESETS['mail-copilot'].id);
});

test('resolveDocumentMimeType accepts PDF, DOCX, XLSX, PPTX and rejects unsupported files', () => {
  assert.equal(resolveDocumentMimeType('board-deck.pptx')?.mimeType, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  assert.equal(resolveDocumentMimeType('q4-budget.xlsx')?.mimeType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(resolveDocumentMimeType('nda-draft.docx')?.mimeType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(resolveDocumentMimeType('audit.pdf')?.mimeType, 'application/pdf');
  assert.equal(
    resolveDocumentMimeType('renamed-file', 'application/pdf; charset=binary')?.extension,
    '.pdf'
  );
  assert.equal(resolveDocumentMimeType('script.exe', 'application/x-msdownload'), null);
  assert.equal(resolveDocumentMimeType('photo.png', 'image/png'), null);
});

test('validateTargetLanguageCode validates BCP-47 language tags and rejects unsafe inputs', () => {
  assert.equal(validateTargetLanguageCode('es'), 'es');
  assert.equal(validateTargetLanguageCode('pt-BR'), 'pt-BR');
  assert.equal(validateTargetLanguageCode('zh-CN'), 'zh-CN');
  assert.equal(validateTargetLanguageCode(''), null);
  assert.equal(validateTargetLanguageCode('es; drop table'), null);
  assert.equal(validateTargetLanguageCode('12345'), null);
  assert.ok(LIVE_TRANSLATE_LANGUAGES.some((lang) => lang.code === 'es'));
});

test('classifyGeminiError maps API key, permission, quota, and 404 errors cleanly', () => {
  const invalid = classifyGeminiError(new Error('400 API_KEY_INVALID'));
  assert.equal(invalid.status, 400);
  assert.equal(invalid.code, 'GEMINI_API_KEY_INVALID');

  const quota = classifyGeminiError(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal(quota.status, 429);
  assert.equal(quota.code, 'GEMINI_QUOTA_EXCEEDED');

  const denied = classifyGeminiError(new Error('403 PERMISSION_DENIED'));
  assert.equal(denied.status, 403);
  assert.equal(denied.code, 'GEMINI_PERMISSION_DENIED');
});
