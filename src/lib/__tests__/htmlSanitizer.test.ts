import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSandboxedEmailDocument,
  hasHtmlMarkup,
  sanitizeEmailHtml,
} from '../htmlSanitizer.ts';

test('hasHtmlMarkup detects HTML emails and ignores plain text', () => {
  assert.equal(hasHtmlMarkup('<p>Hello <strong>team</strong></p>'), true);
  assert.equal(hasHtmlMarkup('Plain text email body with a < b comparison.'), false);
});

test('sanitizeEmailHtml strips scripts, iframes, event handlers, and javascript URLs while preserving rich formatting', () => {
  const dirty = `
    <div onclick="alert(1)" style="color: #0f172a; background: url(javascript:alert(2))">
      <h1>Quarterly Update</h1>
      <script>fetch('https://evil.test')</script>
      <iframe src="https://evil.test/frame"></iframe>
      <img src="https://cdn.example.com/chart.png" onerror="steal()" />
      <a href="javascript:alert(3)">Bad Link</a>
      <a href="https://webmailclient.ai/report">Good Link</a>
      <form action="https://evil.test"><input type="password" /></form>
    </div>
  `;

  const clean = sanitizeEmailHtml(dirty);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /<iframe/i);
  assert.doesNotMatch(clean, /<form/i);
  assert.doesNotMatch(clean, /<input/i);
  assert.doesNotMatch(clean, /onclick/i);
  assert.doesNotMatch(clean, /onerror/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.match(clean, /<h1>Quarterly Update<\/h1>/);
  assert.match(clean, /href="https:\/\/webmailclient\.ai\/report" target="_blank" rel="noopener noreferrer"/);
  assert.match(clean, /src="https:\/\/cdn\.example\.com\/chart\.png"/);
});

test('sanitizeEmailHtml blocks remote images when allowRemoteImages is false', () => {
  const html = '<p>Hi</p><img src="https://tracker.example.com/pixel.png" />';
  const blocked = sanitizeEmailHtml(html, { allowRemoteImages: false });
  assert.doesNotMatch(blocked, /https:\/\/tracker\.example\.com/);
  assert.match(blocked, /data-blocked-src="1"/);
});

test('buildSandboxedEmailDocument embeds strict CSP disallowing scripts', () => {
  const doc = buildSandboxedEmailDocument('<p>Safe body</p>', 'dark');
  assert.match(doc, /Content-Security-Policy/);
  assert.match(doc, /default-src 'none'/);
  assert.match(doc, /<p>Safe body<\/p>/);
});
