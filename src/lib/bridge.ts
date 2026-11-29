import LZString from 'lz-string';
import type {
  BridgePacketV1,
  EcosystemAppId,
  EncryptedVaultEnvelope,
  PendingBridgeHandoff,
} from '../types/vault';
import { isValidEncryptedEnvelope } from './crypto';
import { loadEncryptedEnvelope, readPublicMeta, writePublicMeta } from './storage';

export const BRIDGE_PROTOCOL = 'yusrb2-bridge-v1' as const;
const MAX_URL_BRIDGE_LENGTH = 6000;

export const ECOSYSTEM_URLS: Record<EcosystemAppId, string> = {
  'yusrb2-os': 'https://yusrb2-os.pages.dev',
  vaultomy: 'https://vaultomy.pages.dev',
  walletomy: 'https://walletomy.pages.dev',
  calctopsy: 'https://calctopsy.pages.dev',
  'cornell-notes': 'https://cornelieu.pages.dev',
  lobotomi: 'https://lobotomi.pages.dev',
  poordrops: 'https://poordrops.pages.dev',
};

const VALID_APPS = new Set<EcosystemAppId>([
  'yusrb2-os',
  'vaultomy',
  'walletomy',
  'calctopsy',
  'cornell-notes',
  'lobotomi',
  'poordrops',
]);

export function normalizeAppId(value: string | null | undefined): EcosystemAppId | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase() as EcosystemAppId;
  return VALID_APPS.has(normalized) ? normalized : null;
}

export function encodeBridgePacket(packet: BridgePacketV1): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(packet));
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function extractBridgeTokenFromText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('bridge=')) {
    try {
      const url = new URL(trimmed);
      const fromQuery = url.searchParams.get('bridge');
      if (fromQuery) return fromQuery;
      const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
      for (const seg of hash.split('&')) {
        if (seg.startsWith('bridge=')) {
          return seg.slice('bridge='.length).trim();
        }
      }
    } catch {
      const idx = trimmed.indexOf('bridge=');
      if (idx >= 0) {
        return trimmed.slice(idx + 'bridge='.length).split('&')[0]?.trim() ?? '';
      }
    }
  }
  return trimmed;
}

export function decodeBridgePacket(
  encoded: string,
  fallbackSource?: EcosystemAppId
): PendingBridgeHandoff | null {
  const token = extractBridgeTokenFromText(encoded);
  if (!token) return null;

  let jsonText: string | null = null;
  try {
    jsonText = LZString.decompressFromEncodedURIComponent(token);
  } catch {
    jsonText = null;
  }

  if (!jsonText && token.startsWith('{')) {
    jsonText = token;
  }
  if (!jsonText) return null;

  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const packetSource =
      normalizeAppId(asString(parsed.source)) ?? fallbackSource ?? 'yusrb2-os';

    const hasWrappedData =
      (parsed.protocol === BRIDGE_PROTOCOL || parsed.v === 1) &&
      parsed.data &&
      typeof parsed.data === 'object';

    const payloadObj = hasWrappedData
      ? (parsed.data as Record<string, unknown>)
      : parsed;

    const action = asString(parsed.action) || asString(parsed.kind);
    const isWalletomy =
      packetSource === 'walletomy' ||
      action === 'save_pin_card' ||
      Boolean(payloadObj.pin || payloadObj.cardNumber || payloadObj.accountNumber);

    if (isWalletomy) {
      const issuer = asString(payloadObj.issuer) || asString(payloadObj.bank);
      const account =
        asString(payloadObj.cardOrAccountNumber) ||
        asString(payloadObj.cardNumber) ||
        asString(payloadObj.accountNumber);
      const pin = asString(payloadObj.pin);
      const title =
        asString(payloadObj.title) ||
        (issuer ? `PIN ${issuer}` : 'PIN Kartu Walletomy');

      return {
        source: packetSource === 'yusrb2-os' ? 'walletomy' : packetSource,
        entryType: 'pin_card',
        prefillTitle: title,
        prefillIssuer: issuer,
        prefillAccount: account,
        prefillPin: pin,
        prefillNotes: asString(payloadObj.notes) || 'Dikirim dari Walletomy',
        receivedAt: new Date().toISOString(),
      };
    }

    const itemsText = Array.isArray(payloadObj.items)
      ? payloadObj.items.filter((x): x is string => typeof x === 'string').join('\n')
      : '';
    const content =
      asString(payloadObj.content) ||
      asString(payloadObj.text) ||
      itemsText ||
      asString(payloadObj.note) ||
      asString(payloadObj.secret);

    if (!content) return null;

    const noteSource =
      packetSource === 'lobotomi' || packetSource === 'cornell-notes'
        ? packetSource
        : fallbackSource ?? packetSource;

    const defaultTitle =
      noteSource === 'lobotomi'
        ? 'Karantina Pikiran (Lobotomi)'
        : noteSource === 'cornell-notes'
          ? 'Karantina Catatan (Cornell Notes)'
          : 'Catatan Rahasia';

    return {
      source: noteSource,
      entryType: 'secret_note',
      prefillTitle: asString(payloadObj.title) || defaultTitle,
      prefillContent: content,
      prefillNotes:
        asString(payloadObj.notes) || `Dikarantina dari ${noteSource}`,
      receivedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function captureIncomingBridgeFromUrl(urlStr?: string): {
  handoff: PendingBridgeHandoff | null;
  fromApp: EcosystemAppId | null;
} {
  if (typeof window === 'undefined' && !urlStr) {
    return { handoff: null, fromApp: null };
  }

  const rawUrl = urlStr ?? window.location.href;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return { handoff: null, fromApp: null };
  }

  const params = parsedUrl.searchParams;
  const fromApp =
    normalizeAppId(params.get('source')) ?? normalizeAppId(params.get('from'));
  let bridgeParam = params.get('bridge');

  const rawHash = parsedUrl.hash.startsWith('#')
    ? parsedUrl.hash.slice(1)
    : parsedUrl.hash;
  let hashHadBridge = false;
  if (!bridgeParam && rawHash) {
    for (const seg of rawHash.split('&')) {
      if (seg.startsWith('bridge=')) {
        bridgeParam = seg.slice('bridge='.length).trim();
        hashHadBridge = true;
        break;
      }
    }
  }

  let handoff: PendingBridgeHandoff | null = null;
  if (bridgeParam) {
    handoff = decodeBridgePacket(bridgeParam, fromApp ?? undefined);
  }

  // Strip sensitive bridge payload from browser URL/hash immediately
  if (!urlStr && typeof window !== 'undefined' && (bridgeParam || params.has('source') || hashHadBridge)) {
    params.delete('bridge');
    params.delete('source');
    const cleanQuery = params.toString();
    const cleanHash = hashHadBridge ? '' : window.location.hash;
    const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${cleanHash}`;
    window.history.replaceState({}, document.title, cleanUrl);
  }

  return { handoff, fromApp };
}

export function buildPoorDropsTransferUrl(envelope: EncryptedVaultEnvelope): {
  url: string;
  tooLargeForUrl: boolean;
  compressedPacket: string;
  filename: string;
} {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `vaultomy-backup-${dateStamp}.vaultomy`;

  // Zero plaintext leak: transfer packet contains ONLY the AES-GCM encrypted envelope
  // Uses yusrb2-os / PoorDrops compatible #bridge= payload structure
  const packet = {
    v: 1,
    protocol: BRIDGE_PROTOCOL,
    source: 'vaultomy',
    target: 'poordrops',
    kind: 'transfer-text',
    action: 'transfer_backup',
    ts: Date.now(),
    data: {
      title: filename,
      text: JSON.stringify(envelope),
      filename,
      envelope,
    },
  };

  const compressedPacket = LZString.compressToEncodedURIComponent(JSON.stringify(packet));
  const url = `${ECOSYSTEM_URLS.poordrops}/#bridge=${compressedPacket}`;

  return {
    url,
    tooLargeForUrl: url.length > MAX_URL_BRIDGE_LENGTH,
    compressedPacket,
    filename,
  };
}

export function parseIncomingBackupOrBridge(
  rawInput: string
): EncryptedVaultEnvelope | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1. Direct JSON (.vaultomy file or BridgePacket JSON)
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (isValidEncryptedEnvelope(parsed)) {
        return parsed;
      }
      if (
        (parsed.protocol === BRIDGE_PROTOCOL || parsed.v === 1) &&
        parsed.data &&
        typeof parsed.data === 'object'
      ) {
        const dataObj = parsed.data as Record<string, unknown>;
        if (isValidEncryptedEnvelope(dataObj.envelope)) {
          return dataObj.envelope;
        }
        if (typeof dataObj.text === 'string' && dataObj.text.trim().startsWith('{')) {
          const innerText = JSON.parse(dataObj.text) as unknown;
          if (isValidEncryptedEnvelope(innerText)) {
            return innerText;
          }
        }
      }
    } catch {
      return null;
    }
  }

  // 2. LZ-String compressed packet (from PoorDrops #bridge= or ?bridge= URL)
  try {
    const token = extractBridgeTokenFromText(trimmed);
    const decompressed = LZString.decompressFromEncodedURIComponent(token);
    if (!decompressed) return null;
    const parsed = JSON.parse(decompressed) as Record<string, unknown>;
    if (isValidEncryptedEnvelope(parsed)) {
      return parsed;
    }
    if (
      (parsed.protocol === BRIDGE_PROTOCOL || parsed.v === 1) &&
      parsed.data &&
      typeof parsed.data === 'object'
    ) {
      const dataObj = parsed.data as Record<string, unknown>;
      if (isValidEncryptedEnvelope(dataObj.envelope)) {
        return dataObj.envelope;
      }
      if (typeof dataObj.text === 'string' && dataObj.text.trim().startsWith('{')) {
        const innerText = JSON.parse(dataObj.text) as unknown;
        if (isValidEncryptedEnvelope(innerText)) {
          return innerText;
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function syncPublicMetaToOs(
  status: 'uninitialized' | 'locked' | 'unlocked',
  entryCount: number,
  lastBackupAt: string | null
): void {
  const existing = loadEncryptedEnvelope();
  const prevMeta = readPublicMeta();
  writePublicMeta({
    protocol: BRIDGE_PROTOCOL,
    app: 'vaultomy',
    status,
    entryCount,
    lastBackupAt: lastBackupAt ?? prevMeta.lastBackupAt,
    updatedAt: existing?.updatedAt ?? prevMeta.updatedAt,
  });
}
