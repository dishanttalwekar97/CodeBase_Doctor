import {
  SESSION_COOKIE_NAME,
  parseCookies,
  sendJson,
  verifyToken
} from '../_lib/session.js';

export default async function handler(req, res) {
  const cookies = parseCookies(req);
  const session = verifyToken(cookies[SESSION_COOKIE_NAME]);

  if (!session) {
    return sendJson(res, 401, { user: null, isDemo: false, demoMode: false });
  }

  const { accessToken: _omit, exp: _exp, ...safeUser } = session;
  return sendJson(res, 200, {
    user: safeUser,
    isDemo: false,
    demoMode: false
  });
}
