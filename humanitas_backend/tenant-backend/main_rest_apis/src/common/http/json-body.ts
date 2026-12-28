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

interface AppWithFastify {
  init(): Promise<unknown>;
  getHttpAdapter(): { getInstance(): any };
}

/**
 * Puts jsonBodyParser in place of the JSON parser Nest registers. Nest adds its own parser for
 * application/json while it initialises; adding ours before that makes Fastify refuse the second
 * one ("Content type parser 'application/json' already present") and the API never starts. So the
 * app is initialised first (listen() then skips init), and Nest's parser is swapped for ours.
 * Call it after setGlobalPrefix, the global pipes and the plugins, right before listen().
 */
export async function installJsonBodyParser(app: AppWithFastify): Promise<void> {
  await app.init();
  const fastify = app.getHttpAdapter().getInstance();
  if (!fastify || typeof fastify.addContentTypeParser !== 'function') return;
  if (typeof fastify.hasContentTypeParser === 'function' && fastify.hasContentTypeParser('application/json')) {
    fastify.removeContentTypeParser('application/json');
  }
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, jsonBodyParser);
}

/**
 * Route-scoped raw body preservation and form-urlencoded parsing for VoIP telephony
 * webhooks (/voip/webhooks/*) only, leaving all other routes untouched.
 */
export function installVoipWebhookSupport(app: AppWithFastify): void {
  const fastify = app.getHttpAdapter().getInstance();
  if (!fastify || typeof fastify.addHook !== 'function') return;

  if (
    typeof fastify.hasContentTypeParser === 'function' &&
    !fastify.hasContentTypeParser('application/x-www-form-urlencoded')
  ) {
    fastify.addContentTypeParser(
      'application/x-www-form-urlencoded',
      { parseAs: 'string' },
      (_req: unknown, body: string, done: (err: Error | null, value?: unknown) => void) => {
        try {
          const params = new URLSearchParams(body || '');
          const out: Record<string, string> = {};
          for (const [k, v] of params.entries()) out[k] = v;
          done(null, out);
        } catch (e) {
          done(e as Error, undefined);
        }
      },
    );
  }

  fastify.addHook('preParsing', async (request: any, _reply: unknown, payload: NodeJS.ReadableStream) => {
    const url = String(request?.url || '');
    if (!url.includes('/voip/webhooks/')) return payload;
    const chunks: Buffer[] = [];
    for await (const chunk of payload) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks);
    request.rawBody = raw;
    const { Readable } = await import('stream');
    return Readable.from(raw);
  });
}
