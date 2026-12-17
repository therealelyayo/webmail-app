import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRobotsTxt,
  buildSitemapXml,
  getSeoMetaForPath,
  injectSeoHead,
  resolveWebsitePage,
} from '../seo.ts';
import { resolveSiteMode } from '../domains.ts';

test('resolveWebsitePage maps marketing routes and /website prefixes accurately', () => {
  assert.equal(resolveWebsitePage('/'), 'home');
  assert.equal(resolveWebsitePage('/website'), 'home');
  assert.equal(resolveWebsitePage('/compare/proton'), 'compare-proton');
  assert.equal(resolveWebsitePage('/website/compare/proton/'), 'compare-proton');
  assert.equal(resolveWebsitePage('/compare/tuta'), 'compare-tuta');
  assert.equal(resolveWebsitePage('/security'), 'security');
  assert.equal(resolveWebsitePage('/demo'), 'demo');
});

test('resolveSiteMode routes /compare/*, /security, and /demo to website mode', () => {
  assert.equal(resolveSiteMode('localhost', '/compare/proton'), 'website');
  assert.equal(resolveSiteMode('localhost', '/compare/tuta'), 'website');
  assert.equal(resolveSiteMode('localhost', '/security'), 'website');
  assert.equal(resolveSiteMode('localhost', '/demo'), 'website');
});

test('buildRobotsTxt allows indexing webmailclient.ai and disallows portal.webmailclient.ai', () => {
  const siteRobots = buildRobotsTxt('webmailclient.ai');
  assert.match(siteRobots, /Allow: \//);
  assert.match(siteRobots, /Sitemap: https:\/\/webmailclient\.ai\/sitemap\.xml/);

  const portalRobots = buildRobotsTxt('portal.webmailclient.ai');
  assert.match(portalRobots, /Disallow: \//);
  assert.doesNotMatch(portalRobots, /Sitemap:/);
});

test('buildSitemapXml lists all public marketing routes with canonical HTTPS URLs', () => {
  const xml = buildSitemapXml('2026-12-17');
  assert.match(xml, /<loc>https:\/\/webmailclient\.ai\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/webmailclient\.ai\/compare\/proton<\/loc>/);
  assert.match(xml, /<loc>https:\/\/webmailclient\.ai\/compare\/tuta<\/loc>/);
  assert.match(xml, /<loc>https:\/\/webmailclient\.ai\/security<\/loc>/);
  assert.match(xml, /<loc>https:\/\/webmailclient\.ai\/demo<\/loc>/);
});

test('injectSeoHead injects route-specific title, canonical, and JSON-LD on website and noindex on portal', () => {
  const baseHtml =
    '<!doctype html><html><head><title>Old</title><meta name="description" content="Old" /><link rel="canonical" href="https://webmailclient.ai/" /><meta property="og:title" content="Old" /><meta property="og:description" content="Old" /></head><body></body></html>';

  const protonHtml = injectSeoHead(baseHtml, '/compare/proton', 'webmailclient.ai');
  const protonMeta = getSeoMetaForPath('/compare/proton');
  const expectedTitle = protonMeta.title.replace(/&/g, '&amp;');
  assert.ok(protonHtml.includes(`<title>${expectedTitle}</title>`));
  assert.equal((protonHtml.match(/rel="canonical"/g) ?? []).length, 1);
  assert.ok(protonHtml.includes('href="https://webmailclient.ai/compare/proton"'));
  assert.ok(protonHtml.includes('application/ld+json'));

  const portalHtml = injectSeoHead(baseHtml, '/', 'portal.webmailclient.ai');
  assert.ok(portalHtml.includes('noindex, nofollow'));
  assert.doesNotMatch(portalHtml, /application\/ld\+json/);
});
