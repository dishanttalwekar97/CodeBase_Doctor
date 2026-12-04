import {
  SESSION_COOKIE_NAME,
  buildCookie,
  isHttpsRequest,
  sendJson
} from '../_lib/session.js';

export default async function handler(req, res) {
  const clearCookie = buildCookie(SESSION_COOKIE_NAME, '', {
    maxAge: 0,
    secure: isHttpsRequest(req)
  });

  return sendJson(
    res,
    200,
    { success: true },
    { 'Set-Cookie': clearCookie }
  );
}
