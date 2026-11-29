export type EcosystemAppId =
  | 'yusrb2-os'
  | 'vaultomy'
  | 'walletomy'
  | 'calctopsy'
  | 'cornell-notes'
  | 'lobotomi'
  | 'poordrops';

export type VaultEntryType =
  | 'login'
  | 'pin_card'
  | 'recovery_codes'
  | 'secret_note';

export type VaultFilterTab = 'all' | 'login' | 'pin_card' | 'recovery_note';

interface BaseVaultEntry {
  id: string;
  type: VaultEntryType;
  title: string;
  notes?: string;
  favorite?: boolean;
  createdAt: string;
  updatedAt: string;
  sourceApp?: EcosystemAppId;
}

export interface LoginEntry extends BaseVaultEntry {
  type: 'login';
  username: string;
  password: string;
  url?: string;
}

export interface PinCardEntry extends BaseVaultEntry {
  type: 'pin_card';
  issuer: string;
  cardOrAccountNumber: string;
  pin: string;
}

export interface RecoveryCodeItem {
  code: string;
  used: boolean;
}

export interface RecoveryCodesEntry extends BaseVaultEntry {
  type: 'recovery_codes';
  service: string;
  codes: RecoveryCodeItem[];
}

export interface SecretNoteEntry extends BaseVaultEntry {
  type: 'secret_note';
  content: string;
  quarantinedFrom?: EcosystemAppId;
}

export type VaultEntry =
  | LoginEntry
  | PinCardEntry
  | RecoveryCodesEntry
  | SecretNoteEntry;

export interface VaultPayload {
  schemaVersion: 1;
  createdAt: string;
  updatedAt: string;
  lastBackupAt: string | null;
  entries: VaultEntry[];
}

export interface EncryptedVaultEnvelope {
  format: 'vaultomy-enc-v1';
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-GCM-256';
  salt: string;
  iv: string;
  ciphertext: string;
  updatedAt: string;
  entryCount: number;
}

export interface VaultomyPublicMeta {
  protocol: 'yusrb2-bridge-v1';
  app: 'vaultomy';
  status: 'uninitialized' | 'locked' | 'unlocked';
  entryCount: number;
  lastBackupAt: string | null;
  updatedAt: string | null;
}

export type BridgeAction =
  | 'save_pin_card'
  | 'quarantine_note'
  | 'transfer_backup'
  | 'open_app';

export interface BridgePacketV1 {
  protocol: 'yusrb2-bridge-v1';
  source: EcosystemAppId;
  target: EcosystemAppId;
  action: BridgeAction;
  createdAt: string;
  data: Record<string, unknown>;
}

export interface PendingBridgeHandoff {
  source: EcosystemAppId;
  entryType: 'pin_card' | 'secret_note';
  prefillTitle: string;
  prefillIssuer?: string;
  prefillAccount?: string;
  prefillPin?: string;
  prefillContent?: string;
  prefillNotes?: string;
  receivedAt: string;
}
