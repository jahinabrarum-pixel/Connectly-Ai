export async function compressImageFile(
  file: File,
  options: { maxDimension?: number; quality?: number; maxBytes?: number } = {}
): Promise<File> {
  const maxDimension = options.maxDimension ?? 1440;
  const quality = options.quality ?? 0.82;
  const maxBytes = options.maxBytes;

  if (!file.type.startsWith('image/')) {
    return file;
  }
  if (!maxBytes && file.size < 180 * 1024) {
    return file;
  }
  if (maxBytes && file.size <= maxBytes) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const ext = targetMime === 'image/webp' ? '.webp' : '.jpg';
    const cleanName = file.name.replace(/\.[^.]+$/, '') + ext;

    const dimensionAttempts = maxBytes
      ? [maxDimension, Math.min(maxDimension, 1024), Math.min(maxDimension, 768)]
      : [maxDimension];
    const qualityAttempts = maxBytes ? [quality, 0.72, 0.58, 0.45] : [quality];

    let bestBlob: Blob | null = null;

    for (const dim of dimensionAttempts) {
      const scale = Math.min(1, dim / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return file;
      }
      ctx.drawImage(bitmap, 0, 0, width, height);

      for (const q of qualityAttempts) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, targetMime, q)
        );
        if (!blob) continue;
        if (!bestBlob || blob.size < bestBlob.size) {
          bestBlob = blob;
        }
        if (!maxBytes || blob.size <= maxBytes) {
          bitmap.close();
          if (!maxBytes && blob.size >= file.size) {
            return file;
          }
          return new File([blob], cleanName, { type: targetMime });
        }
      }
    }

    bitmap.close();

    if (!bestBlob || (!maxBytes && bestBlob.size >= file.size)) {
      return file;
    }
    if (bestBlob.size < file.size) {
      return new File([bestBlob], cleanName, { type: targetMime });
    }
    return file;
  } catch {
    return file;
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}
