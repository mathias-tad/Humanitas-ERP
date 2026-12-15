/**
 * JSON request bodies for Fastify. An action without data (POST /x/:id/authorize) arrives from the
 * web and the app with "Content-Type: application/json" and no body; Fastify's own parser answers
 * 400 ("Body cannot be empty..."). This parser reads an empty body as {} and keeps refusing broken
 * JSON (400) and prototype pollution keys (__proto__, constructor.prototype), like Fastify does.
 */
export class JsonBodyError extends Error {
  readonly statusCode = 400;
}

export function parseJsonBody(raw: unknown): unknown {
  const text = raw === undefined || raw === null ? '' : String(raw);
  if (!text.trim()) return {};
  let value: unknown;
  try {
    value = JSON.parse(text, (key, v) => {
      if (key === '__proto__') return undefined;
      if (key === 'constructor' && v && typeof v === 'object' && 'prototype' in (v as object)) return undefined;
      return v;
    });
  } catch {
    throw new JsonBodyError('Body is not valid JSON');
  }
  return value;
}

/** Fastify content-type parser for application/json using parseJsonBody. */
export function jsonBodyParser(_req: unknown, body: unknown, done: (err: Error | null, value?: unknown) => void): void {
  try {
    done(null, parseJsonBody(body));
  } catch (e) {
    done(e as Error, undefined);
  }
}
