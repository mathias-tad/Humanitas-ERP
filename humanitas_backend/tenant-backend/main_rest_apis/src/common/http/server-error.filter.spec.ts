import { BadRequestException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { ServerErrorFilter, serverErrorLine } from './server-error.filter';

describe('500s in the server log', () => {
  it('names the method and path, leaves out the query string, keeps the stack', () => {
    const e = new Error('invalid input syntax for type integer: "NaN"');
    const line = serverErrorLine('POST', '/api/v1/invoicing/invoices/abc/post?token=secret', e);
    expect(line).toMatch(/^POST \/api\/v1\/invoicing\/invoices\/abc\/post failed: invalid input syntax/);
    expect(line).not.toContain('secret');
    expect(line).toContain('server-error.filter.spec');
  });

  const host = (method = 'POST', url = '/x') => ({
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ method, url }), getResponse: () => ({}) }),
  }) as any;

  it('logs an unexpected error and answers as Nest does', () => {
    const passOn = jest.spyOn(BaseExceptionFilter.prototype, 'catch').mockImplementation(() => undefined);
    const f = new ServerErrorFilter();
    const log = jest.spyOn((f as any).log, 'error').mockImplementation(() => undefined);
    f.catch(new Error('boom'), host('GET', '/api/v1/a?b=c'));
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^GET \/api\/v1\/a failed: boom/));
    expect(passOn).toHaveBeenCalledTimes(1);
    f.catch(new BadRequestException('nope'), host());
    expect(log).toHaveBeenCalledTimes(1); // expected errors are not logged as 500s
    expect(passOn).toHaveBeenCalledTimes(2);
    passOn.mockRestore();
  });
});
