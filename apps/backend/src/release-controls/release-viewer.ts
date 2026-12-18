import { AsyncLocalStorage } from 'node:async_hooks';
import type { AuthService, JwtPayload } from '../auth/auth.service';
import type { Viewer } from './release-policy';

const viewers = new AsyncLocalStorage<() => Promise<Viewer | undefined>>();
const verified = new WeakMap<object, { token: string; value: Promise<JwtPayload> }>();

// The global release guard can run before JwtAuthGuard. Share only a verified result
// on this same HTTP request. The normal guard still performs all authorization checks.
export function verifyOnce(request: object, token: string, auth: AuthService) {
  const cached = verified.get(request);
  if (cached?.token === token) return cached.value;
  const value = auth.verifyAccessToken(token);
  verified.set(request, { token, value });
  return value;
}

export function withReleaseViewer(request: { headers: { authorization?: string } }, auth: AuthService, next: () => void) {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next();
  viewers.run(async () => {
    const user = await verifyOnce(request, header.slice(7), auth);
    return { id: user.sub, roles: user.roles };
  }, next);
}

export function requestViewer() { return viewers.getStore()?.(); }
