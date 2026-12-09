import {
  SESSION_COOKIE_NAME,
  parseCookies,
  sendJson,
  verifyToken
} from '../_lib/session.js';

export default async function handler(req, res) {
  const cookies = parseCookies(req);
  const session = verifyToken(cookies[SESSION_COOKIE_NAME]);
  const isDemo = Boolean(session?.isDemo || session?.githubId === 'demo-user-100');

  return sendJson(res, 200, {
    success: true,
    demoMode: isDemo,
    modeLabel: isDemo ? 'Demo Mode' : 'Production Real Mode'
  });
}
