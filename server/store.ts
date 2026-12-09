import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  OFFICIAL_LAUNCH_ISO,
  type ApkReleaseRecord,
  type ReleaseStatus,
  type WebsiteSettings,
  normalizeTimestampString,
  sanitizeApkFileName,
  validateApkUpload,
} from '../src/shared/launch';
import { getSupabaseAdminClient, isSupabaseConfigured, isValidUuid } from './auth';

export interface CreateReleaseInput {
  version: string;
  title: string;
  minAndroidVersion: string;
  releaseNotes: string;
  status: 'draft' | 'scheduled' | 'published';
  scheduledFor?: string | null;
}

export interface UpdateReleaseInput {
  version?: string;
  title?: string;
  minAndroidVersion?: string;
  releaseNotes?: string;
}

export interface UpdateSettingsInput {
  launchTimestamp?: string;
  publishedReleaseId?: string | null;
  downloadsEnabled?: boolean;
  releaseAnnouncement?: string;
}

export interface DownloadPayload {
  kind: 'signed_url' | 'local_file';
  url?: string;
  filePath?: string;
  fileName: string;
  fileSizeBytes: number;
}

export interface PrepareSignedUploadInput {
  filename: string;
  sizeBytes: number;
  headerHex: string;
  sha256: string;
  version: string;
  title: string;
  minAndroidVersion: string;
}

export interface SignedUploadReservation {
  uploadMode: 'supabase_signed' | 'local_multipart';
  releaseId: string;
  storagePath: string;
  signedUrl?: string;
  token?: string;
  uploadUrl?: string;
}

export interface CompleteSignedUploadInput {
  releaseId: string;
  storagePath: string;
  version: string;
  title: string;
  minAndroidVersion: string;
  releaseNotes: string;
  fileSizeBytes: number;
  sha256: string;
  status: 'draft' | 'scheduled' | 'published';
  scheduledFor?: string | null;
}

export interface CompleteReplaceUploadInput {
  storagePath: string;
  version?: string;
  title?: string;
  minAndroidVersion?: string;
  releaseNotes?: string;
  fileSizeBytes: number;
  sha256: string;
}

export interface ReleaseStore {
  mode: 'supabase' | 'preview';
  getPublicState(): Promise<{
    settings: WebsiteSettings;
    publishedRelease: ApkReleaseRecord | null;
  }>;
  getAdminDashboard(): Promise<{
    mode: 'supabase' | 'preview';
    settings: WebsiteSettings;
    releases: ApkReleaseRecord[];
  }>;
  prepareUpload(input: PrepareSignedUploadInput): Promise<SignedUploadReservation>;
  completeSignedUpload(
    input: CompleteSignedUploadInput,
    actorEmail: string
  ): Promise<ApkReleaseRecord>;
  prepareReplaceUpload(
    id: string,
    input: PrepareSignedUploadInput
  ): Promise<SignedUploadReservation>;
  completeReplaceUpload(
    id: string,
    input: CompleteReplaceUploadInput,
    actorEmail: string
  ): Promise<ApkReleaseRecord>;
  createRelease(
    input: CreateReleaseInput,
    fileBuffer: Buffer,
    originalFilename: string,
    actorEmail: string
  ): Promise<ApkReleaseRecord>;
  updateRelease(
    id: string,
    input: UpdateReleaseInput,
    actorEmail: string,
    replacementFile?: { buffer: Buffer; originalFilename: string }
  ): Promise<ApkReleaseRecord>;
  publishRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord>;
  unpublishRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord>;
  archiveRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord>;
  scheduleRelease(id: string, scheduledFor: string, actorEmail: string): Promise<ApkReleaseRecord>;
  rollbackToRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord>;
  deleteRelease(id: string): Promise<void>;
  updateSettings(input: UpdateSettingsInput, actorEmail: string): Promise<WebsiteSettings>;
  getDownloadForPublishedRelease(release: ApkReleaseRecord): Promise<DownloadPayload>;
}

function parseHexHeader(hex: string): Uint8Array {
  const clean = (hex || '').trim().replace(/[^0-9a-fA-F]/g, '');
  const bytes = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function validateSignedUploadMetadata(input: PrepareSignedUploadInput): void {
  const validation = validateApkUpload({
    filename: input.filename,
    sizeBytes: Number(input.sizeBytes),
    headerBytes: parseHexHeader(input.headerHex),
    version: input.version,
    title: input.title,
    minAndroidVersion: input.minAndroidVersion,
  });
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid APK metadata.');
  }
  if (!/^[0-9a-f]{64}$/i.test((input.sha256 || '').trim())) {
    throw new Error('A valid SHA-256 checksum is required for APK uploads.');
  }
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const APK_STORAGE_DIR = path.join(DATA_DIR, 'apk-storage');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const SUPABASE_BUCKET = 'apk-releases';

interface LocalStoreData {
  settings: WebsiteSettings;
  releases: ApkReleaseRecord[];
}

function defaultLocalStoreData(): LocalStoreData {
  const now = new Date().toISOString();
  return {
    settings: {
      launchTimestamp: OFFICIAL_LAUNCH_ISO,
      publishedReleaseId: null,
      downloadsEnabled: true,
      releaseAnnouncement: '',
      updatedBy: null,
      updatedAt: now,
    },
    releases: [],
  };
}

class LocalReleaseStore implements ReleaseStore {
  public readonly mode = 'preview' as const;

  private ensureDirs(): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(APK_STORAGE_DIR, { recursive: true });
  }

  private readData(): LocalStoreData {
    this.ensureDirs();
    if (!fs.existsSync(STORE_FILE)) {
      const initial = defaultLocalStoreData();
      this.writeData(initial);
      return initial;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
      return {
        settings: parsed.settings ?? defaultLocalStoreData().settings,
        releases: Array.isArray(parsed.releases) ? parsed.releases : [],
      };
    } catch {
      return defaultLocalStoreData();
    }
  }

  private writeData(data: LocalStoreData): void {
    this.ensureDirs();
    fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2));
  }

  private resolveSafeApkPath(storagePath: string): string {
    const resolved = path.resolve(APK_STORAGE_DIR, storagePath);
    if (!resolved.startsWith(APK_STORAGE_DIR + path.sep)) {
      throw new Error('Invalid APK storage path.');
    }
    return resolved;
  }

  private promoteDueScheduledReleases(data: LocalStoreData): boolean {
    const nowMs = Date.now();
    const due = data.releases
      .filter((r) => r.status === 'scheduled' && r.scheduledFor && Date.parse(r.scheduledFor) <= nowMs)
      .sort((a, b) => Date.parse(b.scheduledFor!) - Date.parse(a.scheduledFor!));

    if (due.length === 0) return false;

    const target = due[0];
    const nowIso = new Date(nowMs).toISOString();
    for (const rel of data.releases) {
      if (rel.id === target.id) {
        rel.status = 'published';
        rel.publishedAt = nowIso;
        rel.updatedAt = nowIso;
      } else if (rel.status === 'published') {
        rel.status = 'archived';
        rel.updatedAt = nowIso;
      }
    }
    data.settings.publishedReleaseId = target.id;
    data.settings.updatedAt = nowIso;
    return true;
  }

  async getPublicState() {
    const data = this.readData();
    if (this.promoteDueScheduledReleases(data)) {
      this.writeData(data);
    }

    let published: ApkReleaseRecord | null = null;
    if (data.settings.publishedReleaseId) {
      published =
        data.releases.find(
          (r) => r.id === data.settings.publishedReleaseId && r.status === 'published'
        ) ?? null;
    }
    if (!published) {
      published = data.releases.find((r) => r.status === 'published') ?? null;
    }

    return {
      settings: data.settings,
      publishedRelease: published,
    };
  }

  async getAdminDashboard() {
    const data = this.readData();
    if (this.promoteDueScheduledReleases(data)) {
      this.writeData(data);
    }
    const sorted = [...data.releases].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
    return {
      mode: this.mode,
      settings: data.settings,
      releases: sorted,
    };
  }

  async prepareUpload(input: PrepareSignedUploadInput): Promise<SignedUploadReservation> {
    validateSignedUploadMetadata(input);
    const releaseId = crypto.randomUUID();
    return {
      uploadMode: 'local_multipart',
      releaseId,
      storagePath: `${releaseId}.apk`,
      uploadUrl: '/api/admin/releases',
    };
  }

  async completeSignedUpload(): Promise<ApkReleaseRecord> {
    throw new Error('Signed storage completion is only active when Supabase Storage is configured.');
  }

  async prepareReplaceUpload(id: string, input: PrepareSignedUploadInput): Promise<SignedUploadReservation> {
    validateSignedUploadMetadata(input);
    const data = this.readData();
    const target = data.releases.find((r) => r.id === id);
    if (!target) {
      throw new Error('Release not found.');
    }
    return {
      uploadMode: 'local_multipart',
      releaseId: id,
      storagePath: target.storagePath,
      uploadUrl: `/api/admin/releases/${id}`,
    };
  }

  async completeReplaceUpload(): Promise<ApkReleaseRecord> {
    throw new Error('Signed storage replacement is only active when Supabase Storage is configured.');
  }

  async createRelease(
    input: CreateReleaseInput,
    fileBuffer: Buffer,
    originalFilename: string,
    actorEmail: string
  ): Promise<ApkReleaseRecord> {
    const validation = validateApkUpload({
      filename: originalFilename,
      sizeBytes: fileBuffer.length,
      headerBytes: fileBuffer.subarray(0, 8),
      version: input.version,
      title: input.title,
      minAndroidVersion: input.minAndroidVersion,
    });
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid APK upload.');
    }

    if (input.status === 'scheduled') {
      if (!input.scheduledFor || Number.isNaN(Date.parse(input.scheduledFor))) {
        throw new Error('Provide a valid scheduled publication timestamp.');
      }
    }

    const data = this.readData();
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const fileName = sanitizeApkFileName(input.version.trim());
    const storagePath = `${id}.apk`;
    const diskPath = this.resolveSafeApkPath(storagePath);
    fs.writeFileSync(diskPath, fileBuffer);

    const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

    if (input.status === 'published') {
      for (const existing of data.releases) {
        if (existing.status === 'published') {
          existing.status = 'archived';
          existing.updatedAt = nowIso;
        }
      }
    }

    const record: ApkReleaseRecord = {
      id,
      version: input.version.trim(),
      title: input.title.trim(),
      storagePath,
      fileName,
      fileSizeBytes: fileBuffer.length,
      sha256,
      minAndroidVersion: input.minAndroidVersion.trim(),
      releaseNotes: (input.releaseNotes || '').trim(),
      status: input.status,
      scheduledFor: input.status === 'scheduled' ? new Date(input.scheduledFor!).toISOString() : null,
      publishedAt: input.status === 'published' ? nowIso : null,
      createdBy: actorEmail,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    data.releases.unshift(record);
    if (input.status === 'published') {
      data.settings.publishedReleaseId = record.id;
      data.settings.updatedBy = actorEmail;
      data.settings.updatedAt = nowIso;
    }

    this.writeData(data);
    return record;
  }

  async updateRelease(
    id: string,
    input: UpdateReleaseInput,
    actorEmail: string,
    replacementFile?: { buffer: Buffer; originalFilename: string }
  ): Promise<ApkReleaseRecord> {
    const data = this.readData();
    const target = data.releases.find((r) => r.id === id);
    if (!target) {
      throw new Error('Release not found.');
    }

    const nextVersion = input.version !== undefined ? input.version.trim() : target.version;
    const nextTitle = input.title !== undefined ? input.title.trim() : target.title;
    const nextMinAndroid =
      input.minAndroidVersion !== undefined
        ? input.minAndroidVersion.trim()
        : target.minAndroidVersion;

    if (!/^\d+\.\d+\.\d+([\-+][A-Za-z0-9.\-]+)?$/.test(nextVersion)) {
      throw new Error('Version must follow semantic versioning (for example, 1.0.0).');
    }
    if (!nextTitle || nextTitle.length > 120) {
      throw new Error('Release title is required (max 120 characters).');
    }
    if (!nextMinAndroid || nextMinAndroid.length > 60) {
      throw new Error('Minimum Android version is required.');
    }

    if (replacementFile) {
      const validation = validateApkUpload({
        filename: replacementFile.originalFilename,
        sizeBytes: replacementFile.buffer.length,
        headerBytes: replacementFile.buffer.subarray(0, 8),
        version: nextVersion,
        title: nextTitle,
        minAndroidVersion: nextMinAndroid,
      });
      if (!validation.valid) {
        throw new Error(validation.error || 'Invalid replacement APK.');
      }
      const diskPath = this.resolveSafeApkPath(target.storagePath);
      fs.writeFileSync(diskPath, replacementFile.buffer);
      target.fileSizeBytes = replacementFile.buffer.length;
      target.sha256 = crypto.createHash('sha256').update(replacementFile.buffer).digest('hex');
    }

    target.version = nextVersion;
    target.title = nextTitle;
    target.fileName = sanitizeApkFileName(nextVersion);
    target.minAndroidVersion = nextMinAndroid;
    if (input.releaseNotes !== undefined) {
      target.releaseNotes = input.releaseNotes.trim();
    }
    target.updatedAt = new Date().toISOString();
    data.settings.updatedBy = actorEmail;

    this.writeData(data);
    return target;
  }

  async publishRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord> {
    const data = this.readData();
    const target = data.releases.find((r) => r.id === id);
    if (!target) {
      throw new Error('Release not found.');
    }
    const nowIso = new Date().toISOString();
    for (const rel of data.releases) {
      if (rel.id === id) {
        rel.status = 'published';
        rel.scheduledFor = null;
        rel.publishedAt = nowIso;
        rel.updatedAt = nowIso;
      } else if (rel.status === 'published') {
        rel.status = 'archived';
        rel.updatedAt = nowIso;
      }
    }
    data.settings.publishedReleaseId = target.id;
    data.settings.updatedBy = actorEmail;
    data.settings.updatedAt = nowIso;
    this.writeData(data);
    return target;
  }

  async unpublishRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord> {
    const data = this.readData();
    const target = data.releases.find((r) => r.id === id);
    if (!target) {
      throw new Error('Release not found.');
    }
    const nowIso = new Date().toISOString();
    target.status = 'draft';
    target.scheduledFor = null;
    target.updatedAt = nowIso;
    if (data.settings.publishedReleaseId === target.id) {
      data.settings.publishedReleaseId = null;
    }
    data.settings.updatedBy = actorEmail;
    data.settings.updatedAt = nowIso;
    this.writeData(data);
    return target;
  }

  async scheduleRelease(
    id: string,
    scheduledFor: string,
    actorEmail: string
  ): Promise<ApkReleaseRecord> {
    const parsed = Date.parse(scheduledFor);
    if (Number.isNaN(parsed)) {
      throw new Error('Invalid scheduled timestamp.');
    }
    const data = this.readData();
    const target = data.releases.find((r) => r.id === id);
    if (!target) {
      throw new Error('Release not found.');
    }
    const nowIso = new Date().toISOString();
    if (target.status === 'published' && data.settings.publishedReleaseId === target.id) {
      data.settings.publishedReleaseId = null;
    }
    target.status = 'scheduled';
    target.scheduledFor = new Date(parsed).toISOString();
    target.updatedAt = nowIso;
    data.settings.updatedBy = actorEmail;
    data.settings.updatedAt = nowIso;
    this.writeData(data);
    return target;
  }

  async archiveRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord> {
    const data = this.readData();
    const target = data.releases.find((r) => r.id === id);
    if (!target) {
      throw new Error('Release not found.');
    }
    const nowIso = new Date().toISOString();
    target.status = 'archived';
    target.scheduledFor = null;
    target.updatedAt = nowIso;
    if (data.settings.publishedReleaseId === target.id) {
      data.settings.publishedReleaseId = null;
    }
    data.settings.updatedBy = actorEmail;
    data.settings.updatedAt = nowIso;
    this.writeData(data);
    return target;
  }

  async rollbackToRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord> {
    return this.publishRelease(id, actorEmail);
  }

  async deleteRelease(id: string): Promise<void> {
    const data = this.readData();
    const target = data.releases.find((r) => r.id === id);
    if (!target) {
      throw new Error('Release not found.');
    }
    if (target.status === 'published') {
      throw new Error('Unpublish the active release before deleting it.');
    }
    const diskPath = this.resolveSafeApkPath(target.storagePath);
    if (fs.existsSync(diskPath)) {
      fs.unlinkSync(diskPath);
    }
    data.releases = data.releases.filter((r) => r.id !== id);
    if (data.settings.publishedReleaseId === id) {
      data.settings.publishedReleaseId = null;
    }
    this.writeData(data);
  }

  async updateSettings(input: UpdateSettingsInput, actorEmail: string): Promise<WebsiteSettings> {
    const data = this.readData();
    const nowIso = new Date().toISOString();

    if (input.launchTimestamp !== undefined) {
      const parsed = Date.parse(input.launchTimestamp);
      if (Number.isNaN(parsed)) {
        throw new Error('Invalid launch timestamp.');
      }
      data.settings.launchTimestamp = input.launchTimestamp;
    }

    if (input.downloadsEnabled !== undefined) {
      data.settings.downloadsEnabled = Boolean(input.downloadsEnabled);
    }

    if (input.releaseAnnouncement !== undefined) {
      data.settings.releaseAnnouncement = String(input.releaseAnnouncement).trim().slice(0, 400);
    }

    if (input.publishedReleaseId !== undefined) {
      if (input.publishedReleaseId === null || input.publishedReleaseId === '') {
        for (const rel of data.releases) {
          if (rel.status === 'published') {
            rel.status = 'archived';
            rel.updatedAt = nowIso;
          }
        }
        data.settings.publishedReleaseId = null;
      } else {
        const chosen = data.releases.find((r) => r.id === input.publishedReleaseId);
        if (!chosen) {
          throw new Error('Selected release was not found.');
        }
        for (const rel of data.releases) {
          if (rel.id === chosen.id) {
            rel.status = 'published';
            rel.publishedAt = rel.publishedAt || nowIso;
            rel.updatedAt = nowIso;
          } else if (rel.status === 'published') {
            rel.status = 'archived';
            rel.updatedAt = nowIso;
          }
        }
        data.settings.publishedReleaseId = chosen.id;
      }
    }

    data.settings.updatedBy = actorEmail;
    data.settings.updatedAt = nowIso;
    this.writeData(data);
    return data.settings;
  }

  async getDownloadForPublishedRelease(release: ApkReleaseRecord): Promise<DownloadPayload> {
    const filePath = this.resolveSafeApkPath(release.storagePath);
    if (!fs.existsSync(filePath)) {
      throw new Error('APK package binary could not be located on storage.');
    }
    return {
      kind: 'local_file',
      filePath,
      fileName: release.fileName,
      fileSizeBytes: release.fileSizeBytes,
    };
  }
}

interface SupabaseReleaseRow {
  id: string;
  version: string;
  title: string;
  storage_path: string;
  file_size_bytes: number;
  sha256: string;
  min_android_version: string;
  release_notes: string;
  status: ReleaseStatus;
  scheduled_for: string | null;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface SupabaseSettingsRow {
  id: number;
  launch_timestamp: string;
  published_release_id: string | null;
  downloads_enabled: boolean;
  release_announcement: string;
  updated_by: string | null;
  updated_at: string;
}

function mapSupabaseRelease(row: SupabaseReleaseRow): ApkReleaseRecord {
  return {
    id: row.id,
    version: row.version,
    title: row.title,
    storagePath: row.storage_path,
    fileName: sanitizeApkFileName(row.version),
    fileSizeBytes: Number(row.file_size_bytes),
    sha256: row.sha256,
    minAndroidVersion: row.min_android_version,
    releaseNotes: row.release_notes || '',
    status: row.status,
    scheduledFor: row.scheduled_for,
    publishedAt: row.published_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSupabaseSettings(row: SupabaseSettingsRow): WebsiteSettings {
  return {
    launchTimestamp: normalizeTimestampString(row.launch_timestamp),
    publishedReleaseId: row.published_release_id,
    downloadsEnabled: row.downloads_enabled,
    releaseAnnouncement: row.release_announcement || '',
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

export class SupabaseReleaseStore implements ReleaseStore {
  public readonly mode = 'supabase' as const;

  constructor(private readonly clientOverride?: SupabaseClient) {}

  private client(): SupabaseClient {
    const client = this.clientOverride ?? getSupabaseAdminClient();
    if (!client) {
      throw new Error('Supabase configuration is missing.');
    }
    return client;
  }

  private async ensureSettingsRow(): Promise<WebsiteSettings> {
    const sb = this.client();
    const { data, error } = await sb
      .from('website_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error) throw new Error(`Supabase settings read failed: ${error.message}`);
    if (data) return mapSupabaseSettings(data as SupabaseSettingsRow);

    const { data: inserted, error: insertErr } = await sb
      .from('website_settings')
      .insert({
        id: 1,
        launch_timestamp: OFFICIAL_LAUNCH_ISO,
        downloads_enabled: true,
        release_announcement: '',
      })
      .select('*')
      .single();

    if (insertErr || !inserted) {
      throw new Error(`Supabase settings bootstrap failed: ${insertErr?.message}`);
    }
    return mapSupabaseSettings(inserted as SupabaseSettingsRow);
  }

  private async promoteDueScheduled(): Promise<void> {
    const sb = this.client();
    const nowIso = new Date().toISOString();
    const { data: dueRows } = await sb
      .from('apk_releases')
      .select('*')
      .eq('status', 'scheduled')
      .lte('scheduled_for', nowIso)
      .order('scheduled_for', { ascending: false })
      .limit(1);

    if (!dueRows || dueRows.length === 0) return;
    const due = dueRows[0] as SupabaseReleaseRow;
    await this.publishRelease(due.id, due.created_by || 'scheduler');
  }

  async getPublicState() {
    await this.promoteDueScheduled();
    const sb = this.client();
    const settings = await this.ensureSettingsRow();

    let published: ApkReleaseRecord | null = null;
    if (settings.publishedReleaseId) {
      const { data } = await sb
        .from('apk_releases')
        .select('*')
        .eq('id', settings.publishedReleaseId)
        .eq('status', 'published')
        .maybeSingle();
      if (data) published = mapSupabaseRelease(data as SupabaseReleaseRow);
    }

    if (!published) {
      const { data } = await sb
        .from('apk_releases')
        .select('*')
        .eq('status', 'published')
        .order('published_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data) published = mapSupabaseRelease(data as SupabaseReleaseRow);
    }

    return { settings, publishedRelease: published };
  }

  async getAdminDashboard() {
    await this.promoteDueScheduled();
    const sb = this.client();
    const settings = await this.ensureSettingsRow();
    const { data, error } = await sb
      .from('apk_releases')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new Error(`Supabase releases read failed: ${error.message}`);
    return {
      mode: this.mode,
      settings,
      releases: (data || []).map((r) => mapSupabaseRelease(r as SupabaseReleaseRow)),
    };
  }

  private async verifyStorageObjectExists(storagePath: string): Promise<void> {
    const sb = this.client();
    const cleanPath = storagePath.replace(/^\/+/, '');
    const lastSlash = cleanPath.lastIndexOf('/');
    const folder = lastSlash >= 0 ? cleanPath.slice(0, lastSlash) : '';
    const fileName = lastSlash >= 0 ? cleanPath.slice(lastSlash + 1) : cleanPath;

    const { data, error } = await sb.storage
      .from(SUPABASE_BUCKET)
      .list(folder, { limit: 100, search: fileName });

    if (error) {
      throw new Error(`Unable to verify APK upload in private storage: ${error.message}`);
    }
    const found = Array.isArray(data) && data.some((item) => item.name === fileName);
    if (!found) {
      throw new Error(
        'APK file was not found in private Supabase Storage. Upload the file before saving release metadata.'
      );
    }
  }

  async prepareUpload(input: PrepareSignedUploadInput): Promise<SignedUploadReservation> {
    validateSignedUploadMetadata(input);
    const sb = this.client();
    const releaseId = crypto.randomUUID();
    const storagePath = `releases/${releaseId}/${sanitizeApkFileName(input.version.trim())}`;

    const { data, error } = await sb.storage
      .from(SUPABASE_BUCKET)
      .createSignedUploadUrl(storagePath);

    if (error || !data?.signedUrl) {
      throw new Error(
        `Failed to generate signed APK upload URL: ${error?.message || 'Unknown error'}`
      );
    }

    return {
      uploadMode: 'supabase_signed',
      releaseId,
      storagePath: data.path || storagePath,
      signedUrl: data.signedUrl,
      token: data.token,
    };
  }

  async completeSignedUpload(
    input: CompleteSignedUploadInput,
    actorEmail: string
  ): Promise<ApkReleaseRecord> {
    if (!input.releaseId || !/^[0-9a-f-]{16,64}$/i.test(input.releaseId)) {
      throw new Error('Invalid release identifier.');
    }
    const expectedPrefix = `releases/${input.releaseId}/`;
    if (
      !input.storagePath ||
      !input.storagePath.startsWith(expectedPrefix) ||
      input.storagePath.includes('..') ||
      !input.storagePath.toLowerCase().endsWith('.apk')
    ) {
      throw new Error('Invalid APK storage path.');
    }
    if (!/^\d+\.\d+\.\d+([\-+][A-Za-z0-9.\-]+)?$/.test((input.version || '').trim())) {
      throw new Error('Version must follow semantic versioning.');
    }
    if (!Number.isFinite(input.fileSizeBytes) || input.fileSizeBytes <= 0) {
      throw new Error('Valid APK file size is required.');
    }
    if (!/^[0-9a-f]{64}$/i.test((input.sha256 || '').trim())) {
      throw new Error('Valid SHA-256 checksum is required.');
    }
    if (
      input.status === 'scheduled' &&
      (!input.scheduledFor || Number.isNaN(Date.parse(normalizeTimestampString(input.scheduledFor))))
    ) {
      throw new Error('Provide a valid scheduled publication timestamp.');
    }

    await this.verifyStorageObjectExists(input.storagePath);

    const sb = this.client();
    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('apk_releases')
      .insert({
        id: input.releaseId,
        version: input.version.trim(),
        title: input.title.trim(),
        storage_path: input.storagePath,
        file_size_bytes: Math.round(input.fileSizeBytes),
        sha256: input.sha256.trim().toLowerCase(),
        min_android_version: input.minAndroidVersion.trim(),
        release_notes: (input.releaseNotes || '').trim(),
        status: input.status,
        scheduled_for:
          input.status === 'scheduled'
            ? new Date(normalizeTimestampString(input.scheduledFor!)).toISOString()
            : null,
        published_at: input.status === 'published' ? nowIso : null,
        created_by: actorEmail,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select('*')
      .single();

    if (error || !data) {
      await sb.storage.from(SUPABASE_BUCKET).remove([input.storagePath]);
      throw new Error(`Failed to save release metadata: ${error?.message}`);
    }

    if (input.status === 'published') {
      const { error: archiveErr } = await sb
        .from('apk_releases')
        .update({ status: 'archived', updated_at: nowIso })
        .eq('status', 'published')
        .neq('id', input.releaseId);

      if (archiveErr) {
        throw new Error(`Failed to archive previous published releases: ${archiveErr.message}`);
      }

      await this.ensureSettingsRow();
      const { error: settingsErr } = await sb
        .from('website_settings')
        .update({ published_release_id: input.releaseId, updated_by: actorEmail, updated_at: nowIso })
        .eq('id', 1);

      if (settingsErr) {
        throw new Error(`Failed to update website settings: ${settingsErr.message}`);
      }
    }

    return mapSupabaseRelease(data as SupabaseReleaseRow);
  }

  async prepareReplaceUpload(
    id: string,
    input: PrepareSignedUploadInput
  ): Promise<SignedUploadReservation> {
    if (!isValidUuid(id)) throw new Error('Invalid release identifier.');
    validateSignedUploadMetadata(input);
    const sb = this.client();
    const { data: existingRow, error: fetchErr } = await sb
      .from('apk_releases')
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existingRow) throw new Error('Release not found.');

    const storagePath = `releases/${id}/${Date.now()}-${sanitizeApkFileName(input.version.trim())}`;
    const { data, error } = await sb.storage
      .from(SUPABASE_BUCKET)
      .createSignedUploadUrl(storagePath);

    if (error || !data?.signedUrl) {
      throw new Error(
        `Failed to generate signed replacement URL: ${error?.message || 'Unknown error'}`
      );
    }

    return {
      uploadMode: 'supabase_signed',
      releaseId: id,
      storagePath: data.path || storagePath,
      signedUrl: data.signedUrl,
      token: data.token,
    };
  }

  async completeReplaceUpload(
    id: string,
    input: CompleteReplaceUploadInput,
    actorEmail: string
  ): Promise<ApkReleaseRecord> {
    if (!isValidUuid(id)) throw new Error('Invalid release identifier.');
    const sb = this.client();
    const { data: existingRow, error: fetchErr } = await sb
      .from('apk_releases')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existingRow) throw new Error('Release not found.');
    const existing = mapSupabaseRelease(existingRow as SupabaseReleaseRow);

    const expectedPrefix = `releases/${id}/`;
    if (
      !input.storagePath ||
      !input.storagePath.startsWith(expectedPrefix) ||
      input.storagePath.includes('..') ||
      !input.storagePath.toLowerCase().endsWith('.apk')
    ) {
      throw new Error('Invalid replacement storage path.');
    }
    if (!Number.isFinite(input.fileSizeBytes) || input.fileSizeBytes <= 0) {
      throw new Error('Valid APK file size is required.');
    }
    if (!/^[0-9a-f]{64}$/i.test((input.sha256 || '').trim())) {
      throw new Error('Valid SHA-256 checksum is required.');
    }

    await this.verifyStorageObjectExists(input.storagePath);

    const nextVersion = input.version !== undefined ? input.version.trim() : existing.version;
    const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
    const nextMinAndroid =
      input.minAndroidVersion !== undefined
        ? input.minAndroidVersion.trim()
        : existing.minAndroidVersion;

    if (!/^\d+\.\d+\.\d+([\-+][A-Za-z0-9.\-]+)?$/.test(nextVersion)) {
      throw new Error('Version must follow semantic versioning.');
    }

    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      version: nextVersion,
      title: nextTitle,
      min_android_version: nextMinAndroid,
      storage_path: input.storagePath,
      file_size_bytes: Math.round(input.fileSizeBytes),
      sha256: input.sha256.trim().toLowerCase(),
      updated_at: nowIso,
    };
    if (input.releaseNotes !== undefined) {
      patch.release_notes = input.releaseNotes.trim();
    }

    const { data: updated, error: updateErr } = await sb
      .from('apk_releases')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr || !updated) {
      await sb.storage.from(SUPABASE_BUCKET).remove([input.storagePath]);
      throw new Error(`Failed to update release: ${updateErr?.message}`);
    }

    if (existing.storagePath !== input.storagePath) {
      await sb.storage.from(SUPABASE_BUCKET).remove([existing.storagePath]);
    }

    await sb
      .from('website_settings')
      .update({ updated_by: actorEmail, updated_at: nowIso })
      .eq('id', 1);

    return mapSupabaseRelease(updated as SupabaseReleaseRow);
  }

  async createRelease(
    input: CreateReleaseInput,
    fileBuffer: Buffer,
    originalFilename: string,
    actorEmail: string
  ): Promise<ApkReleaseRecord> {
    const validation = validateApkUpload({
      filename: originalFilename,
      sizeBytes: fileBuffer.length,
      headerBytes: fileBuffer.subarray(0, 8),
      version: input.version,
      title: input.title,
      minAndroidVersion: input.minAndroidVersion,
    });
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid APK upload.');
    }
    if (input.status === 'scheduled' && (!input.scheduledFor || Number.isNaN(Date.parse(input.scheduledFor)))) {
      throw new Error('Provide a valid scheduled publication timestamp.');
    }

    const sb = this.client();
    const id = crypto.randomUUID();
    const storagePath = `releases/${id}/${sanitizeApkFileName(input.version.trim())}`;
    const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

    const { error: uploadErr } = await sb.storage
      .from(SUPABASE_BUCKET)
      .upload(storagePath, fileBuffer, {
        contentType: 'application/vnd.android.package-archive',
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Supabase storage upload failed: ${uploadErr.message}`);
    }

    const nowIso = new Date().toISOString();

    const { data, error } = await sb
      .from('apk_releases')
      .insert({
        id,
        version: input.version.trim(),
        title: input.title.trim(),
        storage_path: storagePath,
        file_size_bytes: fileBuffer.length,
        sha256,
        min_android_version: input.minAndroidVersion.trim(),
        release_notes: (input.releaseNotes || '').trim(),
        status: input.status,
        scheduled_for:
          input.status === 'scheduled' ? new Date(input.scheduledFor!).toISOString() : null,
        published_at: input.status === 'published' ? nowIso : null,
        created_by: actorEmail,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select('*')
      .single();

    if (error || !data) {
      await sb.storage.from(SUPABASE_BUCKET).remove([storagePath]);
      throw new Error(`Failed to save release record: ${error?.message}`);
    }

    if (input.status === 'published') {
      const { error: archiveErr } = await sb
        .from('apk_releases')
        .update({ status: 'archived', updated_at: nowIso })
        .eq('status', 'published')
        .neq('id', id);

      if (archiveErr) {
        throw new Error(`Failed to archive previous published releases: ${archiveErr.message}`);
      }

      await this.ensureSettingsRow();
      const { error: settingsErr } = await sb
        .from('website_settings')
        .update({ published_release_id: id, updated_by: actorEmail, updated_at: nowIso })
        .eq('id', 1);

      if (settingsErr) {
        throw new Error(`Failed to update website settings: ${settingsErr.message}`);
      }
    }

    return mapSupabaseRelease(data as SupabaseReleaseRow);
  }

  async updateRelease(
    id: string,
    input: UpdateReleaseInput,
    actorEmail: string,
    replacementFile?: { buffer: Buffer; originalFilename: string }
  ): Promise<ApkReleaseRecord> {
    if (!isValidUuid(id)) throw new Error('Invalid release identifier.');
    const sb = this.client();
    const { data: existingRow, error: fetchErr } = await sb
      .from('apk_releases')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existingRow) throw new Error('Release not found.');
    const existing = mapSupabaseRelease(existingRow as SupabaseReleaseRow);

    const nextVersion = input.version !== undefined ? input.version.trim() : existing.version;
    const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
    const nextMinAndroid =
      input.minAndroidVersion !== undefined
        ? input.minAndroidVersion.trim()
        : existing.minAndroidVersion;

    if (!/^\d+\.\d+\.\d+([\-+][A-Za-z0-9.\-]+)?$/.test(nextVersion)) {
      throw new Error('Version must follow semantic versioning.');
    }

    const patch: Record<string, unknown> = {
      version: nextVersion,
      title: nextTitle,
      min_android_version: nextMinAndroid,
      updated_at: new Date().toISOString(),
    };
    if (input.releaseNotes !== undefined) {
      patch.release_notes = input.releaseNotes.trim();
    }

    let uploadedReplacementPath: string | null = null;
    if (replacementFile) {
      const validation = validateApkUpload({
        filename: replacementFile.originalFilename,
        sizeBytes: replacementFile.buffer.length,
        headerBytes: replacementFile.buffer.subarray(0, 8),
        version: nextVersion,
        title: nextTitle,
        minAndroidVersion: nextMinAndroid,
      });
      if (!validation.valid) {
        throw new Error(validation.error || 'Invalid replacement APK.');
      }

      const newPath = `releases/${id}/${Date.now()}-${sanitizeApkFileName(nextVersion)}`;
      const { error: upErr } = await sb.storage
        .from(SUPABASE_BUCKET)
        .upload(newPath, replacementFile.buffer, {
          contentType: 'application/vnd.android.package-archive',
          upsert: false,
        });
      if (upErr) throw new Error(`Failed to upload replacement APK: ${upErr.message}`);

      uploadedReplacementPath = newPath;
      patch.storage_path = newPath;
      patch.file_size_bytes = replacementFile.buffer.length;
      patch.sha256 = crypto.createHash('sha256').update(replacementFile.buffer).digest('hex');
    }

    const { data: updated, error: updateErr } = await sb
      .from('apk_releases')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr || !updated) {
      if (uploadedReplacementPath) {
        await sb.storage.from(SUPABASE_BUCKET).remove([uploadedReplacementPath]);
      }
      throw new Error(`Failed to update release: ${updateErr?.message}`);
    }

    if (uploadedReplacementPath && existing.storagePath !== uploadedReplacementPath) {
      await sb.storage.from(SUPABASE_BUCKET).remove([existing.storagePath]);
    }

    await sb
      .from('website_settings')
      .update({ updated_by: actorEmail, updated_at: new Date().toISOString() })
      .eq('id', 1);

    return mapSupabaseRelease(updated as SupabaseReleaseRow);
  }

  async publishRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord> {
    if (!isValidUuid(id)) throw new Error('Invalid release identifier.');
    const sb = this.client();
    const { data: targetRow, error: targetErr } = await sb
      .from('apk_releases')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (targetErr) throw new Error(`Failed to load release: ${targetErr.message}`);
    if (!targetRow) throw new Error('Release not found.');

    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('apk_releases')
      .update({
        status: 'published',
        scheduled_for: null,
        published_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) throw new Error(`Release could not be published: ${error?.message}`);

    const { error: archiveErr } = await sb
      .from('apk_releases')
      .update({ status: 'archived', updated_at: nowIso })
      .eq('status', 'published')
      .neq('id', id);

    if (archiveErr) {
      throw new Error(`Failed to archive previous release: ${archiveErr.message}`);
    }

    await this.ensureSettingsRow();
    const { error: settingsErr } = await sb
      .from('website_settings')
      .update({ published_release_id: id, updated_by: actorEmail, updated_at: nowIso })
      .eq('id', 1);

    if (settingsErr) {
      throw new Error(`Failed to link published release in website settings: ${settingsErr.message}`);
    }

    return mapSupabaseRelease(data as SupabaseReleaseRow);
  }

  async unpublishRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord> {
    if (!isValidUuid(id)) throw new Error('Invalid release identifier.');
    const sb = this.client();
    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('apk_releases')
      .update({ status: 'draft', scheduled_for: null, updated_at: nowIso })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) throw new Error('Release could not be unpublished.');

    const settings = await this.ensureSettingsRow();
    if (settings.publishedReleaseId === id) {
      const { error: settingsErr } = await sb
        .from('website_settings')
        .update({ published_release_id: null, updated_by: actorEmail, updated_at: nowIso })
        .eq('id', 1);
      if (settingsErr) {
        throw new Error(`Failed to clear published release in website settings: ${settingsErr.message}`);
      }
    }

    return mapSupabaseRelease(data as SupabaseReleaseRow);
  }

  async scheduleRelease(
    id: string,
    scheduledFor: string,
    actorEmail: string
  ): Promise<ApkReleaseRecord> {
    if (!isValidUuid(id)) throw new Error('Invalid release identifier.');
    const parsed = Date.parse(normalizeTimestampString(scheduledFor));
    if (Number.isNaN(parsed)) throw new Error('Invalid scheduled timestamp.');
    const sb = this.client();
    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('apk_releases')
      .update({
        status: 'scheduled',
        scheduled_for: new Date(parsed).toISOString(),
        updated_at: nowIso,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) throw new Error('Release could not be scheduled.');
    const settings = await this.ensureSettingsRow();
    if (settings.publishedReleaseId === id) {
      await sb
        .from('website_settings')
        .update({ published_release_id: null, updated_by: actorEmail, updated_at: nowIso })
        .eq('id', 1);
    } else {
      await sb
        .from('website_settings')
        .update({ updated_by: actorEmail, updated_at: nowIso })
        .eq('id', 1);
    }

    return mapSupabaseRelease(data as SupabaseReleaseRow);
  }

  async archiveRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord> {
    if (!isValidUuid(id)) throw new Error('Invalid release identifier.');
    const sb = this.client();
    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('apk_releases')
      .update({ status: 'archived', scheduled_for: null, updated_at: nowIso })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) throw new Error('Release could not be archived.');

    const settings = await this.ensureSettingsRow();
    if (settings.publishedReleaseId === id) {
      const { error: settingsErr } = await sb
        .from('website_settings')
        .update({ published_release_id: null, updated_by: actorEmail, updated_at: nowIso })
        .eq('id', 1);
      if (settingsErr) {
        throw new Error(`Failed to clear archived release in website settings: ${settingsErr.message}`);
      }
    }

    return mapSupabaseRelease(data as SupabaseReleaseRow);
  }

  async rollbackToRelease(id: string, actorEmail: string): Promise<ApkReleaseRecord> {
    return this.publishRelease(id, actorEmail);
  }

  async deleteRelease(id: string): Promise<void> {
    if (!isValidUuid(id)) throw new Error('Invalid release identifier.');
    const sb = this.client();
    const { data: row } = await sb.from('apk_releases').select('*').eq('id', id).maybeSingle();
    if (!row) throw new Error('Release not found.');
    const rel = mapSupabaseRelease(row as SupabaseReleaseRow);
    if (rel.status === 'published') {
      throw new Error('Unpublish the active release before deleting it.');
    }
    const { error: removeErr } = await sb.storage.from(SUPABASE_BUCKET).remove([rel.storagePath]);
    if (removeErr) {
      throw new Error(`Failed to delete APK binary from storage: ${removeErr.message}`);
    }
    const { error } = await sb.from('apk_releases').delete().eq('id', id);
    if (error) throw new Error(`Failed to delete release: ${error.message}`);
  }

  async updateSettings(input: UpdateSettingsInput, actorEmail: string): Promise<WebsiteSettings> {
    const sb = this.client();
    const currentSettings = await this.ensureSettingsRow();
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      updated_by: actorEmail,
      updated_at: nowIso,
    };

    if (input.launchTimestamp !== undefined) {
      const normalized = normalizeTimestampString(input.launchTimestamp);
      if (Number.isNaN(Date.parse(normalized))) {
        throw new Error('Invalid launch timestamp.');
      }
      patch.launch_timestamp = normalized;
    }
    if (input.downloadsEnabled !== undefined) {
      patch.downloads_enabled = Boolean(input.downloadsEnabled);
    }
    if (input.releaseAnnouncement !== undefined) {
      patch.release_announcement = String(input.releaseAnnouncement).trim().slice(0, 400);
    }
    if (input.publishedReleaseId !== undefined) {
      if (input.publishedReleaseId === null || input.publishedReleaseId === '') {
        await sb
          .from('apk_releases')
          .update({ status: 'archived', updated_at: nowIso })
          .eq('status', 'published');
        patch.published_release_id = null;
      } else {
        if (!isValidUuid(input.publishedReleaseId)) {
          throw new Error('Invalid published release identifier.');
        }
        if (currentSettings.publishedReleaseId !== input.publishedReleaseId) {
          await this.publishRelease(input.publishedReleaseId, actorEmail);
        }
        patch.published_release_id = input.publishedReleaseId;
      }
    }

    const { data, error } = await sb
      .from('website_settings')
      .update(patch)
      .eq('id', 1)
      .select('*')
      .single();

    if (error || !data) throw new Error(`Settings update failed: ${error?.message}`);
    return mapSupabaseSettings(data as SupabaseSettingsRow);
  }

  async getDownloadForPublishedRelease(release: ApkReleaseRecord): Promise<DownloadPayload> {
    const sb = this.client();
    const { data, error } = await sb.storage
      .from(SUPABASE_BUCKET)
      .createSignedUrl(release.storagePath, 60, {
        download: release.fileName,
      });

    if (error || !data?.signedUrl) {
      throw new Error('Failed to generate signed APK download URL.');
    }

    return {
      kind: 'signed_url',
      url: data.signedUrl,
      fileName: release.fileName,
      fileSizeBytes: release.fileSizeBytes,
    };
  }
}

export function getReleaseStore(clientOverride?: SupabaseClient): ReleaseStore {
  if (clientOverride || isSupabaseConfigured()) {
    return new SupabaseReleaseStore(clientOverride);
  }
  return new LocalReleaseStore();
}
