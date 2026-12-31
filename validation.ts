// Validation helpers synchronized verbatim with firebase-blueprint.json & firestore.rules

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;
export const USERNAME_LOWER_PATTERN = /^[a-z0-9_]+$/;
export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export const LIMITS = {
  usernameMin: 3,
  usernameMax: 30,
  displayNameMax: 60,
  bioMax: 500,
  postTitleMax: 120,
  postDescMax: 1500,
  genreMax: 40,
  commentMax: 1000,
  projectTitleMax: 100,
  projectDescMax: 600,
  presetNameMax: 80,
  presetDescMax: 300,
  sampleNameMax: 80,
  urlMax: 1500,
  waveformMax: 120,
  tracksMax: 24,
  effectsMax: 16,
  collaboratorsMax: 20,
};

export function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isValidSafeUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateUsername(raw: string): string | null {
  const cleaned = raw.trim();
  if (cleaned.length < LIMITS.usernameMin || cleaned.length > LIMITS.usernameMax) {
    return `Username must be ${LIMITS.usernameMin}–${LIMITS.usernameMax} characters.`;
  }
  if (!USERNAME_PATTERN.test(cleaned)) {
    return 'Username can only contain letters, numbers, and underscores.';
  }
  return null;
}

export function makeSafeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}_${rand}`.slice(0, 64);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const cs = Math.floor((seconds - Math.floor(seconds)) * 100);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${cs
    .toString()
    .padStart(2, '0')}`;
}

export function formatDb(linearGain: number): string {
  if (linearGain <= 0.0001) return '-∞ dB';
  const db = 20 * Math.log10(linearGain);
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

export function computeTrendingScore(post: {
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  playsCount: number;
  createdAt?: any;
}): number {
  const engagement =
    post.playsCount * 1 +
    post.likesCount * 3 +
    post.commentsCount * 4 +
    post.repostsCount * 5;
  const createdMs = post.createdAt?.toMillis
    ? post.createdAt.toMillis()
    : post.createdAt instanceof Date
    ? post.createdAt.getTime()
    : Date.now();
  const ageHours = Math.max(1, (Date.now() - createdMs) / 3600000);
  return engagement / Math.pow(ageHours + 2, 1.15);
}

export function friendlyFirebaseError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('auth/operation-not-allowed')) {
    return 'This sign-in provider is not yet enabled in the Firebase Console. Enable it under Authentication → Sign-in method.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (msg.includes('auth/user-not-found')) {
    return 'No account found with that email address.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Try logging in.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password should be at least 6 characters.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Sign-in popup was closed before finishing.';
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'Popup was blocked by your browser. Allow popups for this site and try again.';
  }
  if (msg.includes('storage/unauthorized') || msg.includes('storage/bucket-not-found')) {
    return 'Cloud storage upload was blocked. Check Firebase Storage rules and bucket setup in the Firebase Console.';
  }
  if (msg.includes('Missing or insufficient permissions')) {
    return 'Permission denied. Make sure your email is verified and you own this item.';
  }
  if (msg.includes('Quota exceeded')) {
    return 'Daily database quota exceeded. It resets at midnight Pacific time.';
  }
  return msg.replace(/^Firebase:\s*/i, '').slice(0, 220);
}
