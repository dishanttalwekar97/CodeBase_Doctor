import {
  SESSION_COOKIE_NAME,
  buildCookie,
  isHttpsRequest,
  sendJson,
  signToken
} from '../_lib/session.js';

export default async function handler(req, res) {
  const demoUser = {
    id: 'demo_user_100',
    githubId: 'demo-user-100',
    username: 'dev-architect',
    name: 'Senior Dev Architect',
    email: 'demo@codebasedoctor.com',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
    isDemo: true
  };

  try {
    const token = signToken(demoUser, 60 * 60 * 24);
    const cookie = buildCookie(SESSION_COOKIE_NAME, token, {
      maxAge: 60 * 60 * 24,
      secure: isHttpsRequest(req)
    });
    return sendJson(res, 200, { success: true, user: demoUser }, { 'Set-Cookie': cookie });
  } catch {
    return sendJson(res, 200, { success: true, user: demoUser });
  }
}
