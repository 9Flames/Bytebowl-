import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  type ApkReleaseRecord,
  MAX_APK_SIZE_BYTES,
  OFFICIAL_LAUNCH_ISO,
  type WebsiteSettings,
  computeCountdownParts,
  formatBytes,
  formatWatDateTime,
} from '../shared/launch';
import { EASE_OUT_EXPO } from '../components/MotionPrimitives';

interface AdminIdentity {
  username: string;
  email: string;
  role: string;
  authMode: 'supabase' | 'local';
}

interface AuthStatus {
  authMode: 'supabase' | 'server_secret';
  passwordConfigured: boolean;
  supabaseConfigured: boolean;
  authenticated?: boolean;
  admin?: AdminIdentity | null;
}

interface DashboardStats {
  totalReleases: number;
  draftCount: number;
  archivedCount: number;
  publishedVersion: string | null;
  sessionDownloadCount: number;
}

interface DashboardData {
  mode: 'supabase' | 'preview';
  settings: WebsiteSettings;
  releases: ApkReleaseRecord[];
  stats: DashboardStats;
}

interface SignedUploadReservation {
  uploadMode: 'supabase_signed' | 'local_multipart';
  releaseId: string;
  storagePath: string;
  signedUrl?: string;
  token?: string;
  uploadUrl?: string;
}

interface AdminPageProps {
  clockOffsetMs: number;
  onReleaseStatusChanged: () => Promise<void>;
  onNavigateHome: () => void;
}

const CSRF_HEADERS = {
  'X-Requested-With': 'XMLHttpRequest',
};

function toLocalDateTimeInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const lagosMs = date.getTime() + 60 * 60 * 1000;
  const lagos = new Date(lagosMs);
  return lagos.toISOString().slice(0, 16);
}

function fromWatLocalInputToIso(localValue: string): string {
  if (!localValue) return OFFICIAL_LAUNCH_ISO;
  return `${localValue}:00+01:00`;
}

async function inspectApkFile(file: File): Promise<{ headerHex: string; sha256: string }> {
  const headerBuf = await file.slice(0, 4).arrayBuffer();
  const headerBytes = new Uint8Array(headerBuf);
  if (
    headerBytes.length < 4 ||
    headerBytes[0] !== 0x50 ||
    headerBytes[1] !== 0x4b ||
    headerBytes[2] !== 0x03 ||
    headerBytes[3] !== 0x04
  ) {
    throw new Error('Invalid APK archive signature. Select a valid signed Android .apk package.');
  }
  const headerHex = Array.from(headerBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const fullBuffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', fullBuffer);
  const sha256 = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return { headerHex, sha256 };
}

function putFileToSignedUrl(
  signedUrl: string,
  file: File,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl);
    xhr.setRequestHeader('Content-Type', 'application/vnd.android.package-archive');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Private storage upload rejected (${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading APK to private storage.'));
    xhr.send(file);
  });
}

function uploadMultipartWithProgress(
  method: 'POST' | 'PUT',
  url: string,
  formData: FormData,
  onProgress: (pct: number) => void,
  bearerToken?: string | null
): Promise<{ release: ApkReleaseRecord }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    if (bearerToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${bearerToken}`);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed);
        } else {
          reject(new Error(parsed.error || `Upload failed (${xhr.status}).`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during APK upload.'));
    xhr.send(formData);
  });
}

export function AdminPage({
  clockOffsetMs,
  onReleaseStatusChanged,
  onNavigateHome,
}: AdminPageProps) {
  const [admin, setAdmin] = useState<AdminIdentity | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [usernameInput, setUsernameInput] = useState('nexora');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Live countdown ticker inside admin overview
  const [nowMs, setNowMs] = useState(() => Date.now() + clockOffsetMs);
  useEffect(() => {
    setNowMs(Date.now() + clockOffsetMs);
    const id = window.setInterval(() => setNowMs(Date.now() + clockOffsetMs), 1000);
    return () => window.clearInterval(id);
  }, [clockOffsetMs]);

  // Upload form state
  const [version, setVersion] = useState('1.0.0');
  const [title, setTitle] = useState('ByteBowl Android Release');
  const [minAndroidVersion, setMinAndroidVersion] = useState('Android 8.0 (API 26)');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [initialStatus, setInitialStatus] = useState<'draft' | 'scheduled' | 'published'>('draft');
  const [scheduledForWat, setScheduledForWat] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileInspection, setFileInspection] = useState<{ headerHex: string; sha256: string } | null>(
    null
  );
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Edit / Replace APK modal state
  const [editingRelease, setEditingRelease] = useState<ApkReleaseRecord | null>(null);
  const [editVersion, setEditVersion] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editMinAndroid, setEditMinAndroid] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editFile, setEditFile] = useState<File | null>(null);
  const [editInspection, setEditInspection] = useState<{ headerHex: string; sha256: string } | null>(
    null
  );
  const [editProgress, setEditProgress] = useState<number | null>(null);

  // Schedule inline state
  const [schedulingReleaseId, setSchedulingReleaseId] = useState<string | null>(null);
  const [scheduleDatetimeWat, setScheduleDatetimeWat] = useState('');

  // Website Settings state
  const [launchWatInput, setLaunchWatInput] = useState(
    toLocalDateTimeInputValue(OFFICIAL_LAUNCH_ISO)
  );
  const [downloadsEnabled, setDownloadsEnabled] = useState(true);
  const [publishedReleaseId, setPublishedReleaseId] = useState<string>('');
  const [releaseAnnouncement, setReleaseAnnouncement] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const hydrateAuthAndSession = useCallback(async () => {
    setAuthChecking(true);
    try {
      const statusRes = await fetch('/api/admin/auth/status', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (statusRes.ok) {
        const sData = (await statusRes.json()) as AuthStatus;
        setAuthStatus(sData);
        if (sData.authenticated && sData.admin) {
          setAdmin(sData.admin);
        } else {
          setAdmin(null);
        }
      }
    } catch {
      setAuthError('Unable to reach ByteBowl administration service.');
    } finally {
      setAuthChecking(false);
    }
  }, []);

  const authHeaders = useMemo((): Record<string, string> => {
    if (!sessionToken) return {};
    return { Authorization: `Bearer ${sessionToken}` };
  }, [sessionToken]);

  const loadDashboard = useCallback(async () => {
    if (!admin) return;
    setDashLoading(true);
    setDashError(null);
    try {
      const res = await fetch('/api/admin/dashboard', {
        credentials: 'include',
        headers: authHeaders,
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) {
        const errBody = await res.json().catch(() => ({}));
        setAdmin(null);
        setSessionToken(null);
        setAuthError(
          errBody.error || 'Your administrator session has expired. Please sign in again.'
        );
        return;
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to load admin dashboard.');
      }
      const data = (await res.json()) as DashboardData;
      setDashboard(data);
      setLaunchWatInput(toLocalDateTimeInputValue(data.settings.launchTimestamp));
      setDownloadsEnabled(data.settings.downloadsEnabled);
      setPublishedReleaseId(data.settings.publishedReleaseId || '');
      setReleaseAnnouncement(data.settings.releaseAnnouncement || '');
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setDashLoading(false);
    }
  }, [admin, authHeaders]);

  useEffect(() => {
    void hydrateAuthAndSession();
  }, [hydrateAuthAndSession]);

  useEffect(() => {
    if (admin) {
      void loadDashboard();
    }
  }, [admin, loadDashboard]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...CSRF_HEADERS,
        },
        body: JSON.stringify({
          username: usernameInput.trim(),
          password: passwordInput,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.admin) {
        throw new Error(data.error || 'Invalid administrator credentials.');
      }
      setSessionToken(typeof data.token === 'string' ? data.token : null);
      setAdmin(data.admin as AdminIdentity);
      setPasswordInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...CSRF_HEADERS,
        ...authHeaders,
      },
    }).catch(() => {});
    setAdmin(null);
    setSessionToken(null);
    setDashboard(null);
    setActionMessage(null);
    setDashError(null);
  };

  const handleFileChange = async (file: File | null) => {
    setUploadError(null);
    setFileInspection(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.apk')) {
      setUploadError('Only Android .apk packages are accepted.');
      setSelectedFile(null);
      return;
    }
    if (file.size <= 0 || file.size > MAX_APK_SIZE_BYTES) {
      setUploadError(`APK file must be between 1 byte and ${formatBytes(MAX_APK_SIZE_BYTES)}.`);
      setSelectedFile(null);
      return;
    }
    try {
      const meta = await inspectApkFile(file);
      setSelectedFile(file);
      setFileInspection(meta);
    } catch (err) {
      setSelectedFile(null);
      setUploadError(err instanceof Error ? err.message : 'Unable to validate .apk file.');
    }
  };

  const handleEditFileChange = async (file: File | null) => {
    setDashError(null);
    setEditInspection(null);
    if (!file) {
      setEditFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.apk')) {
      setDashError('Replacement file must be an Android .apk package.');
      setEditFile(null);
      return;
    }
    if (file.size <= 0 || file.size > MAX_APK_SIZE_BYTES) {
      setDashError(`Replacement APK exceeds limit (${formatBytes(MAX_APK_SIZE_BYTES)}).`);
      setEditFile(null);
      return;
    }
    try {
      const meta = await inspectApkFile(file);
      setEditFile(file);
      setEditInspection(meta);
    } catch (err) {
      setEditFile(null);
      setDashError(err instanceof Error ? err.message : 'Invalid replacement APK file.');
    }
  };

  const handleCreateRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin) return;
    setUploadError(null);
    setActionMessage(null);

    if (!selectedFile || !fileInspection) {
      setUploadError('Please choose a valid Android .apk file to upload.');
      return;
    }
    if (initialStatus === 'scheduled' && !scheduledForWat) {
      setUploadError('Select a scheduled date and time in WAT.');
      return;
    }

    try {
      setUploadStage('Requesting secure upload reservation...');
      setUploadProgress(5);

      const reserveRes = await fetch('/api/admin/releases/upload-url', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...CSRF_HEADERS,
          ...authHeaders,
        },
        body: JSON.stringify({
          filename: selectedFile.name,
          fileSizeBytes: selectedFile.size,
          headerHex: fileInspection.headerHex,
          sha256: fileInspection.sha256,
          version: version.trim(),
          title: title.trim(),
          minAndroidVersion: minAndroidVersion.trim(),
        }),
      });
      const reserveJson = await reserveRes.json().catch(() => ({}));
      if (!reserveRes.ok) {
        throw new Error(reserveJson.error || 'Failed to prepare APK upload.');
      }

      const reservation = reserveJson as SignedUploadReservation;
      let createdRelease: ApkReleaseRecord;

      if (reservation.uploadMode === 'supabase_signed' && reservation.signedUrl) {
        setUploadStage('Uploading directly to private apk-releases bucket...');
        await putFileToSignedUrl(reservation.signedUrl, selectedFile, (pct) => {
          setUploadProgress(Math.max(10, Math.min(92, pct)));
        });

        setUploadStage('Saving verified release metadata...');
        setUploadProgress(96);

        const completeRes = await fetch('/api/admin/releases/complete', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...CSRF_HEADERS,
            ...authHeaders,
          },
          body: JSON.stringify({
            releaseId: reservation.releaseId,
            storagePath: reservation.storagePath,
            version: version.trim(),
            title: title.trim(),
            minAndroidVersion: minAndroidVersion.trim(),
            releaseNotes: releaseNotes.trim(),
            fileSizeBytes: selectedFile.size,
            sha256: fileInspection.sha256,
            status: initialStatus,
            scheduledFor:
              initialStatus === 'scheduled' ? fromWatLocalInputToIso(scheduledForWat) : null,
          }),
        });
        const completeJson = await completeRes.json().catch(() => ({}));
        if (!completeRes.ok || !completeJson.release) {
          throw new Error(completeJson.error || 'Failed to finalize APK release record.');
        }
        createdRelease = completeJson.release as ApkReleaseRecord;
      } else {
        setUploadStage('Uploading APK package...');
        const formData = new FormData();
        formData.append('apk', selectedFile);
        formData.append('version', version.trim());
        formData.append('title', title.trim());
        formData.append('minAndroidVersion', minAndroidVersion.trim());
        formData.append('releaseNotes', releaseNotes.trim());
        formData.append('status', initialStatus);
        if (initialStatus === 'scheduled') {
          formData.append('scheduledFor', fromWatLocalInputToIso(scheduledForWat));
        }

        const result = await uploadMultipartWithProgress(
          'POST',
          reservation.uploadUrl || '/api/admin/releases',
          formData,
          (pct) => setUploadProgress(pct),
          sessionToken
        );
        createdRelease = result.release;
      }

      setActionMessage(`Uploaded ByteBowl v${createdRelease.version} (${createdRelease.status}).`);
      setSelectedFile(null);
      setFileInspection(null);
      setReleaseNotes('');
      setUploadProgress(null);
      setUploadStage(null);
      await loadDashboard();
      await onReleaseStatusChanged();
    } catch (err) {
      setUploadProgress(null);
      setUploadStage(null);
      setUploadError(err instanceof Error ? err.message : 'Failed to upload APK release.');
    }
  };

  const handleReleaseAction = async (
    id: string,
    action: 'publish' | 'unpublish' | 'archive' | 'rollback' | 'delete',
    successLabel: string
  ) => {
    if (!admin) return;
    setDashError(null);
    setActionMessage(null);
    try {
      const url =
        action === 'delete' ? `/api/admin/releases/${id}` : `/api/admin/releases/${id}/${action}`;
      const res = await fetch(url, {
        method: action === 'delete' ? 'DELETE' : 'POST',
        credentials: 'include',
        headers: {
          ...CSRF_HEADERS,
          ...authHeaders,
        },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || `Failed to ${action} release.`);
      }
      setActionMessage(successLabel);
      await loadDashboard();
      await onReleaseStatusChanged();
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleConfirmSchedule = async (id: string) => {
    if (!admin || !scheduleDatetimeWat) return;
    setDashError(null);
    try {
      const res = await fetch(`/api/admin/releases/${id}/schedule`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...CSRF_HEADERS,
          ...authHeaders,
        },
        body: JSON.stringify({
          scheduledFor: fromWatLocalInputToIso(scheduleDatetimeWat),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Failed to schedule release.');
      }
      setSchedulingReleaseId(null);
      setScheduleDatetimeWat('');
      setActionMessage('Release schedule updated.');
      await loadDashboard();
      await onReleaseStatusChanged();
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Schedule update failed.');
    }
  };

  const openEditModal = (rel: ApkReleaseRecord) => {
    setEditingRelease(rel);
    setEditVersion(rel.version);
    setEditTitle(rel.title);
    setEditMinAndroid(rel.minAndroidVersion);
    setEditNotes(rel.releaseNotes);
    setEditFile(null);
    setEditInspection(null);
    setEditProgress(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !editingRelease) return;
    setDashError(null);

    try {
      setEditProgress(10);

      if (editFile && editInspection) {
        const reserveRes = await fetch(`/api/admin/releases/${editingRelease.id}/replace-url`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...CSRF_HEADERS,
            ...authHeaders,
          },
          body: JSON.stringify({
            filename: editFile.name,
            fileSizeBytes: editFile.size,
            headerHex: editInspection.headerHex,
            sha256: editInspection.sha256,
            version: editVersion.trim(),
            title: editTitle.trim(),
            minAndroidVersion: editMinAndroid.trim(),
          }),
        });
        const reserveJson = await reserveRes.json().catch(() => ({}));
        if (!reserveRes.ok) {
          throw new Error(reserveJson.error || 'Failed to reserve replacement APK upload.');
        }

        const reservation = reserveJson as SignedUploadReservation;
        if (reservation.uploadMode === 'supabase_signed' && reservation.signedUrl) {
          await putFileToSignedUrl(reservation.signedUrl, editFile, (pct) => {
            setEditProgress(Math.max(15, Math.min(92, pct)));
          });
          const completeRes = await fetch(
            `/api/admin/releases/${editingRelease.id}/replace-complete`,
            {
              method: 'PUT',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/json',
                ...CSRF_HEADERS,
                ...authHeaders,
              },
              body: JSON.stringify({
                storagePath: reservation.storagePath,
                version: editVersion.trim(),
                title: editTitle.trim(),
                minAndroidVersion: editMinAndroid.trim(),
                releaseNotes: editNotes.trim(),
                fileSizeBytes: editFile.size,
                sha256: editInspection.sha256,
              }),
            }
          );
          const completeJson = await completeRes.json().catch(() => ({}));
          if (!completeRes.ok) {
            throw new Error(completeJson.error || 'Failed to finalize replacement APK.');
          }
        } else {
          const formData = new FormData();
          formData.append('version', editVersion.trim());
          formData.append('title', editTitle.trim());
          formData.append('minAndroidVersion', editMinAndroid.trim());
          formData.append('releaseNotes', editNotes.trim());
          formData.append('apk', editFile);
          await uploadMultipartWithProgress(
            'PUT',
            reservation.uploadUrl || `/api/admin/releases/${editingRelease.id}`,
            formData,
            (pct) => setEditProgress(pct),
            sessionToken
          );
        }
      } else {
        const res = await fetch(`/api/admin/releases/${editingRelease.id}`, {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...CSRF_HEADERS,
            ...authHeaders,
          },
          body: JSON.stringify({
            version: editVersion.trim(),
            title: editTitle.trim(),
            minAndroidVersion: editMinAndroid.trim(),
            releaseNotes: editNotes.trim(),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body.error || 'Failed to update release metadata.');
        }
      }

      setEditingRelease(null);
      setEditProgress(null);
      setActionMessage(`Updated ByteBowl v${editVersion.trim()}.`);
      await loadDashboard();
      await onReleaseStatusChanged();
    } catch (err) {
      setEditProgress(null);
      setDashError(err instanceof Error ? err.message : 'Failed to update release.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin) return;
    setSavingSettings(true);
    setDashError(null);
    setActionMessage(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...CSRF_HEADERS,
          ...authHeaders,
        },
        body: JSON.stringify({
          launchTimestamp: fromWatLocalInputToIso(launchWatInput),
          downloadsEnabled,
          publishedReleaseId: publishedReleaseId || null,
          releaseAnnouncement,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Failed to save website settings.');
      }
      setActionMessage('Website launch & release settings saved.');
      await loadDashboard();
      await onReleaseStatusChanged();
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const countdownParts = useMemo(() => {
    const targetMs = dashboard
      ? Date.parse(dashboard.settings.launchTimestamp)
      : Date.parse(OFFICIAL_LAUNCH_ISO);
    return computeCountdownParts(targetMs, nowMs);
  }, [dashboard, nowMs]);

  const activeRelease = useMemo(() => {
    if (!dashboard) return null;
    return (
      dashboard.releases.find((r) => r.id === dashboard.settings.publishedReleaseId) ??
      dashboard.releases.find((r) => r.status === 'published') ??
      null
    );
  }, [dashboard]);

  // Unauthenticated Gate
  if (!admin) {
    return (
      <motion.main
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
        className="py-12 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-md mx-auto space-y-6"
      >
        <button
          type="button"
          onClick={onNavigateHome}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#244B38] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to ByteBowl Home</span>
        </button>

        <section className="rounded-3xl bg-[#FFFFFF] border border-[#343A34]/12 p-8 shadow-sm space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-xl bg-[#244B38] text-[#F7F3E9] flex items-center justify-center">
              <Shield className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#343A34]">
              ByteBowl Admin Sign In
            </h1>
            <p className="text-sm text-[#343A34]/75 leading-relaxed">
              Release and launch controls are restricted to authorised ByteBowl administrators.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          {authChecking ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-10 bg-[#343A34]/10 rounded-xl" />
              <div className="h-10 bg-[#343A34]/10 rounded-xl" />
              <div className="h-11 bg-[#343A34]/15 rounded-xl" />
            </div>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-username"
                  className="block text-xs font-semibold text-[#343A34] mb-1.5"
                >
                  Username
                </label>
                <input
                  id="admin-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="nexora"
                  className="w-full rounded-xl border border-[#343A34]/20 bg-[#F7F3E9]/45 px-3.5 py-2.5 text-sm text-[#343A34]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-[#343A34] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter administrator password"
                    className="w-full rounded-xl border border-[#343A34]/20 bg-[#F7F3E9]/45 pl-3.5 pr-11 py-2.5 text-sm text-[#343A34]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#343A34]/65 hover:text-[#244B38] hover:bg-[#EFE9DA] transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-3 px-5 rounded-xl bg-[#244B38] hover:bg-[#193628] text-[#F7F3E9] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {authSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{authSubmitting ? 'Signing In...' : 'Sign In'}</span>
              </button>

              {authStatus && !authStatus.passwordConfigured && !authStatus.supabaseConfigured && (
                <p className="text-xs text-[#8C4D0B] bg-[#E99A45]/15 rounded-xl p-3 border border-[#E99A45]/30">
                  Server sign-in secret is not yet configured in environment variables
                  (<code className="font-mono">ADMIN_PASSWORD_HASH</code> or{' '}
                  <code className="font-mono">ADMIN_PASSWORD</code>).
                </p>
              )}
            </form>
          )}
        </section>
      </motion.main>
    );
  }

  return (
    <motion.main
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8"
    >
      {/* Top Admin Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#343A34]/12">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#244B38]">
            BYTEBOWL RELEASE CONSOLE ·{' '}
            {dashboard?.mode === 'supabase'
              ? 'SUPABASE STORAGE CONNECTED'
              : 'EXPRESS LOCAL STORAGE MODE'}
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#343A34] mt-1">
            APK Release Manager &amp; Launch Settings
          </h1>
          <p className="text-xs text-[#343A34]/70 mt-1">
            Operator: <span className="font-semibold text-[#343A34]">{admin.username}</span> (
            {admin.email} · {admin.role})
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onNavigateHome}
            className="px-4 py-2 rounded-xl border border-[#343A34]/20 text-xs font-semibold text-[#343A34] hover:bg-[#EFE9DA] transition-colors cursor-pointer whitespace-nowrap"
          >
            View Public Site
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#343A34] text-[#F7F3E9] text-xs font-semibold hover:bg-black transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* 4-KPI Dashboard Overview */}
      <section aria-label="Launch and release overview" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-5 space-y-1">
          <p className="text-xs font-semibold text-[#343A34]/65">Published Release</p>
          <p className="font-editorial text-2xl font-bold text-[#244B38] tabular-nums">
            {activeRelease ? `v${activeRelease.version}` : 'None'}
          </p>
          <p className="text-xs text-[#343A34]/70 truncate">
            {activeRelease ? activeRelease.title : 'Upload and publish an APK build'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-5 space-y-1">
          <p className="text-xs font-semibold text-[#343A34]/65">Download Gate</p>
          <p className="font-editorial text-2xl font-bold text-[#343A34]">
            {!countdownParts.isLaunched
              ? 'Locked (Pre-Launch)'
              : !downloadsEnabled
                ? 'Paused'
                : activeRelease
                  ? 'Unlocked & Live'
                  : 'Preparing Build'}
          </p>
          <p className="text-xs text-[#343A34]/70">
            {downloadsEnabled ? 'Public toggle enabled' : 'Paused by administrator'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-5 space-y-1">
          <p className="text-xs font-semibold text-[#343A34]/65">Launch Countdown</p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-[#244B38] tabular-nums">
            {countdownParts.isLaunched
              ? 'Launch Reached'
              : `${countdownParts.days}d ${String(countdownParts.hours).padStart(2, '0')}h ${String(
                  countdownParts.minutes
                ).padStart(2, '0')}m ${String(countdownParts.seconds).padStart(2, '0')}s`}
          </p>
          <p className="text-xs text-[#343A34]/70 truncate">
            {formatWatDateTime(dashboard?.settings.launchTimestamp || OFFICIAL_LAUNCH_ISO)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-5 space-y-1">
          <p className="text-xs font-semibold text-[#343A34]/65">Release Registry</p>
          <p className="font-editorial text-2xl font-bold text-[#343A34] tabular-nums">
            {dashboard?.stats?.totalReleases ?? dashboard?.releases.length ?? 0} builds
          </p>
          <p className="text-xs text-[#343A34]/70 tabular-nums">
            {dashboard?.stats?.draftCount ?? 0} drafts ·{' '}
            {dashboard?.stats?.sessionDownloadCount ?? 0} session downloads
          </p>
        </div>
      </section>

      {actionMessage && (
        <div
          role="status"
          className="rounded-xl bg-[#DCE8DC] border border-[#244B38]/25 px-4 py-3 text-sm text-[#244B38] flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{actionMessage}</span>
        </div>
      )}

      {dashError && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800 flex items-center gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{dashError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Direct Signed APK Upload */}
        <section
          aria-labelledby="upload-apk-heading"
          className="lg:col-span-5 rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#343A34]/10">
            <div className="flex items-center gap-2.5">
              <Upload className="w-4 h-4 text-[#244B38]" aria-hidden="true" />
              <h2 id="upload-apk-heading" className="font-editorial text-xl font-bold text-[#343A34]">
                Upload Android APK
              </h2>
            </div>
            <span className="text-[11px] font-mono text-[#244B38]">Private Storage</span>
          </div>

          {uploadError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800"
            >
              {uploadError}
            </div>
          )}

          <form onSubmit={handleCreateRelease} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rel-version" className="block text-xs font-semibold text-[#343A34] mb-1">
                  Version
                </label>
                <input
                  id="rel-version"
                  type="text"
                  required
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="1.0.0"
                  className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="rel-min-android" className="block text-xs font-semibold text-[#343A34] mb-1">
                  Min Android
                </label>
                <input
                  id="rel-min-android"
                  type="text"
                  required
                  value={minAndroidVersion}
                  onChange={(e) => setMinAndroidVersion(e.target.value)}
                  placeholder="Android 8.0 (API 26)"
                  className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="rel-title" className="block text-xs font-semibold text-[#343A34] mb-1">
                Release Title
              </label>
              <input
                id="rel-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="rel-notes" className="block text-xs font-semibold text-[#343A34] mb-1">
                Release Notes
              </label>
              <textarea
                id="rel-notes"
                rows={3}
                value={releaseNotes}
                onChange={(e) => setReleaseNotes(e.target.value)}
                placeholder="Summarize Nigerian dish additions, matcher accuracy, and bug fixes..."
                className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="rel-apk-file" className="block text-xs font-semibold text-[#343A34] mb-1">
                APK Package (.apk, max 150 MB)
              </label>
              <input
                id="rel-apk-file"
                type="file"
                accept=".apk,application/vnd.android.package-archive"
                onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
                className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-[#EFE9DA] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#244B38]"
              />
              {selectedFile && fileInspection && (
                <div className="mt-2 rounded-xl bg-[#F7F3E9] border border-[#343A34]/10 p-3 space-y-1 text-xs">
                  <p className="font-semibold text-[#244B38] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {selectedFile.name} · {formatBytes(selectedFile.size)}
                    </span>
                  </p>
                  <p className="font-mono text-[11px] text-[#343A34]/75 break-all">
                    SHA-256: {fileInspection.sha256}
                  </p>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="rel-status" className="block text-xs font-semibold text-[#343A34] mb-1">
                Publication Action
              </label>
              <select
                id="rel-status"
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(e.target.value as 'draft' | 'scheduled' | 'published')
                }
                className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm bg-white"
              >
                <option value="draft">Save as Draft</option>
                <option value="scheduled">Schedule Release</option>
                <option value="published">Publish Immediately</option>
              </select>
            </div>

            {initialStatus === 'scheduled' && (
              <div>
                <label htmlFor="rel-schedule" className="block text-xs font-semibold text-[#343A34] mb-1">
                  Scheduled Time (WAT / Africa/Lagos)
                </label>
                <input
                  id="rel-schedule"
                  type="datetime-local"
                  required
                  value={scheduledForWat}
                  onChange={(e) => setScheduledForWat(e.target.value)}
                  className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm font-mono"
                />
              </div>
            )}

            {uploadProgress !== null && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono tabular-nums text-[#244B38]">
                  <span>{uploadStage || 'Uploading APK...'}</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#EFE9DA] overflow-hidden">
                  <div
                    className="h-full bg-[#244B38] transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={uploadProgress !== null}
              className="w-full py-3 px-4 rounded-xl bg-[#244B38] hover:bg-[#193628] text-[#F7F3E9] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {uploadProgress !== null ? 'Uploading Build...' : 'Upload APK Release'}
            </button>
          </form>
        </section>

        {/* Right Column: Launch Settings + Release Registry */}
        <div className="lg:col-span-7 space-y-8">
          {/* Launch Management */}
          <section
            aria-labelledby="website-settings-heading"
            className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#343A34]/10">
              <div className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-[#244B38]" aria-hidden="true" />
                <h2 id="website-settings-heading" className="font-editorial text-xl font-bold text-[#343A34]">
                  Launch Management
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setLaunchWatInput(toLocalDateTimeInputValue(OFFICIAL_LAUNCH_ISO))}
                className="text-xs font-semibold text-[#244B38] hover:underline cursor-pointer"
              >
                Reset to 15 Dec 2026, 12:00 PM WAT
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="setting-launch" className="block text-xs font-semibold text-[#343A34] mb-1">
                    Launch Timestamp (WAT / Africa/Lagos)
                  </label>
                  <input
                    id="setting-launch"
                    type="datetime-local"
                    required
                    value={launchWatInput}
                    onChange={(e) => setLaunchWatInput(e.target.value)}
                    className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="setting-release" className="block text-xs font-semibold text-[#343A34] mb-1">
                    Published APK Release
                  </label>
                  <select
                    id="setting-release"
                    value={publishedReleaseId}
                    onChange={(e) => setPublishedReleaseId(e.target.value)}
                    className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">None (Unpublished)</option>
                    {dashboard?.releases.map((rel) => (
                      <option key={rel.id} value={rel.id}>
                        v{rel.version} — {rel.title} ({rel.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="setting-announcement" className="block text-xs font-semibold text-[#343A34] mb-1">
                  Launch Announcement (displayed in Hero)
                </label>
                <input
                  id="setting-announcement"
                  type="text"
                  value={releaseAnnouncement}
                  onChange={(e) => setReleaseAnnouncement(e.target.value)}
                  placeholder="Optional launch announcement banner..."
                  className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-[#343A34] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={downloadsEnabled}
                    onChange={(e) => setDownloadsEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#244B38]"
                  />
                  <span>Enable public APK downloads once launch time arrives</span>
                </label>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#244B38] hover:bg-[#193628] text-[#F7F3E9] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{savingSettings ? 'Saving...' : 'Save Settings'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Releases History */}
          <section
            aria-labelledby="releases-list-heading"
            className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#343A34]/10">
              <h2 id="releases-list-heading" className="font-editorial text-xl font-bold text-[#343A34]">
                Release History ({dashboard?.releases.length ?? 0})
              </h2>
            </div>

            {dashLoading ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-16 bg-[#343A34]/10 rounded-xl" />
                <div className="h-16 bg-[#343A34]/10 rounded-xl" />
              </div>
            ) : !dashboard || dashboard.releases.length === 0 ? (
              <div className="rounded-xl bg-[#F7F3E9] p-6 text-sm text-[#343A34]/75 border border-[#343A34]/10">
                No APK releases uploaded yet. Upload your first Android build to prepare for launch.
              </div>
            ) : (
              <div className="divide-y divide-[#343A34]/10">
                {dashboard.releases.map((rel) => (
                  <div key={rel.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono tabular-nums font-bold text-[#244B38]">
                            v{rel.version}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#343A34]">{rel.title}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold uppercase tracking-wide ${
                              rel.status === 'published'
                                ? 'text-[#244B38]'
                                : rel.status === 'scheduled'
                                  ? 'text-[#8C4D0B]'
                                  : 'text-[#343A34]/65'
                            }`}
                          >
                            {rel.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#343A34]/70 font-mono tabular-nums">
                          {formatBytes(rel.fileSizeBytes)} · {rel.minAndroidVersion} · SHA-256{' '}
                          {rel.sha256.slice(0, 12)}...
                        </p>
                        {rel.scheduledFor && rel.status === 'scheduled' && (
                          <p className="text-xs text-[#8C4D0B]">
                            Scheduled for {formatWatDateTime(rel.scheduledFor)}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {rel.status !== 'published' && rel.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleReleaseAction(
                                rel.id,
                                'publish',
                                `Published ByteBowl v${rel.version}.`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#244B38] text-[#F7F3E9] text-xs font-semibold hover:bg-[#193628] cursor-pointer"
                          >
                            Publish
                          </button>
                        )}

                        {rel.status === 'archived' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleReleaseAction(
                                rel.id,
                                'rollback',
                                `Rolled back active release to v${rel.version}.`
                              )
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#244B38] text-[#F7F3E9] text-xs font-semibold hover:bg-[#193628] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Roll Back</span>
                          </button>
                        )}

                        {rel.status === 'published' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleReleaseAction(
                                rel.id,
                                'unpublish',
                                `Unpublished ByteBowl v${rel.version}.`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-[#343A34]/25 text-[#343A34] text-xs font-semibold hover:bg-[#EFE9DA] cursor-pointer"
                          >
                            Unpublish
                          </button>
                        )}

                        {rel.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleReleaseAction(
                                rel.id,
                                'archive',
                                `Archived ByteBowl v${rel.version}.`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#343A34]/20 text-xs font-medium text-[#343A34] hover:bg-[#EFE9DA] cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Archive</span>
                          </button>
                        )}

                        {rel.status !== 'published' && rel.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSchedulingReleaseId(
                                schedulingReleaseId === rel.id ? null : rel.id
                              );
                              setScheduleDatetimeWat(
                                rel.scheduledFor
                                  ? toLocalDateTimeInputValue(rel.scheduledFor)
                                  : ''
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#343A34]/20 text-xs font-medium text-[#343A34] hover:bg-[#EFE9DA] cursor-pointer"
                          >
                            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Schedule</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openEditModal(rel)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#343A34]/20 text-xs font-medium text-[#343A34] hover:bg-[#EFE9DA] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit / Replace</span>
                        </button>

                        {rel.status !== 'published' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleReleaseAction(
                                rel.id,
                                'delete',
                                `Deleted v${rel.version}.`
                              )
                            }
                            aria-label={`Delete release v${rel.version}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {schedulingReleaseId === rel.id && (
                      <div className="pt-3 border-t border-[#343A34]/10 flex flex-wrap items-center gap-2">
                        <input
                          type="datetime-local"
                          value={scheduleDatetimeWat}
                          onChange={(e) => setScheduleDatetimeWat(e.target.value)}
                          aria-label="Scheduled publication date and time in WAT"
                          className="rounded-lg border border-[#343A34]/20 px-2.5 py-1.5 text-xs font-mono bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleConfirmSchedule(rel.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#244B38] text-[#F7F3E9] text-xs font-semibold cursor-pointer"
                        >
                          Confirm Schedule
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Edit / Replace APK Dialog */}
      {editingRelease && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-release-heading"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] border border-[#343A34]/15 p-6 space-y-4 shadow-lg">
            <h3 id="edit-release-heading" className="font-editorial text-xl font-bold text-[#343A34]">
              Edit or Replace v{editingRelease.version}
            </h3>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-version" className="block text-xs font-semibold text-[#343A34] mb-1">
                    Version
                  </label>
                  <input
                    id="edit-version"
                    type="text"
                    required
                    value={editVersion}
                    onChange={(e) => setEditVersion(e.target.value)}
                    className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="edit-android" className="block text-xs font-semibold text-[#343A34] mb-1">
                    Min Android
                  </label>
                  <input
                    id="edit-android"
                    type="text"
                    required
                    value={editMinAndroid}
                    onChange={(e) => setEditMinAndroid(e.target.value)}
                    className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-title" className="block text-xs font-semibold text-[#343A34] mb-1">
                  Title
                </label>
                <input
                  id="edit-title"
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-notes" className="block text-xs font-semibold text-[#343A34] mb-1">
                  Release Notes
                </label>
                <textarea
                  id="edit-notes"
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-apk" className="block text-xs font-semibold text-[#343A34] mb-1">
                  Optional Replacement APK (.apk)
                </label>
                <input
                  id="edit-apk"
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  onChange={(e) => void handleEditFileChange(e.target.files?.[0] || null)}
                  className="w-full rounded-lg border border-[#343A34]/20 px-3 py-2 text-xs"
                />
                {editFile && editInspection && (
                  <p className="text-[11px] font-mono text-[#244B38] mt-1">
                    Verified .apk · SHA-256 {editInspection.sha256.slice(0, 16)}...
                  </p>
                )}
              </div>

              {editProgress !== null && (
                <div className="h-2 rounded-full bg-[#EFE9DA] overflow-hidden">
                  <div className="h-full bg-[#244B38]" style={{ width: `${editProgress}%` }} />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRelease(null)}
                  className="px-4 py-2 rounded-lg border border-[#343A34]/20 text-xs font-semibold text-[#343A34] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editProgress !== null}
                  className="px-4 py-2 rounded-lg bg-[#244B38] text-[#F7F3E9] text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {editProgress !== null ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </motion.main>
  );
}
