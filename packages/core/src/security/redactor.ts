import type { RedactionSummary } from '../types/audit.js';

/**
 * DOM selectors masked visually before Playwright screenshots are captured
 * so password fields, payment inputs, or explicitly sensitive elements never leak.
 */
export const SENSITIVE_DOM_SELECTORS: readonly string[] = [
  'input[type="password"]',
  'input[autocomplete="current-password"]',
  'input[autocomplete="new-password"]',
  'input[autocomplete^="cc-"]',
  'input[name*="secret" i]',
  'input[name*="token" i]',
  'input[name*="apikey" i]',
  'input[name*="api_key" i]',
  '[data-sensitive]',
  '[data-prooflab-redact]',
];

interface RedactionRule {
  category: string;
  pattern: RegExp;
  replace: (match: string, ...groups: string[]) => string;
}

const REDACTION_RULES: readonly RedactionRule[] = [
  {
    category: 'bearer_token',
    pattern: /\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi,
    replace: (_m, prefix) => `${prefix}[REDACTED]`,
  },
  {
    category: 'jwt',
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replace: () => '[REDACTED_JWT]',
  },
  {
    category: 'api_key_prefix',
    pattern:
      /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{25,}|AKIA[0-9A-Z]{16}|xox[baprs]-[0-9A-Za-z-]{10,})\b/g,
    replace: () => '[REDACTED_KEY]',
  },
  {
    category: 'url_credentials',
    pattern: /(https?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi,
    replace: (_m, proto) => `${proto}[REDACTED]:[REDACTED]@`,
  },
  {
    category: 'query_secret',
    pattern:
      /([?&](?:token|access_token|api_key|apikey|secret|password|passwd|auth|key|session_id)=)([^&#\s]+)/gi,
    replace: (_m, key) => `${key}[REDACTED]`,
  },
  {
    category: 'kv_secret',
    pattern:
      /(\b(?:password|passwd|api_key|apikey|secret|private_key|authorization)\b\s*[:=]\s*["']?)([^"'\s,;}{]+)(["']?)/gi,
    replace: (_m, prefix, _val, suffix) => `${prefix}[REDACTED]${suffix}`,
  },
];

export class SecretRedactor {
  private redactedCount = 0;
  private categories = new Set<string>();
  private maskedDomInputsCount = 0;

  recordMaskedDomInputs(count: number): void {
    if (count > 0) {
      this.maskedDomInputsCount += count;
      this.categories.add('masked_dom_input');
    }
  }

  redactString(input: string): string {
    let output = input;
    for (const rule of REDACTION_RULES) {
      output = output.replace(rule.pattern, (...args) => {
        this.redactedCount += 1;
        this.categories.add(rule.category);
        const match = args[0] as string;
        const groups = args.slice(1, -2) as string[];
        return rule.replace(match, ...groups);
      });
    }
    return output;
  }

  redactValue<T>(value: T): T {
    if (typeof value === 'string') {
      return this.redactString(value) as T;
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.redactValue(item)) as T;
    }
    if (value !== null && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (/^(authorization|cookie|set-cookie|x-api-key)$/i.test(k) && typeof v === 'string') {
          this.redactedCount += 1;
          this.categories.add('sensitive_header');
          out[k] = '[REDACTED]';
        } else {
          out[k] = this.redactValue(v);
        }
      }
      return out as T;
    }
    return value;
  }

  getSummary(): RedactionSummary {
    return {
      redactedCount: this.redactedCount,
      categories: Array.from(this.categories).sort(),
      maskedDomInputsCount: this.maskedDomInputsCount,
    };
  }
}

export function sanitizeUrlForReport(rawUrl: string): string {
  const redactor = new SecretRedactor();
  return redactor.redactString(rawUrl);
}
