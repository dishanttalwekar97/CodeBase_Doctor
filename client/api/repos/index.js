import { sendJson } from '../_lib/session.js';

export default async function handler(_req, res) {
  return sendJson(res, 200, []);
}
