import { useState, type ReactNode } from 'react';
import { loginUrl, signupUrl, logoutUrl } from '@aidenjang/auth-client';
import { startAppSignIn } from '@aidenjang/auth-client/app-session';

type Options = { authOrigin: string; isolated?: boolean };

export function SignIn({
  authOrigin,
  isolated,
  children,
  className,
  signup,
  localPath,
}: Options & { children: ReactNode; className?: string; signup?: boolean; localPath?: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!isolated) {
    const href = signup ? signupUrl : loginUrl;
    return (
      <a
        className={className}
        rel="noreferrer"
        href={href(authOrigin, new URL(localPath ?? location.href, location.origin).href)}
      >
        {children}
      </a>
    );
  }
  async function start() {
    setBusy(true);
    setFailed(false);
    try {
      await startAppSignIn(authOrigin, localPath);
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }
  return (
    <>
      <button className={className} type="button" disabled={busy} onClick={() => void start()}>
        {busy ? 'Opening Accounts…' : children}
      </button>
      {failed && <span role="alert">Couldn’t open Accounts. Try again.</span>}
    </>
  );
}

export function SignOut({ authOrigin, isolated }: Options) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const global = logoutUrl(authOrigin, location.origin);
  if (!isolated)
    return (
      <a href={global} rel="noreferrer">
        Sign out
      </a>
    );
  async function leave() {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch('/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        referrerPolicy: 'origin',
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error();
      const data: unknown = await response.json();
      if (!data || typeof data !== 'object' || !('ok' in data) || data.ok !== true) throw new Error();
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('worth-session');
        channel.postMessage('signed-out');
        channel.close();
      }
      location.replace('/');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void leave()}>
        {busy ? 'Signing out…' : 'Sign out of Worth'}
      </button>
      <a href={global} rel="noreferrer">
        Sign out of Accounts and apps
      </a>
      {failed && <span role="alert">Couldn’t confirm sign-out. Try again.</span>}
    </>
  );
}
