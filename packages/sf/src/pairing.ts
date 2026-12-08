// Pairing: how the control app connects to a factory without a typed host, port or token.
//
// `pair` (dispatch.mjs pair) and the server at start write `.dispatcher/connection.json` (mode 0600, atomic):
// the address, the API version, a random one-time code and an expiry. The app reads it, sends the code to
// `POST /v1/pair` and gets a token that lives only in the server's memory. The first use deletes the file.
// No long-lived secret is ever on disk. An agent in the same box can read the file during its short life.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { STATE } from './lib.ts';

export const API_VERSION = 'v1';
export const DEFAULT_PORT = 8787;
export const PAIR_HOST = '127.0.0.1'; // claude-box publishes the same port number on the Mac's loopback
export const DEFAULT_TTL_MINUTES = 10;

export const connectionFile = (): string => path.join(STATE, 'connection.json');

export interface Pairing {
  host: string;
  port: number;
  api_version: string;
  code: string;
  expires_at: string; // ISO time
}

export type Clock = () => number;

/** Lifetime in minutes: FACTORY_PAIRING_TTL_MINUTES (a positive number), else 10. */
export function ttlMinutes(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.FACTORY_PAIRING_TTL_MINUTES);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TTL_MINUTES;
}

function readFile(): Pairing | undefined {
  try {
    const v = JSON.parse(fs.readFileSync(connectionFile(), 'utf8'));
    if (v && typeof v.code === 'string' && typeof v.expires_at === 'string') return v as Pairing;
  } catch {}
  return undefined;
}
function removeFile(): void {
  try {
    fs.unlinkSync(connectionFile());
  } catch {}
}
const expired = (p: Pairing, now: number): boolean => !(Date.parse(p.expires_at) > now);

/** Write a fresh connection file (a new code replaces any earlier file, expired or not). Atomic, mode 0600. */
export function writePairing(opts: { port: number; ttlMs?: number; now?: Clock }): Pairing {
  const now = (opts.now ?? Date.now)();
  const rec: Pairing = {
    host: PAIR_HOST,
    port: opts.port,
    api_version: API_VERSION,
    code: crypto.randomBytes(24).toString('base64url'),
    expires_at: new Date(now + (opts.ttlMs ?? ttlMinutes() * 60000)).toISOString(),
  };
  fs.mkdirSync(STATE, { recursive: true });
  const tmp = path.join(STATE, `.connection.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, JSON.stringify(rec, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, connectionFile());
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {}
    throw e;
  }
  return rec;
}

/**
 * Check a code against the file. True only for the valid, unexpired code, and then the file is deleted (one use).
 * An expired file is removed. Everything else is false, with no hint why. Synchronous, so two requests cannot
 * both use the same code.
 */
export function consumeCode(code: unknown, now: Clock = Date.now): boolean {
  const p = readFile();
  if (!p) return false;
  if (expired(p, now())) {
    removeFile();
    return false;
  }
  if (typeof code !== 'string' || !code) return false;
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  if (!crypto.timingSafeEqual(h(code), h(p.code))) return false;
  removeFile();
  return true;
}

/** Remove the connection file if it has expired (used when the server starts and by `pair`). */
export function removeExpired(now: Clock = Date.now): void {
  const p = readFile();
  if (p && expired(p, now())) removeFile();
}

// ---------------------------------------------------------------- minted tokens (memory only)
const minted = new Set<string>();
export function mintToken(): string {
  const t = crypto.randomBytes(32).toString('base64url');
  minted.add(t);
  return t;
}
/** Constant-time check against every minted token (no early exit). */
export function isMintedToken(given: string): boolean {
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  const g = h(given);
  let ok = false;
  for (const t of minted) if (crypto.timingSafeEqual(g, h(t))) ok = true;
  return ok;
}
export const clearMintedTokens = (): void => minted.clear();

// ---------------------------------------------------------------- slowing down wrong codes
export const PAIR_THROTTLE = { stepMs: 100, maxMs: 3000, resetMs: 60000 };
let failures = 0;
let lastFailure = 0;
/** Milliseconds to wait before answering a refused code; grows with the recent failures. */
export function failureDelay(now: Clock = Date.now): number {
  if (now() - lastFailure > PAIR_THROTTLE.resetMs) failures = 0;
  failures++;
  lastFailure = now();
  return Math.min(PAIR_THROTTLE.stepMs * failures * failures, PAIR_THROTTLE.maxMs);
}
export const resetFailures = (): void => {
  failures = 0;
};
