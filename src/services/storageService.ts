import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { db, storage } from '../firebase/config';
import { compressImageFile, fileToDataUrl } from '../utils/imageCompression';
import { validateAttachmentFile } from '../utils/messaging';

const MAX_FIRESTORE_ATTACHMENT_BYTES = 650 * 1024;
const MAX_FIRESTORE_IMAGE_BYTES = 560 * 1024;
const MAX_FIRESTORE_AVATAR_BYTES = 220 * 1024;

let storageBucketUnavailable = false;

const attachmentCache = new Map<string, string>();
const attachmentPending = new Map<string, Promise<string>>();
const avatarCache = new Map<string, string>();
const avatarPending = new Map<string, Promise<string>>();

export function isStorageBucketUnavailableError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const message = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'storage/unknown' ||
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    code === 'storage/retry-limit-exceeded' ||
    code === 'storage/unauthenticated' ||
    /404|not found|storage\/unknown|bucket/i.test(message)
  );
}

async function uploadToFirebaseStorage(
  path: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  const storageRef = ref(storage, path);
  const task = uploadBytesResumable(storageRef, file, {
    contentType: file.type,
  });

  return new Promise((resolve, reject) => {
    task.on(
      'state_changed',
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (error) => reject(error),
      async () => {
        const url = await getDownloadURL(task.snapshot.ref);
        resolve(url);
      }
    );
  });
}

async function saveAvatarToFirestore(
  uid: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  const compressed = await compressImageFile(file, {
    maxDimension: 320,
    quality: 0.8,
    maxBytes: MAX_FIRESTORE_AVATAR_BYTES,
  });
  if (compressed.size > MAX_FIRESTORE_AVATAR_BYTES) {
    throw new Error('Profile picture is too large after compression. Please pick a smaller image.');
  }

  onProgress?.(45);
  const dataUrl = await fileToDataUrl(compressed);
  if (dataUrl.length > 350_000) {
    throw new Error('Profile picture exceeds allowed size. Please pick a smaller image.');
  }

  await setDoc(doc(db, 'avatarMedia', uid), {
    uid,
    mimeType: compressed.type,
    size: compressed.size,
    dataUrl,
    updatedAt: serverTimestamp(),
  });

  const url = `firestore-avatar://${uid}?v=${Date.now()}`;
  avatarCache.set(url, dataUrl);
  onProgress?.(100);
  return url;
}

async function saveAttachmentToFirestore(
  conversationId: string,
  senderId: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<{
  url: string;
  name: string;
  size: number;
  mimeType: string;
  messageType: 'image' | 'file';
}> {
  const isImage = file.type.startsWith('image/');
  const processed = isImage
    ? await compressImageFile(file, {
        maxDimension: 1280,
        quality: 0.8,
        maxBytes: MAX_FIRESTORE_IMAGE_BYTES,
      })
    : file;

  const validation = validateAttachmentFile(processed, 'attachment');
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  if (processed.size > MAX_FIRESTORE_ATTACHMENT_BYTES) {
    throw new Error(
      isImage
        ? 'Image could not be compressed below 650 KB. Please pick a smaller photo.'
        : 'Files larger than 650 KB require Firebase Storage to be enabled. Try a smaller file or send an image.'
    );
  }

  onProgress?.(45);
  const dataUrl = await fileToDataUrl(processed);
  if (dataUrl.length > 960_000) {
    throw new Error('Attachment exceeds Firestore document size limit.');
  }

  const attachmentId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  await setDoc(doc(db, 'conversations', conversationId, 'attachments', attachmentId), {
    attachmentId,
    senderId,
    name: processed.name.slice(0, 255),
    mimeType: (processed.type || 'application/octet-stream').slice(0, 120),
    size: processed.size,
    dataUrl,
    createdAt: serverTimestamp(),
  });

  const url = `firestore-attachment://${attachmentId}`;
  attachmentCache.set(`${conversationId}:${attachmentId}`, dataUrl);
  onProgress?.(100);

  return {
    url,
    name: processed.name,
    size: processed.size,
    mimeType: processed.type,
    messageType: validation.messageType,
  };
}

export async function uploadAvatarImage(
  uid: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  const compressed = await compressImageFile(file, {
    maxDimension: 512,
    quality: 0.85,
  });

  const validation = validateAttachmentFile(compressed, 'avatar');
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  if (!storageBucketUnavailable) {
    try {
      const safeName = `${Date.now()}_${compressed.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      return await uploadToFirebaseStorage(`avatars/${uid}/${safeName}`, compressed, onProgress);
    } catch (error) {
      if (!isStorageBucketUnavailableError(error)) {
        throw error;
      }
      storageBucketUnavailable = true;
    }
  }

  return saveAvatarToFirestore(uid, compressed, onProgress);
}

export async function uploadConversationAttachment(
  conversationId: string,
  senderId: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<{
  url: string;
  name: string;
  size: number;
  mimeType: string;
  messageType: 'image' | 'file';
}> {
  const isImage = file.type.startsWith('image/');
  const processed = isImage
    ? await compressImageFile(file, { maxDimension: 1440, quality: 0.82 })
    : file;

  const validation = validateAttachmentFile(processed, 'attachment');
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  if (!storageBucketUnavailable) {
    try {
      const safeName = `${Date.now()}_${processed.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const url = await uploadToFirebaseStorage(
        `conversations/${conversationId}/${senderId}/${safeName}`,
        processed,
        onProgress
      );
      return {
        url,
        name: processed.name,
        size: processed.size,
        mimeType: processed.type,
        messageType: validation.messageType,
      };
    } catch (error) {
      if (!isStorageBucketUnavailableError(error)) {
        throw error;
      }
      storageBucketUnavailable = true;
    }
  }

  return saveAttachmentToFirestore(conversationId, senderId, processed, onProgress);
}

export async function resolveAttachmentUrl(
  conversationId: string,
  url?: string
): Promise<string> {
  if (!url) return '';
  if (!url.startsWith('firestore-attachment://')) return url;

  const attachmentId = url.slice('firestore-attachment://'.length);
  if (!attachmentId || !conversationId) return '';

  const cacheKey = `${conversationId}:${attachmentId}`;
  const cached = attachmentCache.get(cacheKey);
  if (cached) return cached;

  const inflight = attachmentPending.get(cacheKey);
  if (inflight) return inflight;

  const promise = getDoc(doc(db, 'conversations', conversationId, 'attachments', attachmentId))
    .then((snap) => {
      if (!snap.exists()) return '';
      const dataUrl = String(snap.data().dataUrl || '');
      if (dataUrl) attachmentCache.set(cacheKey, dataUrl);
      return dataUrl;
    })
    .finally(() => {
      attachmentPending.delete(cacheKey);
    });

  attachmentPending.set(cacheKey, promise);
  return promise;
}

export async function resolveAvatarUrl(url?: string): Promise<string> {
  if (!url) return '';
  if (!url.startsWith('firestore-avatar://')) return url;

  const cached = avatarCache.get(url);
  if (cached) return cached;

  const inflight = avatarPending.get(url);
  if (inflight) return inflight;

  const rawUid = url.slice('firestore-avatar://'.length).split('?')[0];
  if (!rawUid) return '';

  const promise = getDoc(doc(db, 'avatarMedia', rawUid))
    .then((snap) => {
      if (!snap.exists()) return '';
      const dataUrl = String(snap.data().dataUrl || '');
      if (dataUrl) avatarCache.set(url, dataUrl);
      return dataUrl;
    })
    .finally(() => {
      avatarPending.delete(url);
    });

  avatarPending.set(url, promise);
  return promise;
}
