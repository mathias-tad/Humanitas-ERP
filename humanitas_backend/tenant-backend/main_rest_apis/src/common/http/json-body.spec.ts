import { JsonBodyError, jsonBodyParser, parseJsonBody } from './json-body';

describe('JSON request bodies', () => {
  it('reads an empty body as {} (actions sent without data)', () => {
    expect(parseJsonBody('')).toEqual({});
    expect(parseJsonBody('   ')).toEqual({});
    expect(parseJsonBody(undefined)).toEqual({});
  });

  it('reads JSON as usual', () => {
    expect(parseJsonBody('{"imei":"860848082169658","n":2}')).toEqual({ imei: '860848082169658', n: 2 });
    expect(parseJsonBody('[1,2]')).toEqual([1, 2]);
  });

  it('refuses broken JSON with 400', () => {
    let err: unknown;
    try { parseJsonBody('{oops'); } catch (e) { err = e; }
    expect(err instanceof JsonBodyError).toBe(true);
    expect((err as JsonBodyError).statusCode).toBe(400);
  });

  it('drops prototype pollution keys', () => {
    const v = parseJsonBody('{"__proto__":{"admin":true},"a":{"constructor":{"prototype":{"x":1}}}}') as Record<string, unknown>;
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(v, '__proto__')).toBe(false);
    expect((v.a as Record<string, unknown>).constructor).toBe(Object);
  });

  it('hands the result to Fastify', () => {
    const got: unknown[] = [];
    jsonBodyParser({}, '', (err, value) => got.push(err, value));
    jsonBodyParser({}, '{x', (err) => got.push((err as JsonBodyError).statusCode));
    expect(got).toEqual([null, {}, 400]);
  });
});
