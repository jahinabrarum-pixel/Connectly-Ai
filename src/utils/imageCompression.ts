export async function compressImageFile(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<File> {
  const maxDimension = options.maxDimension ?? 1440;
  const quality = options.quality ?? 0.82;

  if (!file.type.startsWith('image/') || file.size < 180 * 1024) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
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
    bitmap.close();

    const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, quality)
    );

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const ext = targetMime === 'image/webp' ? '.webp' : '.jpg';
    const cleanName = file.name.replace(/\.[^.]+$/, '') + ext;
    return new File([blob], cleanName, { type: targetMime });
  } catch {
    return file;
  }
}
