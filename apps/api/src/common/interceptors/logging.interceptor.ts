import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'apikey',
  'api_key',
  'secret',
  'client_secret',
  'password',
  'pin',
  'refreshtoken',
  'refresh_token',
  'accesstoken',
  'access_token',
]);

export function redactSensitiveUrlQuery(rawUrl: string): string {
  const url = String(rawUrl || '');
  const qIdx = url.indexOf('?');
  if (qIdx === -1) return url;

  const pathPart = url.slice(0, qIdx);
  const queryPart = url.slice(qIdx + 1);
  if (!queryPart) return url;

  const redactedPairs = queryPart.split('&').map((segment) => {
    const eqIdx = segment.indexOf('=');
    const rawKey = eqIdx === -1 ? segment : segment.slice(0, eqIdx);
    let decodedKey = rawKey;
    try {
      decodedKey = decodeURIComponent(rawKey);
    } catch {
      // keep rawKey
    }
    if (SENSITIVE_QUERY_KEYS.has(decodedKey.trim().toLowerCase())) {
      return `${rawKey}=[REDACTED]`;
    }
    return segment;
  });

  return `${pathPart}?${redactedPairs.join('&')}`;
}

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const { method, url } = req;
    const safeUrl = redactSensitiveUrlQuery(url);
    const now = Date.now();

    return next.handle().pipe(
      tap(() => {
        const res = context.switchToHttp().getResponse();
        this.logger.log(`${method} ${safeUrl} → ${res.statusCode} [${Date.now() - now}ms]`);
      }),
    );
  }
}
