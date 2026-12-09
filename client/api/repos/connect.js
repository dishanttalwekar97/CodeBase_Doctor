import {
  SESSION_COOKIE_NAME,
  parseCookies,
  readJsonBody,
  sendJson,
  verifyToken
} from '../_lib/session.js';
import { parseGitHubRepoUrl } from '../_lib/analyzer.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const body = await readJsonBody(req);
  const parsed = parseGitHubRepoUrl(body?.url);
  if (!parsed) {
    return sendJson(res, 400, {
      error: 'Invalid GitHub URL format. Use https://github.com/owner/repo format.'
    });
  }

  const { owner, name } = parsed;
  const cookies = parseCookies(req);
  const session = verifyToken(cookies[SESSION_COOKIE_NAME]);

  const headers = {
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'Codebase-Doctor-App'
  };
  if (session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }

  try {
    let ghRes = await fetch(`https://api.github.com/repos/${owner}/${name}`, {
      headers,
      signal: AbortSignal.timeout(5000)
    });
    if (ghRes.status === 401 && session?.accessToken) {
      delete headers.Authorization;
      ghRes = await fetch(`https://api.github.com/repos/${owner}/${name}`, {
        headers,
        signal: AbortSignal.timeout(5000)
      });
    }
    if (!ghRes.ok) {
      const errData = await ghRes.json().catch(() => ({}));
      return sendJson(res, ghRes.status === 404 ? 404 : 400, {
        error:
          errData.message ||
          `Repository ${owner}/${name} not accessible. If it is private, please log in with GitHub first.`
      });
    }

    const ghRepo = await ghRes.json();
    const now = new Date().toISOString();

    return sendJson(res, 200, {
      id: `vrepo_${owner}_${name}`,
      url: ghRepo.html_url || `https://github.com/${owner}/${name}`,
      owner: ghRepo.owner?.login || owner,
      name: ghRepo.name || name,
      defaultBranch: ghRepo.default_branch || 'main',
      isPrivate: Boolean(ghRepo.private),
      scans: [],
      createdAt: now,
      updatedAt: now
    });
  } catch (err) {
    return sendJson(res, 500, { error: `Failed to connect repository: ${err.message}` });
  }
}
