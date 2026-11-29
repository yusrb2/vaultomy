/**
 * Vaultomy Cryptographic Engine
 * Native Web Crypto API only: PBKDF2-HMAC-SHA256 (310,000 iter) + AES-GCM 256-bit.
 */

export const VAULT_FORMAT = 'vaultomy-encrypted-v1';
export const BRIDGE_PROTOCOL = 'yusrb2-bridge-v1';
export const PBKDF2_ITERATIONS = 310000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export class VaultAuthError extends Error {
  constructor(message = 'Master passphrase salah atau data brankas korup.') {
    super(message);
    this.name = 'VaultAuthError';
  }
}

export class VaultFormatError extends Error {
  constructor(message = 'Format amplop brankas tidak valid.') {
    super(message);
    this.name = 'VaultFormatError';
  }
}

export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function zeroize(buffer) {
  if (buffer instanceof Uint8Array) {
    buffer.fill(0);
  }
}

export function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  if (typeof b64 !== 'string' || b64.length === 0) {
    throw new VaultFormatError('Data base64 kosong atau bukan string.');
  }
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    throw new VaultFormatError('Gagal mendekode payload base64.');
  }
}

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function deriveKey(passphrase, saltBytes, iterations = PBKDF2_ITERATIONS) {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new VaultAuthError('Master passphrase tidak boleh kosong.');
  }
  if (!(saltBytes instanceof Uint8Array) || saltBytes.length < SALT_BYTES) {
    throw new VaultFormatError('Salt kriptografis tidak valid.');
  }

  const passBytes = textEncoder.encode(passphrase);
  try {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      passBytes,
      'PBKDF2',
      false,
      ['deriveKey']
    );

    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations,
        hash: 'SHA-256'
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    zeroize(passBytes);
  }
}

export async function encryptVault(plaintextObj, key, saltBytes, iterations = PBKDF2_ITERATIONS) {
  if (!key) {
    throw new VaultAuthError('Kunci sesi tidak aktif.');
  }
  if (!(saltBytes instanceof Uint8Array) || saltBytes.length < SALT_BYTES) {
    throw new VaultFormatError('Salt sesi tidak valid.');
  }

  const iv = randomBytes(IV_BYTES);
  const plaintextBytes = textEncoder.encode(JSON.stringify(plaintextObj));

  try {
    const cipherBuffer = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plaintextBytes
    );

    return {
      format: VAULT_FORMAT,
      bridge: BRIDGE_PROTOCOL,
      cipher: 'AES-GCM-256',
      kdf: {
        name: 'PBKDF2',
        hash: 'SHA-256',
        iterations
      },
      salt: bytesToBase64(saltBytes),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
      updatedAt: new Date().toISOString()
    };
  } finally {
    zeroize(plaintextBytes);
  }
}

export function validateEnvelope(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new VaultFormatError('Struktur JSON brankas tidak valid.');
  }
  if (typeof obj.salt !== 'string' || typeof obj.iv !== 'string' || typeof obj.ciphertext !== 'string') {
    throw new VaultFormatError('Kolom salt, iv, atau ciphertext tidak ditemukan.');
  }
  if (!obj.kdf || typeof obj.kdf !== 'object') {
    throw new VaultFormatError('Metadata KDF tidak ditemukan.');
  }
  const iterations = Number(obj.kdf.iterations);
  if (!Number.isInteger(iterations) || iterations < 100000) {
    throw new VaultFormatError('Jumlah iterasi PBKDF2 tidak memenuhi standar.');
  }
  if (obj.kdf.name && obj.kdf.name !== 'PBKDF2') {
    throw new VaultFormatError('Algoritma KDF tidak didukung.');
  }
  if (obj.kdf.hash && obj.kdf.hash !== 'SHA-256') {
    throw new VaultFormatError('Hash KDF harus SHA-256.');
  }

  const saltBytes = base64ToBytes(obj.salt);
  const ivBytes = base64ToBytes(obj.iv);
  const cipherBytes = base64ToBytes(obj.ciphertext);

  if (saltBytes.length < SALT_BYTES) {
    throw new VaultFormatError('Panjang salt di bawah 16 byte.');
  }
  if (ivBytes.length !== IV_BYTES) {
    throw new VaultFormatError('Panjang IV harus tepat 12 byte.');
  }
  if (cipherBytes.length < 16) {
    throw new VaultFormatError('Ciphertext terlalu pendek atau korup.');
  }

  return { saltBytes, ivBytes, cipherBytes, iterations };
}

export async function decryptVault(envelope, passphrase) {
  const { saltBytes, ivBytes, cipherBytes, iterations } = validateEnvelope(envelope);
  const key = await deriveKey(passphrase, saltBytes, iterations);

  let plainBuffer;
  try {
    plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      key,
      cipherBytes
    );
  } catch (err) {
    if (err instanceof VaultAuthError || err instanceof VaultFormatError) {
      throw err;
    }
    throw new VaultAuthError('Master passphrase salah atau integritas ciphertext gagal diverifikasi.');
  }

  const plainBytes = new Uint8Array(plainBuffer);
  try {
    const jsonText = textDecoder.decode(plainBytes);
    const data = JSON.parse(jsonText);
    return { data, key, saltBytes, iterations };
  } catch {
    throw new VaultFormatError('Payload hasil dekripsi bukan JSON brankas yang valid.');
  } finally {
    zeroize(plainBytes);
  }
}

export function createKeySession() {
  let activeKey = null;
  let activeSalt = null;
  let activeIterations = PBKDF2_ITERATIONS;

  return {
    unlock(key, saltBytes, iterations = PBKDF2_ITERATIONS) {
      if (!key || !(saltBytes instanceof Uint8Array)) {
        throw new VaultFormatError('Parameter sesi kunci tidak lengkap.');
      }
      if (activeSalt) {
        zeroize(activeSalt);
      }
      activeKey = key;
      activeSalt = new Uint8Array(saltBytes);
      activeIterations = iterations;
    },

    isUnlocked() {
      return Boolean(activeKey && activeSalt);
    },

    async encrypt(payloadObj) {
      if (!activeKey || !activeSalt) {
        throw new VaultAuthError('Sesi terkunci. Kunci memori telah dihapus.');
      }
      return encryptVault(payloadObj, activeKey, activeSalt, activeIterations);
    },

    getMetadata() {
      if (!activeKey || !activeSalt) {
        return null;
      }
      return {
        saltFingerprint: bytesToHex(activeSalt.subarray(0, 4)).toUpperCase(),
        iterations: activeIterations,
        cipher: 'AES-GCM-256'
      };
    },

    destroy() {
      if (activeSalt) {
        zeroize(activeSalt);
      }
      activeKey = null;
      activeSalt = null;
      activeIterations = PBKDF2_ITERATIONS;
    }
  };
}

function randomInt(max) {
  if (!Number.isInteger(max) || max <= 0 || max > 0xffffffff) {
    throw new RangeError('Batas randomInt tidak valid.');
  }
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let value;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

const CHARSETS = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?'
};

const AMBIGUOUS_RE = /[0O1lI]/g;

export function generatePassword({
  length = 20,
  upper = true,
  lower = true,
  digits = true,
  symbols = true,
  excludeAmbiguous = false
} = {}) {
  const safeLength = Math.min(64, Math.max(8, Math.trunc(Number(length) || 20)));
  const activePools = [];

  const maybeFilter = (str) => (excludeAmbiguous ? str.replace(AMBIGUOUS_RE, '') : str);

  if (upper) activePools.push(maybeFilter(CHARSETS.upper));
  if (lower) activePools.push(maybeFilter(CHARSETS.lower));
  if (digits) activePools.push(maybeFilter(CHARSETS.digits));
  if (symbols) activePools.push(CHARSETS.symbols);

  if (activePools.length === 0) {
    activePools.push(maybeFilter(CHARSETS.lower));
  }

  const combinedPool = activePools.join('');
  const chars = [];

  for (let i = 0; i < activePools.length && chars.length < safeLength; i++) {
    const pool = activePools[i];
    chars.push(pool[randomInt(pool.length)]);
  }

  while (chars.length < safeLength) {
    chars.push(combinedPool[randomInt(combinedPool.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return {
    value: chars.join(''),
    poolSize: combinedPool.length,
    length: safeLength
  };
}

export function generatePin(digits = 6) {
  const safeDigits = Math.min(8, Math.max(4, Math.trunc(Number(digits) || 6)));
  let pin = '';
  for (let i = 0; i < safeDigits; i++) {
    pin += String(randomInt(10));
  }
  return {
    value: pin,
    length: safeDigits,
    poolSize: 10
  };
}

export const WORDLIST = Object.freeze([
  'abjad', 'acuan', 'adapt', 'adira', 'afek', 'agak', 'agen', 'agrar',
  'akbar', 'akhir', 'aksen', 'aktif', 'akurat', 'alam', 'alibi', 'alir',
  'alpa', 'altar', 'aman', 'ambar', 'ambik', 'ampas', 'amun', 'andal',
  'angin', 'angka', 'anglo', 'anjak', 'antri', 'apik', 'apung', 'arang',
  'arena', 'arsip', 'asah', 'asam', 'asap', 'asing', 'asli', 'aspal',
  'asri', 'atap', 'atlas', 'atom', 'atur', 'audit', 'awan', 'awet',
  'ayah', 'ayun', 'azas', 'azur', 'baca', 'badai', 'bagan', 'bahan',
  'bahas', 'baja', 'bakal', 'bakar', 'bakti', 'balai', 'balas', 'balok',
  'banal', 'banda', 'bangun', 'banjir', 'bantu', 'barat', 'baring', 'baris',
  'barok', 'basah', 'basis', 'batal', 'batas', 'batik', 'batu', 'bawah',
  'bayam', 'bayar', 'beban', 'bebas', 'becak', 'bedah', 'bekal', 'bekas',
  'belah', 'belas', 'belok', 'belum', 'benah', 'benar', 'benda', 'benih',
  'bentuk', 'beras', 'berat', 'beres', 'berkas', 'besi', 'beton', 'biaya',
  'bibir', 'bibit', 'bidan', 'bidik', 'bijak', 'bila', 'bilas', 'bilik',
  'bina', 'biner', 'bingkai', 'bintang', 'biola', 'biru', 'bisa', 'bisik',
  'biting', 'blangko', 'blok', 'bobot', 'bocor', 'bodoh', 'bohong', 'bolak',
  'boros', 'botol', 'brankas', 'brosur', 'buah', 'bual', 'buana', 'buat',
  'bubuk', 'bubur', 'budak', 'budi', 'buka', 'bukit', 'bukti', 'buku',
  'bulan', 'bulat', 'bumbu', 'bumi', 'bunga', 'bungkus', 'buntut', 'buram',
  'buruh', 'buruk', 'burung', 'busur', 'butir', 'butuh', 'buyar', 'cabai',
  'cabang', 'cabut', 'cacat', 'cadang', 'cagar', 'cahaya', 'cair', 'cakap',
  'cakra', 'calon', 'camar', 'campak', 'campur', 'candi', 'canggih', 'cantik',
  'capai', 'capek', 'cara', 'cari', 'carik', 'catat', 'catur', 'cawan',
  'cegah', 'cekal', 'cekat', 'celah', 'celup', 'cemas', 'cemat', 'cerna',
  'cerai', 'cerdas', 'cerita', 'cetak', 'cicit', 'cikal', 'cinta', 'cipta',
  'citra', 'coba', 'cocok', 'colok', 'contoh', 'copot', 'corak', 'coret',
  'cuaca', 'cubit', 'cukup', 'cukur', 'culik', 'cuma', 'curah', 'curam',
  'curiga', 'cuti', 'dada', 'dadak', 'dadu', 'daftar', 'dagang', 'daging',
  'dahan', 'dahsyat', 'daki', 'dalam', 'dalih', 'damai', 'damar', 'dampak',
  'danau', 'dandan', 'dangkal', 'dapat', 'dapur', 'darah', 'darat', 'dasar',
  'datang', 'datar', 'daun', 'dawai', 'daya', 'debat', 'debu', 'dedak',
  'dekat', 'delik', 'demam', 'denda', 'dengar', 'denim', 'denyut', 'depan'
]);

export function generatePassphrase({ wordCount = 5, separator = '-' } = {}) {
  const safeCount = Math.min(8, Math.max(3, Math.trunc(Number(wordCount) || 5)));
  const words = [];
  for (let i = 0; i < safeCount; i++) {
    words.push(WORDLIST[randomInt(WORDLIST.length)]);
  }
  return {
    value: words.join(separator),
    wordCount: safeCount,
    poolSize: WORDLIST.length
  };
}

export function calculateEntropy({ mode = 'password', length = 0, poolSize = 0, wordCount = 0 } = {}) {
  let bits = 0;
  if (mode === 'pin') {
    bits = Math.round(length * Math.log2(10));
  } else if (mode === 'passphrase') {
    bits = Math.round(wordCount * Math.log2(WORDLIST.length));
  } else {
    bits = Math.round(length * Math.log2(Math.max(poolSize, 2)));
  }

  let level = 'weak';
  let label = 'Lemah';
  if (bits >= 80) {
    level = 'strong';
    label = 'Kuat';
  } else if (bits >= 50) {
    level = 'fair';
    label = 'Cukup';
  }

  return { bits, level, label };
}

export function estimatePassphraseStrength(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return { bits: 0, level: 'weak', label: 'Kosong' };
  }

  let pool = 0;
  if (/[a-z]/.test(text)) pool += 26;
  if (/[A-Z]/.test(text)) pool += 26;
  if (/[0-9]/.test(text)) pool += 10;
  if (/[^a-zA-Z0-9\s]/.test(text)) pool += 32;
  if (/\s/.test(text)) pool += 1;

  const uniqueChars = new Set(text).size;
  const effectiveLength = Math.min(text.length, uniqueChars * 2 + 4);
  const bits = Math.round(effectiveLength * Math.log2(Math.max(pool, 2)));

  let level = 'weak';
  let label = 'Lemah';
  if (bits >= 80 && text.length >= 12) {
    level = 'strong';
    label = 'Kuat';
  } else if (bits >= 50 && text.length >= 8) {
    level = 'fair';
    label = 'Cukup';
  }

  return { bits, level, label };
}
