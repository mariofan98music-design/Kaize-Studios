import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from './firebase';
import { makeSafeId } from './validation';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/aiff',
  'audio/x-aiff',
  'audio/ogg',
  'audio/webm',
  'audio/flac',
];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];

export function validateMediaFile(
  file: File,
  kind: 'image' | 'audio' | 'video' | 'any'
): string | null {
  const maxMb = kind === 'video' ? 120 : kind === 'audio' ? 60 : 12;
  if (file.size > maxMb * 1024 * 1024) {
    return `File exceeds the ${maxMb} MB upload limit.`;
  }
  const type = file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  if (kind === 'image' && !ALLOWED_IMAGE_TYPES.includes(type)) {
    return 'Please upload a JPG, PNG, WebP, or GIF image.';
  }
  if (kind === 'audio') {
    const audioExts = ['wav', 'mp3', 'm4a', 'aiff', 'aif', 'aac', 'ogg', 'webm', 'flac'];
    if (!ALLOWED_AUDIO_TYPES.includes(type) && !audioExts.includes(ext)) {
      return 'Unsupported audio format. Use WAV, MP3, M4A, AIFF, OGG, FLAC, or WebM.';
    }
  }
  if (kind === 'video') {
    const vidExts = ['mp4', 'mov', 'webm'];
    if (!ALLOWED_VIDEO_TYPES.includes(type) && !vidExts.includes(ext)) {
      return 'Unsupported video format. Use MP4, MOV, or WebM.';
    }
  }
  return null;
}

export async function uploadFileToStorage(
  folder: string,
  file: File | Blob,
  fileName: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  const cleanName = fileName.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 80);
  const path = `${folder}/${makeSafeId('media')}_${cleanName}`;
  const storageRef = ref(storage, path);

  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'application/octet-stream',
    });

    task.on(
      'state_changed',
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}
