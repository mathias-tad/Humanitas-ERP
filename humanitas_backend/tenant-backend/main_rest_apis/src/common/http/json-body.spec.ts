import 'reflect-metadata';
import { Body, Controller, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { JsonBodyError, installJsonBodyParser, jsonBodyParser, parseJsonBody } from './json-body';

@Controller('things')
class EchoController {
  @Post('act')
  act(@Body() body: unknown) {
    return { got: body };
  }
}

@Module({ controllers: [EchoController] })
class EchoModule {}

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

  it('the app starts with our parser in place of the Nest one, and empty bodies read as {}', async () => {
    const app = await NestFactory.create<NestFastifyApplication>(EchoModule, new FastifyAdapter({ logger: false }), { logger: false });
    app.setGlobalPrefix('api/v1');
    try {
      await installJsonBodyParser(app);
      await app.listen(0, '127.0.0.1');
      const fastify = app.getHttpAdapter().getInstance();
      const send = (payload: string) =>
        fastify.inject({ method: 'POST', url: '/api/v1/things/act', headers: { 'content-type': 'application/json' }, payload });
      const empty = await send('');
      expect(empty.statusCode).toBe(201);
      expect(JSON.parse(empty.body)).toEqual({ got: {} });
      const full = await send('{"k":1}');
      expect(JSON.parse(full.body)).toEqual({ got: { k: 1 } });
      expect((await send('{broken')).statusCode).toBe(400);
    } finally {
      await app.close();
    }
    // Starting a Nest app takes more than the default 5 s while the whole suite runs on a busy PC.
  }, 60000);
});
