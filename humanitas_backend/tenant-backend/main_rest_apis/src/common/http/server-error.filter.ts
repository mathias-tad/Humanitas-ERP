import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

/**
 * An unexpected error (a 500) is logged with the request that hit it — method, path and the first
 * lines of the stack — so the server log says which page failed and where. Nest's own log line has
 * only the message. The query string is left out (it can carry tokens). The answer to the browser
 * is Nest's usual one; expected errors (HttpException: 400, 404…) are not logged here.
 */
@Catch()
export class ServerErrorFilter extends BaseExceptionFilter {
  private readonly log = new Logger('ServerError');

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() === 'http' && !(exception instanceof HttpException)) {
      const req = host.switchToHttp().getRequest<{ method?: string; url?: string } | undefined>();
      this.log.error(serverErrorLine(req?.method, req?.url, exception));
    }
    super.catch(exception, host);
  }
}

export function serverErrorLine(method: string | undefined, url: string | undefined, error: unknown): string {
  const path = String(url ?? '').split('?')[0] || '?';
  const err = error instanceof Error ? error : new Error(String(error));
  const where = (err.stack ?? '').split('\n').slice(1, 9).map((s) => s.trim()).filter(Boolean).join(' | ');
  return `${method ?? '?'} ${path} failed: ${err.message}${where ? ` | ${where}` : ''}`;
}
