import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCaddyfile,
  buildDomainDnsRecords,
  isProductionWebsiteHost,
  PORTAL_DOMAIN,
  PRODUCT_WEBSITE_DOMAIN,
  resolveSiteMode,
} from '../domains.ts';

test('resolveSiteMode routes webmailclient.ai to product website and portal.webmailclient.ai to portal', () => {
  assert.equal(resolveSiteMode('webmailclient.ai', '/'), 'website');
  assert.equal(resolveSiteMode('www.webmailclient.ai', '/'), 'website');
  assert.equal(resolveSiteMode('portal.webmailclient.ai', '/'), 'portal');
  assert.equal(resolveSiteMode('localhost', '/'), 'portal');
  assert.equal(resolveSiteMode('localhost', '/website'), 'website');
  assert.equal(resolveSiteMode('portal.webmailclient.ai', '/website'), 'website');
  assert.equal(resolveSiteMode('webmailclient.ai', '/portal'), 'portal');
});

test('isProductionWebsiteHost identifies root and www product website hosts', () => {
  assert.equal(isProductionWebsiteHost('webmailclient.ai'), true);
  assert.equal(isProductionWebsiteHost('www.webmailclient.ai'), true);
  assert.equal(isProductionWebsiteHost('portal.webmailclient.ai'), false);
  assert.equal(isProductionWebsiteHost('localhost'), false);
});

test('buildCaddyfile configures automatic HTTPS TLS for portal.webmailclient.ai and webmailclient.ai', () => {
  const caddyfile = buildCaddyfile({ upstream: 'webmailclient:8080' });
  assert.match(caddyfile, /www\.webmailclient\.ai \{/);
  assert.match(caddyfile, /webmailclient\.ai \{/);
  assert.match(caddyfile, /portal\.webmailclient\.ai \{/);
  assert.match(caddyfile, /Strict-Transport-Security/);
  assert.match(caddyfile, /reverse_proxy webmailclient:8080/);
});

test('buildDomainDnsRecords emits A records for root, www, and portal domains', () => {
  const records = buildDomainDnsRecords('83.136.255.187');
  assert.equal(records.length, 3);
  assert.deepEqual(
    records.map((r) => r.fqdn),
    [PRODUCT_WEBSITE_DOMAIN, `www.${PRODUCT_WEBSITE_DOMAIN}`, PORTAL_DOMAIN]
  );
  assert.ok(records.every((r) => r.type === 'A' && r.value === '83.136.255.187'));
});
