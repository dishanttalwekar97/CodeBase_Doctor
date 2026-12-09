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
    return sendJson(res, 401, {
      error: 'Unauthorized. Please log in with GitHub first.',
      repos: []
    });
  }

  if (session.isDemo || session.githubId === 'demo-user-100' || !session.accessToken) {
    return sendJson(res, 200, []);
  }

  try {
    const ghRes = await fetch(
      'https://api.github.com/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=50',
      {
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          Accept: 'application/vnd.github.v3+json',
          'User-Agent': 'Codebase-Doctor-App'
        }
      }
    );

    if (!ghRes.ok) {
      return sendJson(res, ghRes.status, {
        error: 'Failed to fetch repositories from GitHub',
        repos: []
      });
    }

    const rawRepos = await ghRes.json();
    const formattedRepos = (Array.isArray(rawRepos) ? rawRepos : []).map(r => ({
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      owner: r.owner?.login,
      htmlUrl: r.html_url,
      description: r.description,
      defaultBranch: r.default_branch || 'main',
      isPrivate: r.private || false,
      stars: r.stargazers_count || 0,
      language: r.language || 'TypeScript'
    }));

    return sendJson(res, 200, formattedRepos);
  } catch (err) {
    return sendJson(res, 500, {
      error: `Failed to fetch repositories from GitHub: ${err.message}`,
      repos: []
    });
  }
}
