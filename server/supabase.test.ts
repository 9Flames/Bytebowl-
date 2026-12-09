import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { OFFICIAL_LAUNCH_ISO } from '../src/shared/launch';
import {
  ADMIN_COOKIE_NAME,
  AdminAuthError,
  authenticateAdminBearer,
  loginAdmin,
  verifySupabaseAdmin,
} from './auth';
import { SupabaseReleaseStore } from './store';
import { createApiRouter } from './app';

interface MockAdminUserRow {
  user_id: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

interface MockAuthUser {
  id: string;
  email: string;
  password: string;
  token: string;
}

interface MockSupabaseState {
  authUsers: MockAuthUser[];
  adminUsers: MockAdminUserRow[];
  apkReleases: Array<Record<string, unknown>>;
  websiteSettings: Array<Record<string, unknown>>;
  bucketObjects: Map<string, { buffer: Buffer; contentType: string }>;
  signedUrlCalls: Array<{ bucket: string; path: string; expiresIn: number }>;
  signedUploadUrlCalls: Array<{ bucket: string; path: string }>;
  adminUsersWritesAttempted: number;
  selectedAdminUsersColumns: string[];
  uuidQueries: Array<{ table: string; column: string; value: unknown }>;
}

const TEST_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_PROD_ADMIN = '91f9195d-8a04-4142-8b91-db4826e72b44';
const UUID_ACTIVE_SUPER = '11111111-1111-4111-8111-111111111111';
const UUID_INACTIVE = '22222222-2222-4222-8222-222222222222';
const UUID_VIEWER = '33333333-3333-4333-8333-333333333333';
const UUID_UNLISTED = '44444444-4444-4444-8444-444444444444';

function makeScryptHash(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function makeValidApkBuffer(contents = 'bytebowl-apk-binary'): {
  buffer: Buffer;
  headerHex: string;
  sha256: string;
} {
  const buffer = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(contents, 'utf8')]);
  const headerHex = buffer.subarray(0, 4).toString('hex');
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { buffer, headerHex, sha256 };
}

function extractCookiePair(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  const firstSegment = setCookieHeader.split(';')[0] || '';
  assert.ok(firstSegment.startsWith(`${ADMIN_COOKIE_NAME}=`));
  return firstSegment;
}

function createMockSupabase(initial?: Partial<MockSupabaseState>) {
  const state: MockSupabaseState = {
    authUsers: initial?.authUsers ?? [],
    adminUsers: initial?.adminUsers ?? [],
    apkReleases: initial?.apkReleases ?? [],
    websiteSettings: initial?.websiteSettings ?? [
      {
        id: 1,
        launch_timestamp: '2026-12-15 11:00:00+00',
        published_release_id: null,
        downloads_enabled: true,
        release_announcement: '',
        updated_by: null,
        updated_at: '2026-12-08T00:00:00.000Z',
      },
    ],
    bucketObjects: initial?.bucketObjects ?? new Map(),
    signedUrlCalls: [],
    signedUploadUrlCalls: [],
    adminUsersWritesAttempted: 0,
    selectedAdminUsersColumns: [],
    uuidQueries: [],
  };

  function validateUuidColumnFilters(
    table: string,
    filters: Array<[string, unknown]>
  ): { message: string } | null {
    const uuidCols =
      table === 'admin_users'
        ? new Set(['user_id'])
        : table === 'apk_releases'
          ? new Set(['id'])
          : table === 'website_settings'
            ? new Set(['published_release_id'])
            : new Set<string>();

    for (const [col, val] of filters) {
      if (uuidCols.has(col)) {
        state.uuidQueries.push({ table, column: col, value: val });
        if (typeof val !== 'string' || !TEST_UUID_REGEX.test(val)) {
          return { message: `invalid input syntax for type uuid: "${String(val)}"` };
        }
      }
    }
    return null;
  }

  function makeQueryBuilder(table: string) {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Record<string, unknown> | null = null;
    const eqFilters: Array<[string, unknown]> = [];
    const neqFilters: Array<[string, unknown]> = [];
    const lteFilters: Array<[string, unknown]> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitNum: number | null = null;
    let expectSingle: 'single' | 'maybeSingle' | null = null;

    const execute = async (): Promise<{ data: unknown; error: { message: string } | null }> => {
      const uuidErr = validateUuidColumnFilters(table, [...eqFilters, ...neqFilters]);
      if (uuidErr) {
        return { data: null, error: uuidErr };
      }

      if (table === 'admin_users') {
        if (op !== 'select') {
          state.adminUsersWritesAttempted += 1;
          return { data: null, error: { message: 'admin_users must never be mutated' } };
        }
        let rows = state.adminUsers.filter((row) =>
          eqFilters.every(([col, val]) => (row as unknown as Record<string, unknown>)[col] === val)
        );
        if (limitNum !== null) rows = rows.slice(0, limitNum);
        if (expectSingle === 'maybeSingle') {
          return { data: rows[0] ?? null, error: null };
        }
        if (expectSingle === 'single') {
          if (!rows[0]) return { data: null, error: { message: 'Not found' } };
          return { data: rows[0], error: null };
        }
        return { data: rows, error: null };
      }

      const collection =
        table === 'apk_releases'
          ? state.apkReleases
          : table === 'website_settings'
            ? state.websiteSettings
            : null;

      if (!collection) {
        return { data: null, error: { message: `Unknown table ${table}` } };
      }

      const matches = (row: Record<string, unknown>) => {
        for (const [col, val] of eqFilters) {
          if (row[col] !== val) return false;
        }
        for (const [col, val] of neqFilters) {
          if (row[col] === val) return false;
        }
        for (const [col, val] of lteFilters) {
          const rowVal = row[col];
          if (rowVal == null) return false;
          if (Date.parse(String(rowVal)) > Date.parse(String(val))) return false;
        }
        return true;
      };

      if (op === 'insert' && payload) {
        const copy = { ...payload };
        collection.push(copy);
        if (expectSingle === 'single' || expectSingle === 'maybeSingle') {
          return { data: { ...copy }, error: null };
        }
        return { data: [{ ...copy }], error: null };
      }

      if (op === 'update' && payload) {
        const updatedRows: Array<Record<string, unknown>> = [];
        for (let i = 0; i < collection.length; i += 1) {
          if (matches(collection[i])) {
            collection[i] = { ...collection[i], ...payload };
            updatedRows.push({ ...collection[i] });
          }
        }
        if (expectSingle === 'single') {
          if (!updatedRows[0]) return { data: null, error: { message: 'Row not found' } };
          return { data: updatedRows[0], error: null };
        }
        if (expectSingle === 'maybeSingle') {
          return { data: updatedRows[0] ?? null, error: null };
        }
        return { data: updatedRows, error: null };
      }

      if (op === 'delete') {
        const remaining = collection.filter((row) => !matches(row));
        collection.length = 0;
        collection.push(...remaining);
        return { data: null, error: null };
      }

      let rows = collection.filter(matches).map((r) => ({ ...r }));
      if (orderCol) {
        rows.sort((a, b) => {
          const av = String(a[orderCol!] ?? '');
          const bv = String(b[orderCol!] ?? '');
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (limitNum !== null) {
        rows = rows.slice(0, limitNum);
      }

      if (expectSingle === 'maybeSingle') {
        return { data: rows[0] ?? null, error: null };
      }
      if (expectSingle === 'single') {
        if (!rows[0]) return { data: null, error: { message: 'Row not found' } };
        return { data: rows[0], error: null };
      }
      return { data: rows, error: null };
    };

    const builder = {
      select(columns = '*') {
        if (table === 'admin_users') {
          state.selectedAdminUsersColumns.push(columns);
          const cols = columns.split(',').map((c) => c.trim());
          if (cols.includes('id')) {
            throw new Error('BUG: queried non-existent column id on admin_users');
          }
        }
        return builder;
      },
      insert(obj: Record<string, unknown>) {
        op = 'insert';
        payload = obj;
        return builder;
      },
      update(obj: Record<string, unknown>) {
        op = 'update';
        payload = obj;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        eqFilters.push([col, val]);
        return builder;
      },
      neq(col: string, val: unknown) {
        neqFilters.push([col, val]);
        return builder;
      },
      lte(col: string, val: unknown) {
        lteFilters.push([col, val]);
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit(n: number) {
        limitNum = n;
        return builder;
      },
      maybeSingle() {
        expectSingle = 'maybeSingle';
        return execute();
      },
      single() {
        expectSingle = 'single';
        return execute();
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?: ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
      ) {
        return execute().then(onfulfilled, onrejected);
      },
    };
    return builder;
  }

  const client = {
    auth: {
      async getUser(token: string) {
        const user = state.authUsers.find((u) => u.token === token);
        if (!user) {
          return { data: { user: null }, error: { message: 'Invalid JWT' } };
        }
        return { data: { user: { id: user.id, email: user.email } }, error: null };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const user = state.authUsers.find(
          (u) => u.email.toLowerCase() === email.toLowerCase() && u.password === password
        );
        if (!user) {
          return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
        }
        return {
          data: {
            user: { id: user.id, email: user.email },
            session: {
              access_token: user.token,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
            },
          },
          error: null,
        };
      },
    },
    from(table: string) {
      return makeQueryBuilder(table);
    },
    storage: {
      from(bucket: string) {
        return {
          async createSignedUploadUrl(storagePath: string) {
            if (bucket !== 'apk-releases') {
              return { data: null, error: { message: 'Invalid bucket' } };
            }
            state.signedUploadUrlCalls.push({ bucket, path: storagePath });
            return {
              data: {
                signedUrl: `https://example.supabase.co/storage/v1/upload/sign/${bucket}/${storagePath}?token=upload-tok`,
                path: storagePath,
                token: 'upload-tok',
              },
              error: null,
            };
          },
          async list(folder: string, opts?: { limit?: number; search?: string }) {
            const prefix = folder ? `${folder}/` : '';
            const items: Array<{ name: string }> = [];
            for (const key of state.bucketObjects.keys()) {
              if (!key.startsWith(prefix)) continue;
              const name = key.slice(prefix.length);
              if (name.includes('/')) continue;
              if (opts?.search && name !== opts.search) continue;
              items.push({ name });
            }
            return { data: items, error: null };
          },
          async upload(storagePath: string, fileBuf: Buffer, opts: { contentType: string }) {
            if (bucket !== 'apk-releases') {
              return { data: null, error: { message: 'Invalid bucket' } };
            }
            state.bucketObjects.set(storagePath, {
              buffer: Buffer.from(fileBuf),
              contentType: opts.contentType,
            });
            return { data: { path: storagePath }, error: null };
          },
          async remove(paths: string[]) {
            for (const p of paths) {
              state.bucketObjects.delete(p);
            }
            return { data: [], error: null };
          },
          async createSignedUrl(storagePath: string, expiresIn: number) {
            if (!state.bucketObjects.has(storagePath)) {
              return { data: null, error: { message: 'Object not found' } };
            }
            state.signedUrlCalls.push({ bucket, path: storagePath, expiresIn });
            return {
              data: {
                signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucket}/${storagePath}?token=signed-ok`,
              },
              error: null,
            };
          },
        };
      },
    },
  };

  return {
    state,
    client: client as unknown as SupabaseClient,
  };
}

async function startTestServer(router: express.Router) {
  const app = express();
  app.use('/api', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral port');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('verifySupabaseAdmin enforces user_id match, is_active=true, authorised role, rejects non-UUIDs, and never selects id or mutates admin_users', async () => {
  const { client, state } = createMockSupabase({
    authUsers: [
      { id: UUID_ACTIVE_SUPER, email: 'founder@bytebowl.app', password: 'pw1', token: 'tok-super' },
      { id: UUID_INACTIVE, email: 'inactive@bytebowl.app', password: 'pw2', token: 'tok-inactive' },
      { id: UUID_VIEWER, email: 'viewer@bytebowl.app', password: 'pw3', token: 'tok-viewer' },
      { id: UUID_UNLISTED, email: 'user@bytebowl.app', password: 'pw4', token: 'tok-unlisted' },
    ],
    adminUsers: [
      {
        user_id: UUID_ACTIVE_SUPER,
        email: 'founder@bytebowl.app',
        role: 'super_admin',
        is_active: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
      {
        user_id: UUID_INACTIVE,
        email: 'inactive@bytebowl.app',
        role: 'admin',
        is_active: false,
        created_at: '2026-01-01T00:00:00.000Z',
      },
      {
        user_id: UUID_VIEWER,
        email: 'viewer@bytebowl.app',
        role: 'viewer',
        is_active: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  });

  // Never pass a role or username string into Postgres admin_users.user_id
  const roleAsUserId = await verifySupabaseAdmin(client, 'admin');
  assert.equal(roleAsUserId.authorized, false);
  assert.equal(roleAsUserId.statusCode, 403);
  assert.equal(
    state.uuidQueries.some((q) => q.value === 'admin'),
    false,
    'Non-UUID "admin" must be rejected before querying admin_users.user_id'
  );

  const ok = await verifySupabaseAdmin(client, UUID_ACTIVE_SUPER, 'founder@bytebowl.app');
  assert.equal(ok.authorized, true);
  assert.equal(ok.role, 'super_admin');

  const inactive = await verifySupabaseAdmin(client, UUID_INACTIVE, 'inactive@bytebowl.app');
  assert.equal(inactive.authorized, false);
  assert.equal(inactive.statusCode, 403);

  const badRole = await verifySupabaseAdmin(client, UUID_VIEWER, 'viewer@bytebowl.app');
  assert.equal(badRole.authorized, false);
  assert.equal(badRole.statusCode, 403);

  const unlisted = await verifySupabaseAdmin(client, UUID_UNLISTED, 'user@bytebowl.app');
  assert.equal(unlisted.authorized, false);
  assert.equal(unlisted.statusCode, 403);

  const prevAllowedEmails = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = 'inactive@bytebowl.app,founder@bytebowl.app';
  try {
    const bypassed = await verifySupabaseAdmin(client, UUID_INACTIVE, 'inactive@bytebowl.app');
    assert.equal(bypassed.authorized, false);
  } finally {
    if (prevAllowedEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = prevAllowedEmails;
  }

  assert.equal(state.adminUsersWritesAttempted, 0);
  assert.ok(state.selectedAdminUsersColumns.length > 0);
  for (const cols of state.selectedAdminUsersColumns) {
    assert.equal(cols.split(',').map((c) => c.trim()).includes('id'), false);
  }
});

test('authenticateAdminBearer and email loginAdmin verify JWT and enforce admin_users rules', async () => {
  const { client } = createMockSupabase({
    authUsers: [
      { id: UUID_PROD_ADMIN, email: 'admin@bytebowl.app', password: 'secret-password', token: 'valid-jwt' },
      { id: UUID_INACTIVE, email: 'off@bytebowl.app', password: 'secret-password', token: 'inactive-jwt' },
    ],
    adminUsers: [
      {
        user_id: UUID_PROD_ADMIN,
        email: 'admin@bytebowl.app',
        role: 'admin',
        is_active: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
      {
        user_id: UUID_INACTIVE,
        email: 'off@bytebowl.app',
        role: 'admin',
        is_active: false,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  });

  const deps = { supabaseAdminClient: client, supabaseAuthClient: client };

  const loggedIn = await loginAdmin('admin@bytebowl.app', 'secret-password', deps);
  assert.ok(loggedIn.token.includes('.'));
  assert.equal(loggedIn.role, 'admin');

  await assert.rejects(
    () => loginAdmin('off@bytebowl.app', 'secret-password', deps),
    (err: unknown) => err instanceof AdminAuthError && err.statusCode === 403
  );

  const session = await authenticateAdminBearer('Bearer valid-jwt', deps);
  assert.equal(session?.userId, UUID_PROD_ADMIN);
  assert.equal(session?.role, 'admin');
  assert.equal(session?.authMode, 'supabase');

  await assert.rejects(
    () => authenticateAdminBearer('Bearer forged-jwt', deps),
    (err: unknown) => err instanceof AdminAuthError && err.statusCode === 401
  );

  await assert.rejects(
    () => authenticateAdminBearer('Bearer inactive-jwt', deps),
    (err: unknown) => err instanceof AdminAuthError && err.statusCode === 403
  );
});

test('Username nexora cookie auth, CSRF enforcement, revocation on logout, and admin_users active check', async () => {
  const { client, state } = createMockSupabase({
    adminUsers: [
      {
        user_id: UUID_PROD_ADMIN,
        email: 'nexora@bytebowl.app',
        role: 'super_admin',
        is_active: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  });

  const prevPassword = process.env.ADMIN_PASSWORD;
  const prevHash = process.env.ADMIN_PASSWORD_HASH;
  const prevUsername = process.env.ADMIN_USERNAME;

  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD_HASH;
  process.env.ADMIN_USERNAME = 'nexora';

  const store = new SupabaseReleaseStore(client);
  const router = createApiRouter({
    getStore: () => store,
    authDeps: { supabaseAdminClient: client, supabaseAuthClient: client },
  });
  const srv = await startTestServer(router);

  try {
    // 1. Fails closed with 503 if server password secret is unconfigured
    const unconfiguredRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nexora', password: 'anything' }),
    });
    assert.equal(unconfiguredRes.status, 503);

    // Configure scrypt hash server-side
    process.env.ADMIN_PASSWORD_HASH = makeScryptHash('StrongNexoraSecret!2026');

    // 2. Rejects wrong password and wrong username
    const badPwRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nexora', password: 'wrong-password' }),
    });
    assert.equal(badPwRes.status, 401);

    const badUserRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'other', password: 'StrongNexoraSecret!2026' }),
    });
    assert.equal(badUserRes.status, 401);

    // 3. Valid nexora login issues HttpOnly signed cookie linked to active admin_users record
    const loginRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nexora', password: 'StrongNexoraSecret!2026' }),
    });
    assert.equal(loginRes.status, 200);
    const setCookieHeader = loginRes.headers.get('set-cookie');
    assert.ok(setCookieHeader?.includes('HttpOnly'));
    const cookieHeader = extractCookiePair(setCookieHeader);

    const loginJson = (await loginRes.json()) as {
      authenticated: boolean;
      admin: { username: string; role: string };
    };
    assert.equal(loginJson.authenticated, true);
    assert.equal(loginJson.admin.username, 'nexora');
    assert.equal(loginJson.admin.role, 'super_admin');

    // 4. Authenticated /me works with cookie
    const meRes = await fetch(`${srv.baseUrl}/api/admin/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(meRes.status, 200);

    // 5. Cookie mutation WITHOUT CSRF header/Origin is rejected (403)
    const csrfBlocked = await fetch(`${srv.baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ releaseAnnouncement: 'Forged cross-site update' }),
    });
    assert.equal(csrfBlocked.status, 403);

    // 6. Deactivating admin_users.is_active immediately rejects cookie requests
    state.adminUsers[0].is_active = false;
    const deactivatedRes = await fetch(`${srv.baseUrl}/api/admin/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(deactivatedRes.status, 403);
    state.adminUsers[0].is_active = true;

    // 7. Logout revokes cookie token on server so reuse returns 401
    const logoutRes = await fetch(`${srv.baseUrl}/api/admin/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    assert.equal(logoutRes.status, 200);

    const reusedAfterLogout = await fetch(`${srv.baseUrl}/api/admin/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(reusedAfterLogout.status, 401);
    assert.equal(state.adminUsersWritesAttempted, 0);
  } finally {
    await srv.close();
    if (prevPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPassword;
    if (prevHash === undefined) delete process.env.ADMIN_PASSWORD_HASH;
    else process.env.ADMIN_PASSWORD_HASH = prevHash;
    if (prevUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = prevUsername;
  }
});

test('Direct signed APK upload to private bucket, replacement, archiving, publishing, and launch-gated signed downloads', async () => {
  const { client, state } = createMockSupabase({
    adminUsers: [
      {
        user_id: UUID_PROD_ADMIN,
        email: 'admin@nexoralabs.app',
        role: 'super_admin',
        is_active: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  });

  const prevPassword = process.env.ADMIN_PASSWORD;
  const prevHash = process.env.ADMIN_PASSWORD_HASH;
  const prevUsername = process.env.ADMIN_USERNAME;
  process.env.ADMIN_USERNAME = 'nexora';
  delete process.env.ADMIN_PASSWORD_HASH;
  process.env.ADMIN_PASSWORD = 'ByteBowl-Admin-Test-Password!';

  let simulatedNowMs = Date.parse('2026-12-10T12:00:00.000Z'); // Pre-launch
  const store = new SupabaseReleaseStore(client);
  const router = createApiRouter({
    getStore: () => store,
    authDeps: { supabaseAdminClient: client, supabaseAuthClient: client },
    now: () => simulatedNowMs,
  });

  const srv = await startTestServer(router);
  try {
    // 1. Login via username nexora cookie
    const loginRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nexora', password: 'ByteBowl-Admin-Test-Password!' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractCookiePair(loginRes.headers.get('set-cookie'));
    const adminHeaders = {
      Cookie: cookie,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };

    // 2. Step 1: Request signed upload URL for valid APK
    const apkV1 = makeValidApkBuffer('bytebowl-v1.0.0-binary');
    const reserveRes = await fetch(`${srv.baseUrl}/api/admin/releases/upload-url`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        filename: 'bytebowl-release.apk',
        fileSizeBytes: apkV1.buffer.length,
        headerHex: apkV1.headerHex,
        sha256: apkV1.sha256,
        version: '1.0.0',
        title: 'ByteBowl Launch Release',
        minAndroidVersion: 'Android 8.0 (API 26)',
      }),
    });
    assert.equal(reserveRes.status, 201);
    const reservation = (await reserveRes.json()) as {
      uploadMode: string;
      releaseId: string;
      storagePath: string;
      signedUrl: string;
    };
    assert.equal(reservation.uploadMode, 'supabase_signed');
    assert.match(reservation.signedUrl, /\/storage\/v1\/upload\/sign\/apk-releases\//);

    // Step 2: Simulate client uploading directly to private bucket 'apk-releases' using signed upload URL
    // Calling /complete before storage object exists must fail cleanly
    const earlyComplete = await fetch(`${srv.baseUrl}/api/admin/releases/complete`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        releaseId: reservation.releaseId,
        storagePath: reservation.storagePath,
        version: '1.0.0',
        title: 'ByteBowl Launch Release',
        minAndroidVersion: 'Android 8.0 (API 26)',
        releaseNotes: 'Official Android build',
        fileSizeBytes: apkV1.buffer.length,
        sha256: apkV1.sha256,
        status: 'draft',
      }),
    });
    assert.equal(earlyComplete.status, 400);

    // Put object into private bucket
    state.bucketObjects.set(reservation.storagePath, {
      buffer: apkV1.buffer,
      contentType: 'application/vnd.android.package-archive',
    });

    const completeRes = await fetch(`${srv.baseUrl}/api/admin/releases/complete`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        releaseId: reservation.releaseId,
        storagePath: reservation.storagePath,
        version: '1.0.0',
        title: 'ByteBowl Launch Release',
        minAndroidVersion: 'Android 8.0 (API 26)',
        releaseNotes: 'Official Android build',
        fileSizeBytes: apkV1.buffer.length,
        sha256: apkV1.sha256,
        status: 'draft',
      }),
    });
    assert.equal(completeRes.status, 201);
    const createdJson = (await completeRes.json()) as {
      release: { id: string; storagePath: string; status: string };
    };
    assert.equal(createdJson.release.status, 'draft');

    // 3. Publish release
    const pubRes = await fetch(
      `${srv.baseUrl}/api/admin/releases/${createdJson.release.id}/publish`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      }
    );
    assert.equal(pubRes.status, 200);
    assert.equal(state.websiteSettings[0].published_release_id, createdJson.release.id);

    // 4. Replace APK binary via signed upload URL (replace-url -> private storage -> replace-complete)
    const apkV1Hotfix = makeValidApkBuffer('bytebowl-v1.0.1-binary');
    const replaceReserve = await fetch(
      `${srv.baseUrl}/api/admin/releases/${createdJson.release.id}/replace-url`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          filename: 'bytebowl-v1.0.1.apk',
          fileSizeBytes: apkV1Hotfix.buffer.length,
          headerHex: apkV1Hotfix.headerHex,
          sha256: apkV1Hotfix.sha256,
          version: '1.0.1',
          title: 'ByteBowl Launch Hotfix',
          minAndroidVersion: 'Android 8.0 (API 26)',
        }),
      }
    );
    assert.equal(replaceReserve.status, 201);
    const replaceMeta = (await replaceReserve.json()) as { storagePath: string };
    state.bucketObjects.set(replaceMeta.storagePath, {
      buffer: apkV1Hotfix.buffer,
      contentType: 'application/vnd.android.package-archive',
    });

    const replaceComplete = await fetch(
      `${srv.baseUrl}/api/admin/releases/${createdJson.release.id}/replace-complete`,
      {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          storagePath: replaceMeta.storagePath,
          version: '1.0.1',
          title: 'ByteBowl Launch Hotfix',
          minAndroidVersion: 'Android 8.0 (API 26)',
          releaseNotes: 'Hotfix release',
          fileSizeBytes: apkV1Hotfix.buffer.length,
          sha256: apkV1Hotfix.sha256,
        }),
      }
    );
    assert.equal(replaceComplete.status, 200);
    // Old APK object cleaned up cleanly
    assert.equal(state.bucketObjects.has(reservation.storagePath), false);
    assert.equal(state.bucketObjects.has(replaceMeta.storagePath), true);

    // 5. Launch gate enforcement: BEFORE launch returns 403, AT/AFTER launch issues signed download URL
    const preLaunchDownload = await fetch(`${srv.baseUrl}/api/release/download`, {
      redirect: 'manual',
    });
    assert.equal(preLaunchDownload.status, 403);
    assert.equal(state.signedUrlCalls.length, 0);

    simulatedNowMs = Date.parse('2026-12-15T11:00:00.000Z');
    const postLaunchDownload = await fetch(`${srv.baseUrl}/api/release/download`, {
      redirect: 'manual',
    });
    assert.equal(postLaunchDownload.status, 302);
    assert.match(
      postLaunchDownload.headers.get('location') || '',
      /\/storage\/v1\/object\/sign\/apk-releases\//
    );
    assert.equal(state.signedUrlCalls.length, 1);

    // 6. Archive release -> clears website_settings.published_release_id and blocks public downloads
    const archiveRes = await fetch(
      `${srv.baseUrl}/api/admin/releases/${createdJson.release.id}/archive`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      }
    );
    assert.equal(archiveRes.status, 200);
    assert.equal(state.websiteSettings[0].published_release_id, null);

    const afterArchiveDownload = await fetch(`${srv.baseUrl}/api/release/download`, {
      redirect: 'manual',
    });
    assert.equal(afterArchiveDownload.status, 404);
    assert.equal(state.signedUrlCalls.length, 1);

    // 7. Delete archived release
    const delRes = await fetch(`${srv.baseUrl}/api/admin/releases/${createdJson.release.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(delRes.status, 200);
    assert.equal(state.apkReleases.length, 0);
    assert.equal(state.bucketObjects.has(replaceMeta.storagePath), false);
    assert.equal(state.adminUsersWritesAttempted, 0);
    assert.equal(
      Date.parse(String(state.websiteSettings[0].launch_timestamp)),
      Date.parse(OFFICIAL_LAUNCH_ISO)
    );
  } finally {
    await srv.close();
    if (prevPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPassword;
    if (prevHash === undefined) delete process.env.ADMIN_PASSWORD_HASH;
    else process.env.ADMIN_PASSWORD_HASH = prevHash;
    if (prevUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = prevUsername;
  }
});

test('Regression: production admin_users record (91f9195d-8a04-4142-8b91-db4826e72b44, role=admin) never passes "admin" as user_id', async () => {
  const { client, state } = createMockSupabase({
    authUsers: [
      {
        id: UUID_PROD_ADMIN,
        email: 'founder@bytebowl.app',
        password: 'SupabaseUserPw!2026',
        token: 'prod-supabase-jwt',
      },
    ],
    adminUsers: [
      {
        user_id: UUID_PROD_ADMIN,
        email: 'founder@bytebowl.app',
        role: 'admin',
        is_active: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  });

  const prevPassword = process.env.ADMIN_PASSWORD;
  const prevHash = process.env.ADMIN_PASSWORD_HASH;
  const prevUsername = process.env.ADMIN_USERNAME;
  const prevPinned = process.env.ADMIN_SUPABASE_USER_ID;

  process.env.ADMIN_USERNAME = 'nexora';
  delete process.env.ADMIN_PASSWORD_HASH;
  process.env.ADMIN_PASSWORD = 'ByteBowl-Prod-Test-Password!';

  const store = new SupabaseReleaseStore(client);
  const router = createApiRouter({
    getStore: () => store,
    authDeps: { supabaseAdminClient: client, supabaseAuthClient: client },
  });
  const srv = await startTestServer(router);

  try {
    // Scenario 1: ADMIN_SUPABASE_USER_ID mistakenly holds the role string "admin"
    process.env.ADMIN_SUPABASE_USER_ID = 'admin';

    const loginRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nexora', password: 'ByteBowl-Prod-Test-Password!' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractCookiePair(loginRes.headers.get('set-cookie'));
    const loginJson = (await loginRes.json()) as {
      authenticated: boolean;
      token: string;
      admin: { username: string; role: string; authMode: string };
    };
    assert.equal(loginJson.authenticated, true);
    assert.equal(loginJson.admin.role, 'admin');
    assert.equal(loginJson.admin.authMode, 'supabase');

    // Scenario 2: Verify cookie + Bearer session lookup uses actual UUID, not "admin"
    const statusRes = await fetch(`${srv.baseUrl}/api/admin/auth/status`, {
      headers: { Cookie: cookie },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      authenticated: boolean;
      admin: { role: string } | null;
    };
    assert.equal(statusJson.authenticated, true);
    assert.equal(statusJson.admin?.role, 'admin');

    const dashRes = await fetch(`${srv.baseUrl}/api/admin/dashboard`, {
      headers: { Authorization: `Bearer ${loginJson.token}` },
    });
    assert.equal(dashRes.status, 200);

    // Scenario 3: ADMIN_SUPABASE_USER_ID explicitly set to the actual UUID 91f9195d-8a04-4142-8b91-db4826e72b44
    process.env.ADMIN_SUPABASE_USER_ID = UUID_PROD_ADMIN;
    const pinnedRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nexora', password: 'ByteBowl-Prod-Test-Password!' }),
    });
    assert.equal(pinnedRes.status, 200);

    // Scenario 4: Invalid non-UUID non-role string in ADMIN_SUPABASE_USER_ID fails safely without Postgres error
    process.env.ADMIN_SUPABASE_USER_ID = 'not-a-valid-uuid';
    const invalidPinRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nexora', password: 'ByteBowl-Prod-Test-Password!' }),
    });
    assert.equal(invalidPinRes.status, 403);

    // Scenario 5: Supabase email+password login extracts user.id UUID and checks role/is_active
    delete process.env.ADMIN_SUPABASE_USER_ID;
    const emailLoginRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'founder@bytebowl.app',
        password: 'SupabaseUserPw!2026',
      }),
    });
    assert.equal(emailLoginRes.status, 200);

    // Every single query against admin_users.user_id used a valid UUID (never "admin" or "nexora")
    assert.ok(state.uuidQueries.length > 0);
    for (const q of state.uuidQueries) {
      assert.match(String(q.value), TEST_UUID_REGEX);
    }
    assert.equal(state.adminUsersWritesAttempted, 0);
  } finally {
    await srv.close();
    if (prevPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPassword;
    if (prevHash === undefined) delete process.env.ADMIN_PASSWORD_HASH;
    else process.env.ADMIN_PASSWORD_HASH = prevHash;
    if (prevUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = prevUsername;
    if (prevPinned === undefined) delete process.env.ADMIN_SUPABASE_USER_ID;
    else process.env.ADMIN_SUPABASE_USER_ID = prevPinned;
  }
});
