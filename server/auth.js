import {createRemoteJWKSet, jwtVerify} from 'jose';

const jwksByDomain = new Map();

export function isLocalRequest(request) {
  const {hostname} = new URL(request.url);
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]';
}

function accessConfig(env) {
  const rawDomain = (env?.CF_ACCESS_TEAM_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const audience = (env?.CF_ACCESS_AUD || '').trim();
  if (!rawDomain || !audience) return null;
  return {teamDomain: rawDomain, audience};
}

function getJWKS(teamDomain) {
  if (!jwksByDomain.has(teamDomain)) {
    jwksByDomain.set(teamDomain, createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`)));
  }
  return jwksByDomain.get(teamDomain);
}

function extractAccessToken(request) {
  const headerToken = request.headers.get('Cf-Access-Jwt-Assertion')?.trim();
  if (headerToken) return headerToken;
  const cookieHeader = request.headers.get('Cookie') || '';
  const match = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(cookieHeader);
  return match ? decodeURIComponent(match[1]) : '';
}

export function authConfigured(env, request) {
  return (request && isLocalRequest(request)) || Boolean(accessConfig(env));
}

export async function authenticate(request, env) {
  if (isLocalRequest(request)) return {mode: 'local'};
  const config = accessConfig(env);
  if (!config) {
    throw Object.assign(
      new Error('Admin access is not configured. Protect this endpoint with Cloudflare Access (CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD) or run locally.'),
      {status: 503},
    );
  }
  const token = extractAccessToken(request);
  if (!token) throw Object.assign(new Error('Cloudflare Access authentication required.'), {status: 401});
  try {
    await jwtVerify(token, getJWKS(config.teamDomain), {
      issuer: `https://${config.teamDomain}`,
      audience: config.audience,
      algorithms: ['RS256'],
    });
    return {mode: 'cloudflare-access'};
  } catch {
    throw Object.assign(new Error('Cloudflare Access session is invalid or expired.'), {status: 401});
  }
}
