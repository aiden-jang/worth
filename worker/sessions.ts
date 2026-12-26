import { resolveSession } from '@aidenjang/auth-client';
import { createAppSession, type AppSessionOptions } from '@aidenjang/auth-client/app-session';
import { ApiError } from './data';

type Settings = {
  APP_SESSIONS?: string;
  AUTH_URL: string;
  AUTH_LIMITER: RateLimit;
  ACCOUNTS?: AppSessionOptions['service'];
};

export function sessionMode(env: Settings) {
  if (env.APP_SESSIONS === 'legacy' || env.APP_SESSIONS === 'isolated') return env.APP_SESSIONS;
  throw new ApiError(503, 'AUTH_UNAVAILABLE', 'Worth could not check the account configuration.');
}

function adapter(env: Settings) {
  if (!env.ACCOUNTS || env.AUTH_URL !== 'https://accounts.aidenjang.com')
    throw new ApiError(503, 'AUTH_UNAVAILABLE', 'Worth could not reach Accounts.');
  return createAppSession({
    clientId: 'worth',
    appOrigin: 'https://worth.aidenjang.com',
    accountsOrigin: env.AUTH_URL,
    service: env.ACCOUNTS,
  });
}

export async function currentSession(request: Request, env: Settings) {
  if (sessionMode(env) === 'legacy') return resolveSession(request, env.AUTH_URL, 'worth');
  return adapter(env).resolve(request);
}

export async function appSessionRoute(request: Request, env: Settings): Promise<Response> {
  const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (sessionMode(env) !== 'isolated') return missing();
  const session = adapter(env);
  const path = new URL(request.url).pathname;
  if (path === '/auth/start' || path === '/auth/callback') {
    const key = path + ':' + (request.headers.get('cf-connecting-ip') ?? 'local');
    if (!(await env.AUTH_LIMITER.limit({ key })).success)
      throw new ApiError(429, 'RATE_LIMITED', 'Too many sign-in attempts. Try again in a minute.');
  }
  switch (path) {
    case '/auth/start':
      return session.start(request);
    case '/auth/logout':
      return session.logout(request);
    case '/auth/callback': {
      const response = await session.callback(request);
      if (response.status === 303 || request.method !== 'GET') return response;
      // Strip the code from the address bar even on expiry. Keep the SDK's cookie cleanup.
      const headers = new Headers(response.headers);
      headers.delete('content-type');
      headers.set('location', response.status === 400 ? '/?signin=expired' : '/?signin=unavailable');
      return new Response(null, { status: 303, headers });
    }
    default:
      return missing();
  }
}
