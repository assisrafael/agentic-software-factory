const R = '[redacted]';

const PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bgithub_pat_[A-Za-z0-9_]{10,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{10,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{8,}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
];

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Replaces common secret shapes in `text` with `[redacted]`: token prefixes, private key blocks,
 * `Authorization` credentials, URL credentials, token query parameters and the values of
 * `*_TOKEN`/`*_SECRET`/`*_KEY` environment variables. By pattern, not a guarantee.
 */
export function redact(text: string, env: NodeJS.ProcessEnv = process.env): string {
  let out = text;
  for (const [name, value] of Object.entries(env)) {
    if (value && value.length >= 8 && /(?:_TOKEN|_SECRET|_KEY)$/.test(name)) out = out.split(value).join(R);
  }
  for (const re of PATTERNS) out = out.replace(re, R);
  out = out.replace(
    /\b(Authorization:?\s*)?\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi,
    (m, a: string | undefined, s: string) => (a || /^Bearer$/i.test(s) ? `${a ?? ''}${s} ${R}` : m),
  );
  out = out.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, `$1${R}@`);
  out = out.replace(/([?&;\s](?:access_token|token|auth|key|password)=)[^\s&#"'`]+/gi, `$1${R}`);
  return out;
}

/** Escapes control characters and backticks and truncates one untrusted name. */
function cleanName(name: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  const s = name
    .replace(/[\u0000-\u001f\u007f]/g, (c) =>
      c === '\n'
        ? '\\n'
        : c === '\r'
          ? '\\r'
          : c === '\t'
            ? '\\t'
            : `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`,
    )
    .replace(/`/g, "\\'");
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/** Formats untrusted file names for a log line: escaped, each cut at 120 characters, at most 5 shown, then `+N more`. */
export function logNames(list: readonly string[], maxNames = 5, maxLen = 120): string {
  const shown = list.slice(0, maxNames).map((n) => cleanName(n, maxLen));
  const more = list.length - shown.length;
  return shown.join(', ') + (more > 0 ? ` +${more} more` : '');
}
