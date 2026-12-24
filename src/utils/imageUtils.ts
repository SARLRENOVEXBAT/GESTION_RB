import { SCHEMA_LIMITS } from '../types/finance';

export interface CompressedPhotoResult {
  dataUrl: string;
  fileName: string;
  mimeType: 'image/jpeg';
  sizeBytes: number;
}

const TARGET_MAX_DATA_URL_LEN = 240_000; // Safely below SCHEMA_LIMITS.photoDataUrlMaxLength (260_000)
const TARGET_MAX_BYTES = 180_000; // Safely below SCHEMA_LIMITS.photoMaxBytes (200_000)

export function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(1, Math.floor((base64.length * 3) / 4) - padding);
}

export function dataUrlToBase64(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${bytes} o`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} Ko`;
  return `${(kb / 1024).toFixed(1)} Mo`;
}

export function normalizeUploadedFileName(rawName: string | undefined): string {
  const fallback = `photo_${Date.now()}.jpg`;
  const trimmed = (rawName || '').trim();
  if (!trimmed) return fallback;
  const withoutExt = trimmed.replace(/\.[^/.]+$/, '');
  const cleanBase =
    withoutExt
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_\- ]+/g, '_')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, SCHEMA_LIMITS.photoNameMaxLength - 4) || 'photo';
  return `${cleanBase}.jpg`;
}

export function buildExportPhotoFileName(
  txDate: string,
  categoryName: string,
  txId: string,
  usedNames: Set<string>,
  mimeType: string = 'image/jpeg'
): string {
  const ext =
    mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const safeDate = (txDate || 'date').replace(/[^0-9\-]/g, '').slice(0, 10) || 'date';
  const safeCat =
    (categoryName || 'transaction')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28) || 'transaction';
  const shortId = (txId || '').replace(/[^a-zA-Z0-9]/g, '').slice(-6) || 'img';

  let candidate = `${safeDate}_${safeCat}_${shortId}.${ext}`;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${safeDate}_${safeCat}_${shortId}_${counter}.${ext}`;
    counter += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Impossible de lire cette image. Choisissez un fichier JPG, PNG ou WebP.'));
    };
    img.src = objectUrl;
  });
}

function renderCanvasJpeg(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): string {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH) {
    throw new Error('Dimensions de l’image invalides.');
  }

  let width = natW;
  let height = natH;
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.max(1, Math.round((height * maxDimension) / width));
      width = maxDimension;
    } else {
      width = Math.max(1, Math.round((width * maxDimension) / height));
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Votre navigateur ne prend pas en charge le traitement d’image.');
  }

  // White background in case source PNG/WebP has transparency
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Compresses any uploaded or camera-captured image into a compact JPEG Data URL
 * strictly bounded within Firestore schema limits (~<= 180 KB).
 */
export async function compressImageToDataUrl(file: File): Promise<CompressedPhotoResult> {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(file.name)) {
    throw new Error('Veuillez sélectionner un fichier image valide (JPG, PNG ou WebP).');
  }

  const img = await loadImageFromFile(file);

  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1120, quality: 0.78 },
    { maxDim: 1024, quality: 0.68 },
    { maxDim: 900, quality: 0.58 },
    { maxDim: 768, quality: 0.5 },
    { maxDim: 640, quality: 0.42 },
  ];

  let bestDataUrl = '';
  let bestBytes = Number.POSITIVE_INFINITY;

  for (const { maxDim, quality } of attempts) {
    const dataUrl = renderCanvasJpeg(img, maxDim, quality);
    const bytes = estimateBase64Bytes(dataUrl);
    bestDataUrl = dataUrl;
    bestBytes = bytes;
    if (dataUrl.length <= TARGET_MAX_DATA_URL_LEN && bytes <= TARGET_MAX_BYTES) {
      break;
    }
  }

  if (
    !bestDataUrl ||
    bestDataUrl.length > SCHEMA_LIMITS.photoDataUrlMaxLength ||
    bestBytes > SCHEMA_LIMITS.photoMaxBytes
  ) {
    throw new Error('Cette photo est trop lourde même après compression. Essayez une image plus légère.');
  }

  return {
    dataUrl: bestDataUrl,
    fileName: normalizeUploadedFileName(file.name),
    mimeType: 'image/jpeg',
    sizeBytes: bestBytes,
  };
}
