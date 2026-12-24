const DANGEROUS_BLOCKS_RE =
  /<\s*(script|style|iframe|object|embed|form|input|button|select|textarea|meta|link|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const DANGEROUS_VOID_TAGS_RE =
  /<\s*(script|iframe|object|embed|input|meta|link|base)\b[^>]*\/?>/gi;

const EVENT_HANDLER_ATTR_RE = /\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const SRCDOC_ATTR_RE = /\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const UNSAFE_URI_ATTR_RE =
  /\s+(href|src|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data:(?!image\/(?:png|jpeg|jpg|webp|gif)))[^"]*"|'\s*(?:javascript|vbscript|data:(?!image\/(?:png|jpeg|jpg|gif)))[^']*')/gi;

/**
 * Sanitizes rich-text HTML authored in Super Admin CMS before storing and rendering.
 * Preserves semantic formatting headings, lists, links, tables, blockquotes, code blocks,
 * and safe images while removing scriptable tags, inline event handlers, and unsafe URIs.
 */
export function sanitizeHtmlContent(input: string | null | undefined): string {
  if (!input) return '';
  let out = String(input);
  out = out.replace(DANGEROUS_BLOCKS_RE, '');
  out = out.replace(DANGEROUS_VOID_TAGS_RE, '');
  out = out.replace(EVENT_HANDLER_ATTR_RE, '');
  out = out.replace(SRCDOC_ATTR_RE, '');
  out = out.replace(UNSAFE_URI_ATTR_RE, ' $1="#"');
  out = out.replace(/<a\s+([^>]*target\s*=\s*["_']?_blank["_']?[^>]*)>/gi, (match, attrs: string) => {
    if (/rel\s*=/i.test(attrs)) return match;
    return `<a ${attrs} rel="noopener noreferrer">`;
  });
  return out.trim();
}

/**
 * Validates optional custom JSON-LD structured data entered in Super Admin SEO settings.
 * Accepts null/empty or a valid JSON object/array with Schema.org keys and rejects HTML breaks.
 */
export function parseAndValidateSchemaJson(
  raw: unknown
): { valid: true; value: Record<string, unknown> | Array<Record<string, unknown>> | null } | { valid: false; error: string } {
  if (raw === null || raw === undefined || raw === '') {
    return { valid: true, value: null };
  }

  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { valid: true, value: null };
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      return { valid: false, error: `Invalid JSON-LD syntax: ${(err as Error).message}` };
    }
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { valid: false, error: 'Schema JSON-LD must be a JSON object or array of objects' };
  }

  const serialized = JSON.stringify(parsed);
  if (/<\s*\/?\s*script/i.test(serialized)) {
    return { valid: false, error: 'Schema JSON-LD must not contain script tags' };
  }

  const items = Array.isArray(parsed) ? parsed : [parsed];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { valid: false, error: 'Each Schema JSON-LD entry must be a JSON object' };
    }
    const rec = item as Record<string, unknown>;
    if (!rec['@type'] && !rec['@context'] && !rec['@graph']) {
      return { valid: false, error: 'Schema JSON-LD should include "@context" or "@type"' };
    }
  }

  return {
    valid: true,
    value: parsed as Record<string, unknown> | Array<Record<string, unknown>>
  };
}
