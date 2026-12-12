const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function readProfilePhotoFile(
  file: File
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      resolve({ ok: false, error: 'Please select a JPEG, PNG, or WebP image.' });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      resolve({ ok: false, error: 'Image must be 5 MB or smaller.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve({ ok: true, dataUrl: reader.result });
      } else {
        resolve({ ok: false, error: 'Unable to read image file.' });
      }
    };
    reader.onerror = () => resolve({ ok: false, error: 'Failed to read selected file.' });
    reader.readAsDataURL(file);
  });
}
