import type {
  EncryptedVaultEnvelope,
  VaultomyPublicMeta,
} from '../types/vault';
import { isValidEncryptedEnvelope } from './crypto';

export const VAULT_STORAGE_KEY = 'vaultomy_encrypted_vault_v1';
export const PUBLIC_META_KEY = 'yusrb2_vaultomy_meta';

export function hasStoredVault(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(VAULT_STORAGE_KEY) !== null;
}

export function loadEncryptedEnvelope(): EncryptedVaultEnvelope | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(VAULT_STORAGE_KEY);
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    return isValidEncryptedEnvelope(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveEncryptedEnvelope(envelope: EncryptedVaultEnvelope): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
}

export function clearStoredVault(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(VAULT_STORAGE_KEY);
}

export function writePublicMeta(meta: VaultomyPublicMeta): void {
  if (typeof localStorage === 'undefined') return;
  // Strictly non-sensitive status metadata only (zero plaintext leak)
  const safeMeta: VaultomyPublicMeta = {
    protocol: 'yusrb2-bridge-v1',
    app: 'vaultomy',
    status: meta.status,
    entryCount: meta.entryCount,
    lastBackupAt: meta.lastBackupAt,
    updatedAt: meta.updatedAt,
  };
  localStorage.setItem(PUBLIC_META_KEY, JSON.stringify(safeMeta));
}

export function readPublicMeta(): VaultomyPublicMeta {
  const defaultMeta: VaultomyPublicMeta = {
    protocol: 'yusrb2-bridge-v1',
    app: 'vaultomy',
    status: hasStoredVault() ? 'locked' : 'uninitialized',
    entryCount: 0,
    lastBackupAt: null,
    updatedAt: null,
  };

  if (typeof localStorage === 'undefined') return defaultMeta;
  const raw = localStorage.getItem(PUBLIC_META_KEY);
  if (!raw) return defaultMeta;

  try {
    const parsed = JSON.parse(raw) as Partial<VaultomyPublicMeta>;
    return {
      protocol: 'yusrb2-bridge-v1',
      app: 'vaultomy',
      status:
        parsed.status === 'unlocked' ||
        parsed.status === 'locked' ||
        parsed.status === 'uninitialized'
          ? parsed.status
          : defaultMeta.status,
      entryCount: typeof parsed.entryCount === 'number' ? parsed.entryCount : 0,
      lastBackupAt:
        typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return defaultMeta;
  }
}
