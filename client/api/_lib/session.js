import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'cd_session';
export const STATE_COOKIE_NAME = 'gh_oauth_state';

function getSigningSecret() {
  const secret =
    process.env.SESSION_SECRET ||
    process.env.GITHUB_CLIENT_SECRET ||
    '';
  return secret.trim().replace(/^["']|["']$/g, '');
}

function toBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signToken(payload, ttlSeconds = 60 * 60 * 24 * 7) {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error('Missing SESSION_SECRET or GITHUB_CLIENT_SECRET');
  }
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  };
  const encoded = toBase64Url(JSON.stringify(body));
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const secret = getSigningSecret();
  if (!secret) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const data = JSON.parse(fromBase64Url(encoded));
    if (typeof data.exp === 'number' && data.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function isHttpsRequest(req) {
  const proto = String(req.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '');
  return proto.includes('https') || (!host.startsWith('localhost') && !host.startsWith('127.0.0.1'));
}

export function getOrigin(req) {
  const protoHeader = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const host = String(
    req.headers?.['x-forwarded-host'] || req.headers?.host || 'localhost:5173'
  )
    .split(',')[0]
    .trim();
  const proto = protoHeader || (isHttpsRequest(req) ? 'https' : 'http');
  return `${proto}://${host}`;
}

export function buildCookie(name, value, { maxAge, secure }) {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`
  ];
  if (secure) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function sendJson(res, status, data, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(JSON.stringify(data));
}

export function redirect(res, location, cookies = []) {
  res.statusCode = 302;
  if (cookies.length > 0) {
    res.setHeader('Set-Cookie', cookies);
  }
  res.setHeader('Location', location);
  res.end();
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
