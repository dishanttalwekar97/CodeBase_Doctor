import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  buildCookie,
  getOrigin,
  isHttpsRequest,
  parseCookies,
  redirect,
  signToken,
  verifyToken
} from '../../_lib/session.js';

function cleanEnv(val) {
  return (val || '').trim().replace(/^["']|["']$/g, '');
}

export default async function handler(req, res) {
  const origin = getOrigin(req);
  const urlObj = new URL(req.url || '/', origin);
  const code = urlObj.searchParams.get('code') || req.query?.code;
  const state = urlObj.searchParams.get('state') || req.query?.state;
  const error = urlObj.searchParams.get('error') || req.query?.error;

  const secure = isHttpsRequest(req);
  const clearStateCookie = buildCookie(STATE_COOKIE_NAME, '', { maxAge: 0, secure });

  if (error === 'access_denied') {
    return redirect(res, `${origin}/login?error=access_denied`, [clearStateCookie]);
  }

  const cookies = parseCookies(req);
  const savedStatePayload = verifyToken(cookies[STATE_COOKIE_NAME]);

  if (!state || !savedStatePayload || savedStatePayload.state !== state) {
    return redirect(res, `${origin}/login?error=invalid_state`, [clearStateCookie]);
  }

  if (!code || typeof code !== 'string') {
    return redirect(res, `${origin}/login?error=missing_code`, [clearStateCookie]);
  }

  const clientId = cleanEnv(process.env.GITHUB_CLIENT_ID);
  const clientSecret = cleanEnv(process.env.GITHUB_CLIENT_SECRET);
  const callbackUrl =
    cleanEnv(process.env.GITHUB_CALLBACK_URL) ||
    `${origin}/api/auth/github/callback`;

  if (!clientId || !clientSecret) {
    return redirect(res, `${origin}/login?error=oauth_not_configured`, [clearStateCookie]);
  }

  try {
    // 1. Exchange authorization code for GitHub access token
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'Codebase-Doctor-App'
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: callbackUrl
      })
    });

    const tokenData = await tokenRes.json();
    const accessToken = tokenData?.access_token;
    if (!accessToken) {
      const reason = tokenData?.error || `http_${tokenRes.status}`;
      const detail = tokenData?.error_description || '';
      console.error('[Vercel OAuth] GitHub token exchange failed:', reason, detail);
      const errParams = new URLSearchParams({
        error: 'oauth_token_failed',
        reason,
        ...(detail ? { detail } : {})
      });
      return redirect(res, `${origin}/login?${errParams.toString()}`, [clearStateCookie]);
    }

    // 2. Fetch GitHub user profile
    const ghHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'Codebase-Doctor-App'
    };

    const userRes = await fetch('https://api.github.com/user', { headers: ghHeaders });
    if (!userRes.ok) {
      return redirect(res, `${origin}/login?error=github_auth_failed`, [clearStateCookie]);
    }

    const ghUser = await userRes.json();
    let email = ghUser.email || null;

    if (!email) {
      try {
        const emailsRes = await fetch('https://api.github.com/user/emails', {
          headers: ghHeaders
        });
        if (emailsRes.ok) {
          const emails = await emailsRes.json();
          const primary = Array.isArray(emails)
            ? emails.find(e => e.primary && e.verified)
            : null;
          if (primary?.email) {
            email = primary.email;
          }
        }
      } catch {
        // Optional email lookup
      }
    }

    const sessionPayload = {
      id: `gh_${ghUser.id}`,
      githubId: String(ghUser.id),
      username: ghUser.login,
      name: ghUser.name || ghUser.login,
      email,
      avatarUrl: ghUser.avatar_url,
      accessToken
    };

    const sessionToken = signToken(sessionPayload, 60 * 60 * 24 * 7);
    const sessionCookie = buildCookie(SESSION_COOKIE_NAME, sessionToken, {
      maxAge: 60 * 60 * 24 * 7,
      secure
    });

    return redirect(res, `${origin}/dashboard`, [clearStateCookie, sessionCookie]);
  } catch {
    return redirect(res, `${origin}/login?error=github_auth_failed`, [clearStateCookie]);
  }
}
