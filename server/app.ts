import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import multer from 'multer';
import {
  MAX_APK_SIZE_BYTES,
  evaluatePublicReleaseAvailability,
} from '../src/shared/launch';
import {
  AdminAuthError,
  type AdminSession,
  type SupabaseAuthDeps,
  authenticateAdminRequest,
  buildAdminCookieHeader,
  buildClearAdminCookieHeader,
  extractAdminCookieToken,
  getAuthStatus,
  loginAdmin,
  revokeAdminSessionToken,
  verifyCsrfForCookieMutation,
} from './auth';
import { type ReleaseStore, getReleaseStore } from './store';

export interface ApiRouterDeps {
  getStore?: () => ReleaseStore;
  authDeps?: SupabaseAuthDeps;
  now?: () => number;
}

declare global {
  namespace Express {
    interface Request {
      adminSession?: AdminSession;
    }
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_APK_SIZE_BYTES,
    files: 1,
  },
});

export function createApiRouter(deps?: ApiRouterDeps): express.Router {
  const router = express.Router();
  const resolveStore = deps?.getStore ?? (() => getReleaseStore());
  const nowFn = deps?.now ?? (() => Date.now());
  let sessionDownloadCount = 0;

  async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const session = await authenticateAdminRequest(req, deps?.authDeps);
      if (!session) {
        res.status(401).json({ error: 'Administrator authentication is required.' });
        return;
      }

      if (session.authenticatedVia === 'cookie' && !verifyCsrfForCookieMutation(req)) {
        res.status(403).json({ error: 'Cross-site request validation failed.' });
        return;
      }

      req.adminSession = session;
      next();
    } catch (err) {
      if (err instanceof AdminAuthError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid administrator session.',
      });
    }
  }

  router.use(express.json({ limit: '1mb' }));

  // Public server clock + release availability
  router.get('/release/public', async (_req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const { settings, publishedRelease } = await store.getPublicState();
      const payload = evaluatePublicReleaseAvailability(
        settings,
        publishedRelease,
        nowFn()
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to check release availability.',
      });
    }
  });

  // Backend-enforced APK download gate
  router.get('/release/download', async (_req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const { settings, publishedRelease } = await store.getPublicState();
      const evaluation = evaluatePublicReleaseAvailability(
        settings,
        publishedRelease,
        nowFn()
      );

      if (!evaluation.isLaunched) {
        res.status(403).json({
          error: 'Downloads are locked until the official launch on 15 December 2026, 12:00 PM WAT.',
          state: evaluation.state,
        });
        return;
      }

      if (!evaluation.canDownload || !publishedRelease) {
        res.status(404).json({
          error: evaluation.message,
          state: evaluation.state,
        });
        return;
      }

      const payload = await store.getDownloadForPublishedRelease(publishedRelease);
      sessionDownloadCount += 1;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (payload.kind === 'signed_url' && payload.url) {
        res.redirect(302, payload.url);
        return;
      }

      if (payload.kind === 'local_file' && payload.filePath) {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${payload.fileName}"`
        );
        res.setHeader('Content-Length', String(payload.fileSizeBytes));
        fs.createReadStream(payload.filePath).pipe(res);
        return;
      }

      res.status(500).json({ error: 'Unable to prepare APK download.' });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Download failed.',
      });
    }
  });

  // Admin auth status (no public registration)
  router.get('/admin/auth/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    let session: AdminSession | null = null;
    try {
      session = await authenticateAdminRequest(req, deps?.authDeps);
    } catch {
      session = null;
    }
    res.json({
      ...getAuthStatus(),
      authenticated: Boolean(session),
      admin: session
        ? {
            username: session.username,
            email: session.email,
            role: session.role,
            authMode: session.authMode,
          }
        : null,
    });
  });

  router.post('/admin/auth/login', async (req: Request, res: Response) => {
    try {
      const identifier = String(req.body?.username ?? req.body?.email ?? '');
      const password = String(req.body?.password || '');
      const session = await loginAdmin(identifier, password, deps?.authDeps);

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Set-Cookie', buildAdminCookieHeader(req, session.token));
      res.json({
        authenticated: true,
        token: session.token,
        admin: {
          username: session.username,
          email: session.email,
          role: session.role,
          authMode: session.authMode,
        },
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      const status = err instanceof AdminAuthError ? err.statusCode : 401;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Authentication failed.',
      });
    }
  });

  router.post('/admin/auth/logout', (req: Request, res: Response) => {
    const cookieToken = extractAdminCookieToken(req);
    revokeAdminSessionToken(cookieToken);
    if (req.headers.authorization?.startsWith('Bearer ')) {
      revokeAdminSessionToken(req.headers.authorization.slice('Bearer '.length).trim());
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Set-Cookie', buildClearAdminCookieHeader(req));
    res.json({ ok: true });
  });

  router.get('/admin/auth/me', requireAdmin, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      authenticated: true,
      admin: {
        username: req.adminSession!.username,
        email: req.adminSession!.email,
        role: req.adminSession!.role,
        authMode: req.adminSession!.authMode,
      },
    });
  });

  // Protected Admin Dashboard data
  router.get('/admin/dashboard', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const dashboard = await store.getAdminDashboard();
      const published =
        dashboard.releases.find((r) => r.id === dashboard.settings.publishedReleaseId) ??
        dashboard.releases.find((r) => r.status === 'published') ??
        null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ...dashboard,
        stats: {
          totalReleases: dashboard.releases.length,
          draftCount: dashboard.releases.filter((r) => r.status === 'draft').length,
          archivedCount: dashboard.releases.filter((r) => r.status === 'archived').length,
          publishedVersion: published ? published.version : null,
          sessionDownloadCount,
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load dashboard.',
      });
    }
  });

  router.get('/admin/settings', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const dashboard = await store.getAdminDashboard();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ settings: dashboard.settings });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load website settings.',
      });
    }
  });

  // Step 1: Reserve signed upload URL directly to private bucket 'apk-releases' (or local fallback)
  router.post('/admin/releases/upload-url', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const reservation = await store.prepareUpload({
        filename: String(req.body?.filename || ''),
        sizeBytes: Number(req.body?.fileSizeBytes ?? req.body?.sizeBytes ?? 0),
        headerHex: String(req.body?.headerHex || ''),
        sha256: String(req.body?.sha256 || ''),
        version: String(req.body?.version || ''),
        title: String(req.body?.title || ''),
        minAndroidVersion: String(req.body?.minAndroidVersion || 'Android 8.0 (API 26)'),
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(reservation);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to prepare APK upload.',
      });
    }
  });

  // Step 2: Finalize signed upload metadata after direct private storage upload completes
  router.post('/admin/releases/complete', requireAdmin, async (req: Request, res: Response) => {
    try {
      const statusRaw = String(req.body?.status || 'draft');
      const status =
        statusRaw === 'published' || statusRaw === 'scheduled' ? statusRaw : 'draft';

      const store = resolveStore();
      const created = await store.completeSignedUpload(
        {
          releaseId: String(req.body?.releaseId || ''),
          storagePath: String(req.body?.storagePath || ''),
          version: String(req.body?.version || ''),
          title: String(req.body?.title || ''),
          minAndroidVersion: String(req.body?.minAndroidVersion || 'Android 8.0 (API 26)'),
          releaseNotes: String(req.body?.releaseNotes || ''),
          fileSizeBytes: Number(req.body?.fileSizeBytes ?? 0),
          sha256: String(req.body?.sha256 || ''),
          status,
          scheduledFor: req.body?.scheduledFor ? String(req.body.scheduledFor) : null,
        },
        req.adminSession!.email
      );
      res.status(201).json({ release: created });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to finalize APK release.',
      });
    }
  });

  // Step 1 (Replace): Reserve signed upload URL to replace existing release APK
  router.post('/admin/releases/:id/replace-url', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const reservation = await store.prepareReplaceUpload(String(req.params.id), {
        filename: String(req.body?.filename || ''),
        sizeBytes: Number(req.body?.fileSizeBytes ?? req.body?.sizeBytes ?? 0),
        headerHex: String(req.body?.headerHex || ''),
        sha256: String(req.body?.sha256 || ''),
        version: String(req.body?.version || ''),
        title: String(req.body?.title || ''),
        minAndroidVersion: String(req.body?.minAndroidVersion || 'Android 8.0 (API 26)'),
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(reservation);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to prepare replacement APK upload.',
      });
    }
  });

  // Step 2 (Replace): Verify replacement APK in private storage and update release record
  router.put('/admin/releases/:id/replace-complete', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const updated = await store.completeReplaceUpload(
        String(req.params.id),
        {
          storagePath: String(req.body?.storagePath || ''),
          version: req.body?.version !== undefined ? String(req.body.version) : undefined,
          title: req.body?.title !== undefined ? String(req.body.title) : undefined,
          minAndroidVersion:
            req.body?.minAndroidVersion !== undefined
              ? String(req.body.minAndroidVersion)
              : undefined,
          releaseNotes:
            req.body?.releaseNotes !== undefined ? String(req.body.releaseNotes) : undefined,
          fileSizeBytes: Number(req.body?.fileSizeBytes ?? 0),
          sha256: String(req.body?.sha256 || ''),
        },
        req.adminSession!.email
      );
      res.json({ release: updated });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to replace APK.',
      });
    }
  });

  // Multipart APK upload (used by Express local storage mode or direct Express server deployments)
  router.post(
    '/admin/releases',
    requireAdmin,
    upload.single('apk'),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Please attach an Android .apk file.' });
          return;
        }
        const statusRaw = String(req.body.status || 'draft');
        const status =
          statusRaw === 'published' || statusRaw === 'scheduled' ? statusRaw : 'draft';

        const store = resolveStore();
        const created = await store.createRelease(
          {
            version: String(req.body.version || ''),
            title: String(req.body.title || ''),
            minAndroidVersion: String(req.body.minAndroidVersion || 'Android 8.0 (API 26)'),
            releaseNotes: String(req.body.releaseNotes || ''),
            status,
            scheduledFor: req.body.scheduledFor ? String(req.body.scheduledFor) : null,
          },
          req.file.buffer,
          req.file.originalname,
          req.adminSession!.email
        );
        res.status(201).json({ release: created });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to upload APK release.',
        });
      }
    }
  );

  // Edit release metadata or replace APK binary (Express multipart)
  router.put(
    '/admin/releases/:id',
    requireAdmin,
    upload.single('apk'),
    async (req: Request, res: Response) => {
      try {
        const store = resolveStore();
        const updated = await store.updateRelease(
          String(req.params.id),
          {
            version: req.body.version !== undefined ? String(req.body.version) : undefined,
            title: req.body.title !== undefined ? String(req.body.title) : undefined,
            minAndroidVersion:
              req.body.minAndroidVersion !== undefined
                ? String(req.body.minAndroidVersion)
                : undefined,
            releaseNotes:
              req.body.releaseNotes !== undefined ? String(req.body.releaseNotes) : undefined,
          },
          req.adminSession!.email,
          req.file
            ? { buffer: req.file.buffer, originalFilename: req.file.originalname }
            : undefined
        );
        res.json({ release: updated });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to update release.',
        });
      }
    }
  );

  router.post('/admin/releases/:id/publish', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const release = await store.publishRelease(
        String(req.params.id),
        req.adminSession!.email
      );
      res.json({ release });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to publish release.',
      });
    }
  });

  router.post('/admin/releases/:id/unpublish', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const release = await store.unpublishRelease(
        String(req.params.id),
        req.adminSession!.email
      );
      res.json({ release });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to unpublish release.',
      });
    }
  });

  router.post('/admin/releases/:id/archive', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const release = await store.archiveRelease(
        String(req.params.id),
        req.adminSession!.email
      );
      res.json({ release });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to archive release.',
      });
    }
  });

  router.post('/admin/releases/:id/schedule', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const release = await store.scheduleRelease(
        String(req.params.id),
        String(req.body?.scheduledFor || ''),
        req.adminSession!.email
      );
      res.json({ release });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to schedule release.',
      });
    }
  });

  router.post('/admin/releases/:id/rollback', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const release = await store.rollbackToRelease(
        String(req.params.id),
        req.adminSession!.email
      );
      res.json({ release });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to roll back release.',
      });
    }
  });

  router.delete('/admin/releases/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      await store.deleteRelease(String(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to delete release.',
      });
    }
  });

  router.put('/admin/settings', requireAdmin, async (req: Request, res: Response) => {
    try {
      const store = resolveStore();
      const settings = await store.updateSettings(
        {
          launchTimestamp: req.body?.launchTimestamp,
          publishedReleaseId: req.body?.publishedReleaseId,
          downloadsEnabled: req.body?.downloadsEnabled,
          releaseAnnouncement: req.body?.releaseAnnouncement,
        },
        req.adminSession!.email
      );
      res.json({ settings });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update settings.',
      });
    }
  });

  // Handle multer file-size / upload errors cleanly
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'APK file exceeds the 150 MB upload limit.' });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unexpected server error.',
    });
  });

  return router;
}
