import { execSync } from 'child_process';
import { existsSync, unlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRequire } from 'module';

// Decode QR code from image file path
export async function scanImageFile(filePath) {
  if (!existsSync(filePath)) throw new Error(`File not found: ${filePath}`);

  const Jimp   = (await import('jimp')).Jimp ?? (await import('jimp')).default;
  const jsQR   = createRequire(import.meta.url)('jsqr');

  const image  = await Jimp.read(filePath);
  const { data, width, height } = image.bitmap;

  const result = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })
              ?? jsQR(data, width, height, { inversionAttempts: 'invertFirst' });

  if (!result) throw new Error('No QR code found in image');
  return result.data;
}

// macOS: dump clipboard image to temp file, scan it
export async function scanClipboardImage() {
  if (process.platform !== 'darwin') {
    throw new Error('Clipboard image scan is only supported on macOS');
  }

  const tmp = join(tmpdir(), `totp-clip-${Date.now()}.png`);
  const script = `
    set imgData to (the clipboard as «class PNGf»)
    set f to (open for access POSIX file "${tmp}" with write permission)
    write imgData to f
    close access f
  `;
  try {
    execSync(`osascript -e '${script}'`, { stdio: 'pipe' });
  } catch {
    throw new Error('No image in clipboard. Copy a screenshot containing a QR code first.');
  }

  try {
    return await scanImageFile(tmp);
  } finally {
    try { unlinkSync(tmp); } catch {}
  }
}

// Read text from clipboard (otpauth:// URI or raw secret)
export function readClipboardText() {
  if (process.platform === 'darwin') {
    return execSync('pbpaste', { encoding: 'utf8' }).trim();
  } else if (process.platform === 'linux') {
    try {
      return execSync('xclip -selection clipboard -o', { encoding: 'utf8' }).trim();
    } catch {
      return execSync('xsel --clipboard --output', { encoding: 'utf8' }).trim();
    }
  } else if (process.platform === 'win32') {
    return execSync('powershell -command Get-Clipboard', { encoding: 'utf8' }).trim();
  }
  throw new Error('Clipboard read not supported on this platform');
}
