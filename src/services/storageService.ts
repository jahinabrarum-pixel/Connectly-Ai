import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from '../firebase/config';
import { compressImageFile } from '../utils/imageCompression';
import { validateAttachmentFile } from '../utils/messaging';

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

  const safeName = `${Date.now()}_${compressed.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storageRef = ref(storage, `avatars/${uid}/${safeName}`);
  const task = uploadBytesResumable(storageRef, compressed, {
    contentType: compressed.type,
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

  const safeName = `${Date.now()}_${processed.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storageRef = ref(storage, `conversations/${conversationId}/${senderId}/${safeName}`);
  const task = uploadBytesResumable(storageRef, processed, {
    contentType: processed.type,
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
        resolve({
          url,
          name: processed.name,
          size: processed.size,
          mimeType: processed.type,
          messageType: validation.messageType,
        });
      }
    );
  });
}
