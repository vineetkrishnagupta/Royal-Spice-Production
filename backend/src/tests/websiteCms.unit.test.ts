import { describe, expect, it } from 'vitest';
import { parseAndValidateSchemaJson, sanitizeHtmlContent } from '../utils/htmlSanitizer.js';
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_HEADER_CTAS,
  DEFAULT_HEADER_NAV,
  DEFAULT_HOME_SECTIONS,
  DEFAULT_SEO,
  DEFAULT_SOCIAL_LINKS
} from '../db/seedWebsiteCms.js';

describe('Website CMS HTML Sanitizer, JSON-LD Validator & Defaults', () => {
  it('sanitizes dangerous scripts, event handlers, and javascript URIs while preserving rich text', () => {
    const dirty = `
      <h2>Terms Overview</h2>
      <p onclick="alert(1)">Welcome to <strong>RestoKit Pos</strong>.</p>
      <script>fetch("https://evil.test")</script>
      <iframe src="https://evil.test"></iframe>
      <a href="javascript:alert(2)" target="_blank">Bad Link</a>
      <a href="https://restokitpos.com/pricing" target="_blank">Pricing</a>
    `;
    const clean = sanitizeHtmlContent(dirty);
    expect(clean).toContain('<h2>Terms Overview</h2>');
    expect(clean).toContain('<strong>RestoKit Pos</strong>');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('onclick=');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('rel="noopener noreferrer"');
  });

  it('validates custom JSON-LD Schema objects cleanly and rejects invalid syntax', () => {
    expect(parseAndValidateSchemaJson('')).toEqual({ valid: true, value: null });
    expect(parseAndValidateSchemaJson(null)).toEqual({ valid: true, value: null });

    const validObj = parseAndValidateSchemaJson('{"@context":"https://schema.org","@type":"WebPage"}');
    expect(validObj.valid).toBe(true);
    if (validObj.valid) {
      expect(validObj.value).toEqual({ '@context': 'https://schema.org', '@type': 'WebPage' });
    }

    const badSyntax = parseAndValidateSchemaJson('{bad json');
    expect(badSyntax.valid).toBe(false);

    const primitive = parseAndValidateSchemaJson('"just a string"');
    expect(primitive.valid).toBe(false);
  });

  it('keeps default header, footer, social links, home sections, and SEO free of banned terminology', () => {
    const payload = JSON.stringify({
      DEFAULT_HEADER_NAV,
      DEFAULT_HEADER_CTAS,
      DEFAULT_FOOTER_CONFIG,
      DEFAULT_SOCIAL_LINKS,
      DEFAULT_HOME_SECTIONS,
      DEFAULT_SEO
    }).toLowerCase();

    expect(payload).not.toContain('saas');
    expect(payload).not.toContain('lorem ipsum');
    expect(DEFAULT_HOME_SECTIONS.hero.headline.length).toBeGreaterThan(10);
    expect(DEFAULT_FOOTER_CONFIG.columns.length).toBeGreaterThanOrEqual(3);
  });
});
