import type { EncryptedVaultEnvelope, VaultPayload } from '../types/vault';

export const PBKDF2_ITERATIONS = 310_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;

export type VaultCryptoErrorCode =
  | 'INVALID_PASSPHRASE'
  | 'CORRUPTED_ENVELOPE'
  | 'SESSION_LOCKED'
  | 'CRYPTO_UNAVAILABLE';

export class VaultCryptoError extends Error {
  readonly code: VaultCryptoErrorCode;

  constructor(code: VaultCryptoErrorCode, message: string) {
    super(message);
    this.name = 'VaultCryptoError';
    this.code = code;
  }
}

export interface VaultCryptoSession {
  key: CryptoKey | null;
  salt: Uint8Array;
  iterations: number;
  locked: boolean;
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new VaultCryptoError(
      'CRYPTO_UNAVAILABLE',
      'Web Crypto API tidak tersedia di lingkungan ini.'
    );
  }
  return subtle;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  if (!passphrase || passphrase.length < 1) {
    throw new VaultCryptoError(
      'INVALID_PASSPHRASE',
      'Master passphrase tidak boleh kosong.'
    );
  }

  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const passphraseBytes = encoder.encode(passphrase);

  try {
    const keyMaterial = await subtle.importKey(
      'raw',
      toArrayBuffer(passphraseBytes),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return await subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: toArrayBuffer(salt),
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    passphraseBytes.fill(0);
  }
}

export function isValidEncryptedEnvelope(
  value: unknown
): value is EncryptedVaultEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.format === 'vaultomy-enc-v1' &&
    candidate.version === 1 &&
    candidate.kdf === 'PBKDF2-SHA256' &&
    typeof candidate.iterations === 'number' &&
    candidate.iterations >= 100_000 &&
    candidate.cipher === 'AES-GCM-256' &&
    typeof candidate.salt === 'string' &&
    typeof candidate.iv === 'string' &&
    typeof candidate.ciphertext === 'string' &&
    typeof candidate.updatedAt === 'string' &&
    typeof candidate.entryCount === 'number'
  );
}

export function createEmptyVaultPayload(): VaultPayload {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    lastBackupAt: null,
    entries: [],
  };
}

export async function createVaultSession(
  passphrase: string
): Promise<VaultCryptoSession> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const key = await deriveAesGcmKey(passphrase, salt, PBKDF2_ITERATIONS);
  return {
    key,
    salt,
    iterations: PBKDF2_ITERATIONS,
    locked: false,
  };
}

export async function encryptVault(
  session: VaultCryptoSession,
  payload: VaultPayload
): Promise<EncryptedVaultEnvelope> {
  if (session.locked || !session.key) {
    throw new VaultCryptoError(
      'SESSION_LOCKED',
      'Sesi brankas sudah terkunci. Buka kunci ulang untuk menyimpan.'
    );
  }

  const subtle = getSubtleCrypto();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encoder = new TextEncoder();
  const serialized = JSON.stringify(payload);
  const plaintextBytes = encoder.encode(serialized);

  try {
    const encryptedBuffer = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
      },
      session.key,
      toArrayBuffer(plaintextBytes)
    );

    return {
      format: 'vaultomy-enc-v1',
      version: 1,
      kdf: 'PBKDF2-SHA256',
      iterations: session.iterations,
      cipher: 'AES-GCM-256',
      salt: bytesToBase64(session.salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
      updatedAt: payload.updatedAt,
      entryCount: payload.entries.length,
    };
  } finally {
    plaintextBytes.fill(0);
  }
}

export async function decryptVault(
  passphrase: string,
  envelope: EncryptedVaultEnvelope
): Promise<{ session: VaultCryptoSession; payload: VaultPayload }> {
  if (!isValidEncryptedEnvelope(envelope)) {
    throw new VaultCryptoError(
      'CORRUPTED_ENVELOPE',
      'Format berkas brankas tidak valid atau rusak.'
    );
  }

  const subtle = getSubtleCrypto();
  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;

  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new VaultCryptoError(
      'CORRUPTED_ENVELOPE',
      'Data Base64 brankas rusak.'
    );
  }

  const key = await deriveAesGcmKey(passphrase, salt, envelope.iterations);
  let plaintextBytes: Uint8Array | null = null;

  try {
    const decryptedBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
      },
      key,
      toArrayBuffer(ciphertext)
    );

    plaintextBytes = new Uint8Array(decryptedBuffer);
    const decoded = new TextDecoder().decode(plaintextBytes);
    const parsed = JSON.parse(decoded) as VaultPayload;

    if (
      !parsed ||
      parsed.schemaVersion !== 1 ||
      !Array.isArray(parsed.entries)
    ) {
      throw new VaultCryptoError(
        'CORRUPTED_ENVELOPE',
        'Struktur isi brankas tidak dikenali.'
      );
    }

    return {
      session: {
        key,
        salt,
        iterations: envelope.iterations,
        locked: false,
      },
      payload: parsed,
    };
  } catch (error) {
    if (error instanceof VaultCryptoError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'OperationError') {
      throw new VaultCryptoError(
        'INVALID_PASSPHRASE',
        'Master passphrase salah atau data telah dimodifikasi.'
      );
    }
    throw new VaultCryptoError(
      'CORRUPTED_ENVELOPE',
      'Gagal mendekripsi brankas.'
    );
  } finally {
    if (plaintextBytes) {
      plaintextBytes.fill(0);
    }
  }
}

export function destroySession(session: VaultCryptoSession | null): void {
  if (!session) return;
  session.salt.fill(0);
  session.key = null;
  session.locked = true;
}
