export const OFFICIAL_LAUNCH_ISO = '2026-12-15T12:00:00+01:00';
export const MAX_APK_SIZE_BYTES = 150 * 1024 * 1024; // 150 MB

export type ReleaseStatus = 'draft' | 'scheduled' | 'published' | 'archived';

export interface ApkReleaseRecord {
  id: string;
  version: string;
  title: string;
  storagePath: string;
  fileName: string;
  fileSizeBytes: number;
  sha256: string;
  minAndroidVersion: string;
  releaseNotes: string;
  status: ReleaseStatus;
  scheduledFor: string | null;
  publishedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicReleaseInfo {
  id: string;
  version: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  sha256: string;
  minAndroidVersion: string;
  releaseNotes: string;
  publishedAt: string | null;
}

export interface WebsiteSettings {
  launchTimestamp: string;
  publishedReleaseId: string | null;
  downloadsEnabled: boolean;
  releaseAnnouncement: string;
  updatedBy: string | null;
  updatedAt: string;
}

export type AvailabilityState = 'pre_launch' | 'preparing' | 'available' | 'paused';

export interface PublicReleaseStatusResponse {
  serverNowMs: number;
  launchTimestamp: string;
  countdownTargetMs: number;
  isLaunched: boolean;
  canDownload: boolean;
  state: AvailabilityState;
  buttonLabel: string;
  message: string;
  announcement: string;
  release: PublicReleaseInfo | null;
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalRemainingMs: number;
  isLaunched: boolean;
}

export function normalizeTimestampString(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return OFFICIAL_LAUNCH_ISO;
  // Convert Postgres-style "YYYY-MM-DD HH:MM:SS+00" into ISO-8601 "YYYY-MM-DDTHH:MM:SS+00:00"
  let normalized = trimmed.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2}(?:\.\d+)?)/, '$1T$2');
  normalized = normalized.replace(/([+-]\d{2})$/, '$1:00');
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) {
    return trimmed;
  }
  return new Date(parsed).toISOString();
}

export function parseLaunchTimestampMs(launchTimestamp: string): number {
  const normalized = normalizeTimestampString(launchTimestamp);
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) {
    return Date.parse(OFFICIAL_LAUNCH_ISO);
  }
  return parsed;
}

export function computeCountdownParts(targetMs: number, nowMs: number): CountdownParts {
  const diff = Math.max(0, targetMs - nowMs);
  if (diff <= 0) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalRemainingMs: 0,
      isLaunched: true,
    };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    days,
    hours,
    minutes,
    seconds,
    totalRemainingMs: diff,
    isLaunched: false,
  };
}

export function toPublicReleaseInfo(release: ApkReleaseRecord): PublicReleaseInfo {
  return {
    id: release.id,
    version: release.version,
    title: release.title,
    fileName: release.fileName,
    fileSizeBytes: release.fileSizeBytes,
    sha256: release.sha256,
    minAndroidVersion: release.minAndroidVersion,
    releaseNotes: release.releaseNotes,
    publishedAt: release.publishedAt,
  };
}

export function evaluatePublicReleaseAvailability(
  settings: WebsiteSettings,
  publishedRelease: ApkReleaseRecord | null,
  nowMs: number
): PublicReleaseStatusResponse {
  const targetMs = parseLaunchTimestampMs(settings.launchTimestamp);
  const isLaunched = nowMs >= targetMs;
  const announcement = (settings.releaseAnnouncement || '').trim();

  // Never expose an unpublished release on public endpoints
  const safePublished =
    publishedRelease && publishedRelease.status === 'published'
      ? toPublicReleaseInfo(publishedRelease)
      : null;

  if (!isLaunched) {
    return {
      serverNowMs: nowMs,
      launchTimestamp: settings.launchTimestamp,
      countdownTargetMs: targetMs,
      isLaunched: false,
      canDownload: false,
      state: 'pre_launch',
      buttonLabel: 'DOWNLOAD AVAILABLE AT LAUNCH',
      message:
        'Downloads unlock automatically at the official launch: 15 December 2026, 12:00 PM Nigerian time (WAT).',
      announcement,
      release: safePublished,
    };
  }

  if (!settings.downloadsEnabled) {
    return {
      serverNowMs: nowMs,
      launchTimestamp: settings.launchTimestamp,
      countdownTargetMs: targetMs,
      isLaunched: true,
      canDownload: false,
      state: 'paused',
      buttonLabel: 'DOWNLOADS TEMPORARILY PAUSED',
      message: 'APK downloads are temporarily paused by the ByteBowl team. Please check back shortly.',
      announcement,
      release: safePublished,
    };
  }

  if (!safePublished) {
    return {
      serverNowMs: nowMs,
      launchTimestamp: settings.launchTimestamp,
      countdownTargetMs: targetMs,
      isLaunched: true,
      canDownload: false,
      state: 'preparing',
      buttonLabel: 'PREPARING RELEASE',
      message: 'Download preparation in progress. Please check back shortly.',
      announcement,
      release: null,
    };
  }

  return {
    serverNowMs: nowMs,
    launchTimestamp: settings.launchTimestamp,
    countdownTargetMs: targetMs,
    isLaunched: true,
    canDownload: true,
    state: 'available',
    buttonLabel: 'DOWNLOAD BYTEBOWL APK',
    message: `ByteBowl v${safePublished.version} is officially available for Android.`,
    announcement,
    release: safePublished,
  };
}

export interface ApkValidationInput {
  filename: string;
  sizeBytes: number;
  headerBytes: Uint8Array;
  version: string;
  title: string;
  minAndroidVersion: string;
}

export interface ApkValidationResult {
  valid: boolean;
  error?: string;
}

export function validateApkUpload(input: ApkValidationInput): ApkValidationResult {
  const filename = (input.filename || '').trim().toLowerCase();
  if (!filename.endsWith('.apk')) {
    return { valid: false, error: 'Only Android .apk files are accepted.' };
  }

  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { valid: false, error: 'The uploaded APK file is empty.' };
  }

  if (input.sizeBytes > MAX_APK_SIZE_BYTES) {
    return {
      valid: false,
      error: `APK file exceeds the maximum allowed size of ${formatBytes(MAX_APK_SIZE_BYTES)}.`,
    };
  }

  if (
    !input.headerBytes ||
    input.headerBytes.length < 4 ||
    input.headerBytes[0] !== 0x50 ||
    input.headerBytes[1] !== 0x4b ||
    input.headerBytes[2] !== 0x03 ||
    input.headerBytes[3] !== 0x04
  ) {
    return {
      valid: false,
      error: 'Invalid APK archive signature. Upload a valid signed Android .apk package.',
    };
  }

  const version = (input.version || '').trim();
  if (!/^\d+\.\d+\.\d+([\-+][A-Za-z0-9.\-]+)?$/.test(version)) {
    return {
      valid: false,
      error: 'Version must follow semantic versioning (for example, 1.0.0 or 1.2.0-beta1).',
    };
  }

  const title = (input.title || '').trim();
  if (!title || title.length > 120) {
    return {
      valid: false,
      error: 'Release title is required and must be 120 characters or fewer.',
    };
  }

  const minAndroid = (input.minAndroidVersion || '').trim();
  if (!minAndroid || minAndroid.length > 60) {
    return {
      valid: false,
      error: 'Minimum Android version is required.',
    };
  }

  return { valid: true };
}

export function sanitizeApkFileName(version: string): string {
  const safeVersion = version.replace(/[^A-Za-z0-9._-]/g, '-');
  return `bytebowl-v${safeVersion}.apk`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatWatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date) + ' WAT';
}
