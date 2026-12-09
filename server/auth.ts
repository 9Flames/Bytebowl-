import crypto from 'node:crypto';
import type { Request } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const ADMIN_COOKIE_NAME = 'bytebowl_admin_session';

export interface AdminSession {
  jti?: string;
  userId?: string;
  username: string;
  email: string;
  role: string;
  authMode: 'supabase' | 'server_secret';
  authenticatedVia: 'cookie' | 'bearer';
}

export interface AuthStatusResponse {
  authMode: 'supabase' | 'server_secret';
  passwordConfigured: boolean;
  supabaseConfigured: boolean;
}

export class AdminAuthError extends Error {
  public readonly statusCode: 401 | 403 | 500 | 503;

  constructor(statusCode: 401 | 403 | 500 | 503, message: string) {
    super(message);
    this.name = 'AdminAuthError';
    this.statusCode = statusCode;
  }
}

export interface SupabaseAuthDeps {
  supabaseAdminClient?: SupabaseClient | null;
  supabaseAuthClient?: SupabaseClient | null;
}

interface AdminUsersRow {
  user_id: string;
  email: string | null;
  role: string | null;
  is_active: boolean | null;
}

interface SignedSessionPayload {
  jti: string;
  userId?: string;
  username: string;
  email: string;
  role: string;
  authMode: 'supabase' | 'server_secret';
  exp: number;
}

const SESSION_SECRET =
  process.env.ADMIN_JWT_SECRET && process.env.ADMIN_JWT_SECRET.length >= 16
    ? process.env.ADMIN_JWT_SECRET
    : crypto.randomBytes(32).toString('hex');

const DEFAULT_AUTHORISED_ADMIN_ROLES = ['admin', 'super_admin', 'owner'];
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Server-side revocation list so explicit sign-out immediately invalidates cookie tokens
const revokedTokenIds = new Set<string>();

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function getAuthorisedAdminRoles(): Set<string> {
  const raw = process.env.ADMIN_ALLOWED_ROLES?.trim();
  const roles = raw
    ? raw
        .split(',')
        .map((r) => r.trim().toLowerCase())
        .filter(Boolean)
    : DEFAULT_AUTHORISED_ADMIN_ROLES;
  return new Set(roles);
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function isAdminPasswordConfigured(): boolean {
  return Boolean(
    process.env.ADMIN_PASSWORD_HASH?.trim() || process.env.ADMIN_PASSWORD?.trim()
  );
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createClient(
    process.env.SUPABASE_URL!.trim(),
    process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}

function getSupabaseAuthClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const url = process.env.SUPABASE_URL!.trim();
  const key =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getAllowedAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || '';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function timingSafeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyConfiguredAdminPassword(candidatePassword: string): {
  configured: boolean;
  valid: boolean;
} {
  const rawHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (rawHash) {
    // Supported formats: "scrypt$<saltHex>$<hashHex>" or "<saltHex>:<hashHex>"
    const parts = rawHash.startsWith('scrypt$')
      ? rawHash.slice('scrypt$'.length).split('$')
      : rawHash.split(':');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { configured: true, valid: false };
    }
    const [saltHex, expectedHex] = parts;
    try {
      const derived = crypto.scryptSync(candidatePassword, saltHex, 64);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) {
        return { configured: true, valid: false };
      }
      return { configured: true, valid: crypto.timingSafeEqual(derived, expected) };
    } catch {
      return { configured: true, valid: false };
    }
  }

  const rawPassword = process.env.ADMIN_PASSWORD?.trim();
  if (rawPassword) {
    return { configured: true, valid: timingSafeEqualUtf8(candidatePassword, rawPassword) };
  }

  return { configured: false, valid: false };
}

function signAdminSessionToken(
  payloadInput: Omit<SignedSessionPayload, 'jti' | 'exp'>,
  ttlMs = 8 * 60 * 60 * 1000
): { token: string; expiresAt: string; payload: SignedSessionPayload } {
  const exp = Date.now() + ttlMs;
  const payload: SignedSessionPayload = {
    jti: crypto.randomUUID(),
    ...payloadInput,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
    payload,
  };
}

function verifyAdminSessionToken(token: string): SignedSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedSessionPayload;
    if (
      !decoded ||
      typeof decoded.jti !== 'string' ||
      typeof decoded.username !== 'string' ||
      typeof decoded.email !== 'string' ||
      typeof decoded.role !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > decoded.exp) {
      return null;
    }
    if (revokedTokenIds.has(decoded.jti)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function revokeAdminSessionToken(token: string | undefined): void {
  if (!token) return;
  const decoded = verifyAdminSessionToken(token);
  if (decoded?.jti) {
    revokedTokenIds.add(decoded.jti);
  }
}

export function getAuthStatus(): AuthStatusResponse {
  const supabaseConfigured = isSupabaseConfigured();
  return {
    authMode: supabaseConfigured ? 'supabase' : 'server_secret',
    passwordConfigured: isAdminPasswordConfigured(),
    supabaseConfigured,
  };
}

export interface AdminVerificationResult {
  authorized: boolean;
  statusCode: 403 | 500;
  reason?: string;
  userId?: string;
  role?: string;
  email?: string;
}

export async function verifySupabaseAdmin(
  supabase: SupabaseClient,
  userId: string,
  authEmail?: string | null
): Promise<AdminVerificationResult> {
  const normalizedUserId = typeof userId === 'string' ? userId.trim() : '';
  if (!normalizedUserId) {
    return {
      authorized: false,
      statusCode: 403,
      reason: 'Authenticated user UUID is missing.',
    };
  }

  if (!isValidUuid(normalizedUserId)) {
    return {
      authorized: false,
      statusCode: 403,
      reason: 'Authenticated user UUID is invalid.',
    };
  }

  const { data, error } = await supabase
    .from('admin_users')
    .select('user_id, email, role, is_active')
    .eq('user_id', normalizedUserId)
    .maybeSingle();

  if (error) {
    return {
      authorized: false,
      statusCode: 500,
      reason: `Failed to verify administrator status: ${error.message}`,
    };
  }

  const row = data as AdminUsersRow | null;
  if (!row) {
    return {
      authorized: false,
      statusCode: 403,
      reason: 'This account is not listed as an authorised ByteBowl administrator.',
    };
  }

  if (row.is_active !== true) {
    return {
      authorized: false,
      statusCode: 403,
      reason: 'This administrator account is currently inactive.',
    };
  }

  const normalizedRole = typeof row.role === 'string' ? row.role.trim().toLowerCase() : '';
  const allowedRoles = getAuthorisedAdminRoles();
  if (!normalizedRole || !allowedRoles.has(normalizedRole)) {
    return {
      authorized: false,
      statusCode: 403,
      reason: 'This account does not hold an authorised administrator role.',
    };
  }

  const resolvedEmail = (authEmail || row.email || '').trim().toLowerCase();
  const allowedEmails = getAllowedAdminEmails();
  if (allowedEmails.length > 0 && (!resolvedEmail || !allowedEmails.includes(resolvedEmail))) {
    return {
      authorized: false,
      statusCode: 403,
      reason: 'Access denied: email is not on the authorised ADMIN_EMAILS allowlist.',
    };
  }

  return {
    authorized: true,
    statusCode: 403,
    userId: row.user_id,
    role: row.role!.trim(),
    email: resolvedEmail,
  };
}

async function resolveActiveSupabaseAdminRecord(
  supabase: SupabaseClient
): Promise<AdminVerificationResult | null> {
  const pinnedRaw = process.env.ADMIN_SUPABASE_USER_ID?.trim() || '';
  if (pinnedRaw && isValidUuid(pinnedRaw)) {
    return verifySupabaseAdmin(supabase, pinnedRaw);
  }

  const allowedRoles = getAuthorisedAdminRoles();
  const allowedEmails = getAllowedAdminEmails();
  const pinnedLower = pinnedRaw.toLowerCase();

  // Never pass a role name, username, or email into a UUID column query.
  if (pinnedRaw && !allowedRoles.has(pinnedLower) && !pinnedLower.includes('@')) {
    return {
      authorized: false,
      statusCode: 403,
      reason: 'ADMIN_SUPABASE_USER_ID must be a valid Supabase user UUID.',
    };
  }

  const { data, error } = await supabase
    .from('admin_users')
    .select('user_id, email, role, is_active')
    .eq('is_active', true);

  if (error) {
    return {
      authorized: false,
      statusCode: 500,
      reason: `Failed to read administrator directory: ${error.message}`,
    };
  }

  const rows = (Array.isArray(data) ? data : []) as AdminUsersRow[];

  const matching = rows.filter((row) => {
    if (!isValidUuid(row.user_id) || row.is_active !== true) return false;
    const role = typeof row.role === 'string' ? row.role.trim().toLowerCase() : '';
    if (!role || !allowedRoles.has(role)) return false;

    const em = (row.email || '').trim().toLowerCase();
    if (allowedEmails.length > 0 && (!em || !allowedEmails.includes(em))) {
      return false;
    }

    if (pinnedRaw) {
      if (allowedRoles.has(pinnedLower)) {
        return role === pinnedLower;
      }
      if (pinnedLower.includes('@')) {
        return em === pinnedLower;
      }
      return false;
    }

    return true;
  });

  if (matching.length === 0) {
    return null;
  }

  // Obtain the authenticated admin's actual UUID and run the standard user_id + role + is_active verification.
  const chosen = matching[0];
  return verifySupabaseAdmin(supabase, chosen.user_id, chosen.email);
}

export async function loginAdmin(
  identifierRaw: string,
  password: string,
  deps?: SupabaseAuthDeps
): Promise<{
  token: string;
  username: string;
  email: string;
  role: string;
  authMode: 'supabase' | 'server_secret';
  expiresAt: string;
}> {
  const identifier = (identifierRaw || '').trim();
  if (!identifier) {
    throw new AdminAuthError(401, 'Enter your administrator username.');
  }
  if (!password) {
    throw new AdminAuthError(401, 'Enter your administrator password.');
  }

  const supabaseAdmin =
    deps?.supabaseAdminClient !== undefined ? deps.supabaseAdminClient : getSupabaseAdminClient();
  const supabaseAuth =
    deps?.supabaseAuthClient !== undefined ? deps.supabaseAuthClient : getSupabaseAuthClient();

  const configuredUsername = (process.env.ADMIN_USERNAME || 'nexora').trim().toLowerCase();

  // Path A: Username authentication ("nexora" or configured ADMIN_USERNAME) against server-side secret
  if (!identifier.includes('@')) {
    const passwordCheck = verifyConfiguredAdminPassword(password);
    if (!passwordCheck.configured) {
      throw new AdminAuthError(
        503,
        'Server administrator secret is not configured yet. Set ADMIN_PASSWORD or ADMIN_PASSWORD_HASH in your server secrets.'
      );
    }

    const usernameMatch = timingSafeEqualUtf8(identifier.toLowerCase(), configuredUsername);
    if (!usernameMatch || !passwordCheck.valid) {
      throw new AdminAuthError(401, 'Invalid administrator username or password.');
    }

    if (supabaseAdmin) {
      const linked = await resolveActiveSupabaseAdminRecord(supabaseAdmin);
      if (linked && !linked.authorized) {
        throw new AdminAuthError(linked.statusCode, linked.reason || 'Administrator access denied.');
      }
      if (!linked || !linked.authorized || !linked.role || !isValidUuid(linked.userId)) {
        throw new AdminAuthError(
          403,
          'No active matching administrator record was found in admin_users.'
        );
      }

      const signed = signAdminSessionToken({
        userId: linked.userId,
        username: configuredUsername,
        email: linked.email || `${configuredUsername}@bytebowl.app`,
        role: linked.role,
        authMode: 'supabase',
      });
      return {
        token: signed.token,
        username: configuredUsername,
        email: signed.payload.email,
        role: signed.payload.role,
        authMode: 'supabase',
        expiresAt: signed.expiresAt,
      };
    }

    const signed = signAdminSessionToken({
      username: configuredUsername,
      email: `${configuredUsername}@bytebowl.app`,
      role: 'super_admin',
      authMode: 'server_secret',
    });
    return {
      token: signed.token,
      username: configuredUsername,
      email: signed.payload.email,
      role: signed.payload.role,
      authMode: signed.payload.authMode,
      expiresAt: signed.expiresAt,
    };
  }

  // Path B: Preserve existing Supabase Auth email sign-in compatibility
  const email = identifier.toLowerCase();
  const allowed = getAllowedAdminEmails();
  if (allowed.length > 0 && !allowed.includes(email)) {
    throw new AdminAuthError(403, 'Access denied: email is not authorised for admin access.');
  }

  if (!supabaseAdmin || !supabaseAuth) {
    throw new AdminAuthError(401, 'Invalid administrator username or password.');
  }

  const { data, error } = await supabaseAuth.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.session || !data.user || !isValidUuid(data.user.id)) {
    throw new AdminAuthError(401, 'Invalid administrator credentials.');
  }

  const verification = await verifySupabaseAdmin(
    supabaseAdmin,
    data.user.id,
    data.user.email || email
  );
  if (!verification.authorized || !verification.role) {
    throw new AdminAuthError(
      verification.statusCode,
      verification.reason || 'This account is not listed as an authorised ByteBowl administrator.'
    );
  }

  const signed = signAdminSessionToken({
    userId: data.user.id,
    username: configuredUsername,
    email: verification.email || email,
    role: verification.role,
    authMode: 'supabase',
  });

  return {
    token: signed.token,
    username: configuredUsername,
    email: signed.payload.email,
    role: signed.payload.role,
    authMode: 'supabase',
    expiresAt: signed.expiresAt,
  };
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function extractAdminCookieToken(req: Pick<Request, 'headers'>): string | undefined {
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[ADMIN_COOKIE_NAME];
}

export function buildAdminCookieHeader(
  req: Pick<Request, 'secure' | 'headers'>,
  token: string,
  maxAgeSeconds = 8 * 60 * 60
): string {
  const isHttps =
    Boolean(req.secure) ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';

  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];

  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  return parts.join('; ');
}

export function buildClearAdminCookieHeader(req: Pick<Request, 'secure' | 'headers'>): string {
  return buildAdminCookieHeader(req, '', 0);
}

export function verifyCsrfForCookieMutation(req: Pick<Request, 'method' | 'headers'>): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const xRequestedWith = String(req.headers['x-requested-with'] || '');
  if (xRequestedWith.toLowerCase() === 'xmlhttprequest') {
    return true;
  }

  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const origin = String(req.headers.origin || '').trim();
  if (origin && hostHeader) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === hostHeader) {
        return true;
      }
    } catch {
      return false;
    }
  }

  const referer = String(req.headers.referer || '').trim();
  if (referer && hostHeader) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (refHost === hostHeader) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

export async function authenticateAdminBearer(
  authHeader: string | undefined,
  deps?: SupabaseAuthDeps
): Promise<AdminSession | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const supabase =
    deps?.supabaseAdminClient !== undefined ? deps.supabaseAdminClient : getSupabaseAdminClient();

  // Check if token is a server-signed session token first
  const signedPayload = verifyAdminSessionToken(token);
  if (signedPayload) {
    if (supabase) {
      const verification = await verifySupabaseAdmin(
        supabase,
        signedPayload.userId || '',
        signedPayload.email
      );
      if (!verification.authorized || !verification.role) {
        throw new AdminAuthError(
          verification.statusCode,
          verification.reason || 'Administrator privileges are required.'
        );
      }
      return {
        jti: signedPayload.jti,
        userId: verification.userId,
        username: signedPayload.username,
        email: verification.email || signedPayload.email,
        role: verification.role,
        authMode: 'supabase',
        authenticatedVia: 'bearer',
      };
    }

    return {
      jti: signedPayload.jti,
      userId: signedPayload.userId,
      username: signedPayload.username,
      email: signedPayload.email,
      role: signedPayload.role,
      authMode: signedPayload.authMode,
      authenticatedVia: 'bearer',
    };
  }

  // Fallback: verify Supabase Auth JWT directly via getUser + admin_users
  if (supabase) {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user || !isValidUuid(data.user.id)) {
      throw new AdminAuthError(401, 'Invalid or expired administrator session.');
    }

    const verification = await verifySupabaseAdmin(
      supabase,
      data.user.id,
      data.user.email
    );
    if (!verification.authorized || !verification.role) {
      throw new AdminAuthError(
        verification.statusCode,
        verification.reason || 'Administrator privileges are required.'
      );
    }

    return {
      userId: data.user.id,
      username: (process.env.ADMIN_USERNAME || 'nexora').trim().toLowerCase(),
      email: verification.email || data.user.email?.toLowerCase() || '',
      role: verification.role,
      authMode: 'supabase',
      authenticatedVia: 'bearer',
    };
  }

  throw new AdminAuthError(401, 'Invalid or expired administrator session.');
}

export async function authenticateAdminRequest(
  req: Pick<Request, 'headers'>,
  deps?: SupabaseAuthDeps
): Promise<AdminSession | null> {
  if (req.headers.authorization?.startsWith('Bearer ')) {
    return authenticateAdminBearer(req.headers.authorization, deps);
  }

  const cookieToken = extractAdminCookieToken(req);
  if (!cookieToken) {
    return null;
  }

  const signedPayload = verifyAdminSessionToken(cookieToken);
  if (!signedPayload) {
    throw new AdminAuthError(401, 'Invalid or expired administrator session cookie.');
  }

  const supabase =
    deps?.supabaseAdminClient !== undefined ? deps.supabaseAdminClient : getSupabaseAdminClient();

  if (supabase) {
    const verification = await verifySupabaseAdmin(
      supabase,
      signedPayload.userId || '',
      signedPayload.email
    );
    if (!verification.authorized || !verification.role) {
      throw new AdminAuthError(
        verification.statusCode,
        verification.reason || 'Administrator privileges are required.'
      );
    }

    return {
      jti: signedPayload.jti,
      userId: verification.userId,
      username: signedPayload.username,
      email: verification.email || signedPayload.email,
      role: verification.role,
      authMode: 'supabase',
      authenticatedVia: 'cookie',
    };
  }

  return {
    jti: signedPayload.jti,
    userId: signedPayload.userId,
    username: signedPayload.username,
    email: signedPayload.email,
    role: signedPayload.role,
    authMode: signedPayload.authMode,
    authenticatedVia: 'cookie',
  };
}
