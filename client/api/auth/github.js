import crypto from 'node:crypto';
import {
  STATE_COOKIE_NAME,
  buildCookie,
  getOrigin,
  isHttpsRequest,
  redirect,
  signToken
} from '../_lib/session.js';

function cleanEnv(val) {
  return (val || '').trim().replace(/^["']|["']$/g, '');
}

export default async function handler(req, res) {
  const origin = getOrigin(req);
  const clientId = cleanEnv(process.env.GITHUB_CLIENT_ID);
  const clientSecret = cleanEnv(process.env.GITHUB_CLIENT_SECRET);

  if (!clientId || !clientSecret) {
    return redirect(res, `${origin}/login?error=oauth_not_configured`);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const callbackUrl =
    (process.env.GITHUB_CALLBACK_URL || '').trim() ||
    `${origin}/api/auth/github/callback`;

  const signedState = signToken({ state }, 600);
  const stateCookie = buildCookie(STATE_COOKIE_NAME, signedState, {
    maxAge: 600,
    secure: isHttpsRequest(req)
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: 'user:email repo',
    state
  });

  return redirect(
    res,
    `https://github.com/login/oauth/authorize?${params.toString()}`,
    [stateCookie]
  );
}
