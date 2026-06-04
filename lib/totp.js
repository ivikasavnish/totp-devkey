import { createHmac } from 'crypto';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input) {
  const s = input.toUpperCase().replace(/\s|-/g, '').replace(/=+$/, '');
  const out = [];
  let bits = 0, val = 0;
  for (const ch of s) {
    const idx = BASE32.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid base32 character: "${ch}"`);
    val = (val << 5) | idx;
    bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}

export function generateTOTP(secret, { period = 30, digits = 6, algorithm = 'sha1' } = {}) {
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 1000 / period);

  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);

  const hmac = createHmac(algorithm.toLowerCase().replace('-', ''), key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = (
    ((hmac[offset]     & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) <<  8) |
     (hmac[offset + 3] & 0xff)
  ) % Math.pow(10, digits);

  return code.toString().padStart(digits, '0');
}

export function timeRemaining(period = 30) {
  return period - (Math.floor(Date.now() / 1000) % period);
}

export function parseOtpauthURI(uri) {
  try {
    const url = new URL(uri.trim());
    if (url.protocol !== 'otpauth:') return null;
    const label = decodeURIComponent(url.pathname.replace(/^\/\/(totp|hotp)\//, ''));
    const p = url.searchParams;
    return {
      name:      label || p.get('issuer') || 'account',
      secret:    (p.get('secret') || '').toUpperCase(),
      issuer:    p.get('issuer') || '',
      algorithm: p.get('algorithm') || 'SHA-1',
      digits:    parseInt(p.get('digits') || '6', 10),
      period:    parseInt(p.get('period') || '30', 10),
    };
  } catch {
    return null;
  }
}
