export const MAX_NOTICE_FILE_BYTES = 500 * 1024; // 500 KB
export const MAX_LOGO_BYTES = 180 * 1024; // 180 KB so combined branding doc stays well under 1 MB
export const MAX_BANNER_BYTES = 420 * 1024; // 420 KB

export function isNoticeNew(
  publishedIsoDate: string,
  referenceDate: Date = new Date(),
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedIsoDate)) return false;
  const [y, m, d] = publishedIsoDate.split('-').map(Number);
  const pubUtc = Date.UTC(y, m - 1, d);
  const refUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const diffDays = (refUtc - pubUtc) / (1000 * 60 * 60 * 24);
  return diffDays >= -1 && diffDays <= 7;
}

export function formatIsoDateToDDMMYYYY(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`,
    );
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((base64.length * 3) / 4);
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export async function resizeImageToDataUrl(
  file: File,
  options: { maxWidth: number; maxHeight: number; maxBytes: number; preserveAlpha?: boolean },
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }

  const img = await loadImageFromFile(file);
  const scale = Math.min(
    1,
    options.maxWidth / Math.max(1, img.width),
    options.maxHeight / Math.max(1, img.height),
  );
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to process image in this browser.');
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const mimeCandidates = options.preserveAlpha
    ? ['image/webp', 'image/png', 'image/jpeg']
    : ['image/webp', 'image/jpeg'];

  for (const mime of mimeCandidates) {
    for (let quality = 0.88; quality >= 0.36; quality -= 0.12) {
      const dataUrl =
        mime === 'image/png'
          ? canvas.toDataURL(mime)
          : canvas.toDataURL(mime, quality);
      if (estimateDataUrlBytes(dataUrl) <= options.maxBytes) {
        return dataUrl;
      }
      if (mime === 'image/png') break;
    }
  }

  throw new Error(
    `Compressed image still exceeds ${Math.round(options.maxBytes / 1024)} KB. Please choose a smaller image.`,
  );
}

export async function readNoticeAttachmentFile(
  file: File,
  maxBytes: number = MAX_NOTICE_FILE_BYTES,
): Promise<{ dataUrl: string; fileName: string; mimeType: string }> {
  if (file.type.startsWith('image/')) {
    const resized = await resizeImageToDataUrl(file, {
      maxWidth: 1200,
      maxHeight: 1200,
      maxBytes,
      preserveAlpha: true,
    });
    return {
      dataUrl: resized,
      fileName: file.name,
      mimeType: resized.slice(5, resized.indexOf(';')) || 'image/webp',
    };
  }

  if (file.size > maxBytes) {
    throw new Error(
      `Attachment "${file.name}" is ${Math.round(file.size / 1024)} KB. Maximum allowed file size is ${Math.round(maxBytes / 1024)} KB.`,
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl.startsWith('data:')) {
        reject(new Error('Could not encode file attachment.'));
        return;
      }
      resolve({
        dataUrl,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
      });
    };
    reader.onerror = () => reject(new Error('Failed to read attachment file.'));
    reader.readAsDataURL(file);
  });
}

export function downloadDataUrl(dataUrl: string, fileName: string): void {
  if (!dataUrl.startsWith('data:')) return;
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName || 'hospital-notice';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
