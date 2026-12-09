import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICIAL_LAUNCH_ISO,
  computeCountdownParts,
  evaluatePublicReleaseAvailability,
  validateApkUpload,
  formatBytes,
  type ApkReleaseRecord,
  type WebsiteSettings,
} from './launch';

const baseSettings: WebsiteSettings = {
  launchTimestamp: OFFICIAL_LAUNCH_ISO,
  publishedReleaseId: 'rel-1',
  downloadsEnabled: true,
  releaseAnnouncement: '',
  updatedBy: 'admin@bytebowl.app',
  updatedAt: '2026-12-08T10:00:00.000Z',
};

const publishedRelease: ApkReleaseRecord = {
  id: 'rel-1',
  version: '1.0.0',
  title: 'ByteBowl Launch Release',
  storagePath: 'releases/rel-1.apk',
  fileName: 'bytebowl-v1.0.0.apk',
  fileSizeBytes: 24 * 1024 * 1024,
  sha256: 'abc123',
  minAndroidVersion: 'Android 8.0 (API 26)',
  releaseNotes: 'Initial Nigerian recipe discovery and pantry matching release.',
  status: 'published',
  scheduledFor: null,
  publishedAt: '2026-12-08T12:00:00.000Z',
  createdBy: 'admin@bytebowl.app',
  createdAt: '2026-12-08T10:00:00.000Z',
  updatedAt: '2026-12-08T12:00:00.000Z',
};

test('computeCountdownParts calculates exact days, hours, minutes, seconds before launch', () => {
  const targetMs = Date.parse(OFFICIAL_LAUNCH_ISO); // 2026-12-15T11:00:00.000Z
  const nowMs = targetMs - (2 * 86400 + 3 * 3600 + 15 * 60 + 42) * 1000;
  const parts = computeCountdownParts(targetMs, nowMs);

  assert.equal(parts.isLaunched, false);
  assert.equal(parts.days, 2);
  assert.equal(parts.hours, 3);
  assert.equal(parts.minutes, 15);
  assert.equal(parts.seconds, 42);
});

test('computeCountdownParts zeroes out cleanly at or after launch', () => {
  const targetMs = Date.parse(OFFICIAL_LAUNCH_ISO);
  const atLaunch = computeCountdownParts(targetMs, targetMs);
  assert.equal(atLaunch.isLaunched, true);
  assert.equal(atLaunch.days, 0);
  assert.equal(atLaunch.seconds, 0);

  const afterLaunch = computeCountdownParts(targetMs, targetMs + 60000);
  assert.equal(afterLaunch.isLaunched, true);
  assert.equal(afterLaunch.totalRemainingMs, 0);
});

test('evaluatePublicReleaseAvailability blocks downloads before official launch even when release is published', () => {
  const targetMs = Date.parse(OFFICIAL_LAUNCH_ISO);
  const result = evaluatePublicReleaseAvailability(baseSettings, publishedRelease, targetMs - 1000);

  assert.equal(result.isLaunched, false);
  assert.equal(result.canDownload, false);
  assert.equal(result.state, 'pre_launch');
  assert.equal(result.buttonLabel, 'DOWNLOAD AVAILABLE AT LAUNCH');
});

test('evaluatePublicReleaseAvailability unlocks download at exact launch timestamp when published APK exists', () => {
  const targetMs = Date.parse(OFFICIAL_LAUNCH_ISO);
  const result = evaluatePublicReleaseAvailability(baseSettings, publishedRelease, targetMs);

  assert.equal(result.isLaunched, true);
  assert.equal(result.canDownload, true);
  assert.equal(result.state, 'available');
  assert.equal(result.buttonLabel, 'DOWNLOAD BYTEBOWL APK');
  assert.equal(result.release?.version, '1.0.0');
  assert.equal('storagePath' in (result.release ?? {}), false);
});

test('evaluatePublicReleaseAvailability shows preparation message if launched without a published APK', () => {
  const targetMs = Date.parse(OFFICIAL_LAUNCH_ISO);
  const draftRelease: ApkReleaseRecord = { ...publishedRelease, status: 'draft' };

  const withDraft = evaluatePublicReleaseAvailability(baseSettings, draftRelease, targetMs + 5000);
  assert.equal(withDraft.isLaunched, true);
  assert.equal(withDraft.canDownload, false);
  assert.equal(withDraft.state, 'preparing');
  assert.equal(withDraft.message, 'Download preparation in progress. Please check back shortly.');
  assert.equal(withDraft.release, null);
});

test('validateApkUpload enforces .apk extension, ZIP magic bytes, size limit, and semver', () => {
  const validHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  const badHeader = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);

  assert.equal(
    validateApkUpload({
      filename: 'bytebowl-release.apk',
      sizeBytes: 12_000_000,
      headerBytes: validHeader,
      version: '1.0.0',
      title: 'Launch Build',
      minAndroidVersion: 'Android 8.0',
    }).valid,
    true
  );

  assert.equal(
    validateApkUpload({
      filename: 'notes.txt',
      sizeBytes: 1024,
      headerBytes: validHeader,
      version: '1.0.0',
      title: 'Launch Build',
      minAndroidVersion: 'Android 8.0',
    }).valid,
    false
  );

  assert.equal(
    validateApkUpload({
      filename: 'fake.apk',
      sizeBytes: 1024,
      headerBytes: badHeader,
      version: '1.0.0',
      title: 'Launch Build',
      minAndroidVersion: 'Android 8.0',
    }).valid,
    false
  );

  assert.equal(formatBytes(25 * 1024 * 1024), '25 MB');
});
