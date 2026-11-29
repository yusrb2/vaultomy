interface CapacitorPluginMap {
  App?: {
    addListener: (
      event: string,
      cb: (data: Record<string, unknown>) => void
    ) => Promise<{ remove: () => Promise<void> }>;
  };
  Clipboard?: {
    write: (options: { string: string }) => Promise<void>;
  };
  Haptics?: {
    impact: (options: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
    notification: (options: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
  };
  Filesystem?: {
    writeFile: (options: {
      path: string;
      data: string;
      directory: string;
      encoding: string;
    }) => Promise<{ uri: string }>;
  };
  Share?: {
    share: (options: {
      title?: string;
      text?: string;
      url?: string;
      files?: string[];
      dialogTitle?: string;
    }) => Promise<void>;
  };
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: CapacitorPluginMap;
}

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap ?? null;
}

export function isNativeAndroid(): boolean {
  const cap = getCapacitor();
  return Boolean(cap?.isNativePlatform?.());
}

export async function writeClipboard(text: string): Promise<boolean> {
  const cap = getCapacitor();
  if (cap?.isNativePlatform?.() && cap.Plugins?.Clipboard) {
    try {
      await cap.Plugins.Clipboard.write({ string: text });
      return true;
    } catch {
      // Fallback to browser API below
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to textarea execCommand below
    }
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(textarea);
    return ok;
  }

  return false;
}

export async function clearClipboard(): Promise<void> {
  const cap = getCapacitor();
  if (cap?.isNativePlatform?.() && cap.Plugins?.Clipboard) {
    try {
      await cap.Plugins.Clipboard.write({ string: '' });
      return;
    } catch {
      // Fallback below
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText('');
    } catch {
      // Ignore if document is unfocused
    }
  }
}

export async function triggerHaptic(
  type: 'light' | 'medium' | 'success' | 'warning'
): Promise<void> {
  const cap = getCapacitor();
  if (cap?.isNativePlatform?.() && cap.Plugins?.Haptics) {
    try {
      if (type === 'success') {
        await cap.Plugins.Haptics.notification({ type: 'SUCCESS' });
      } else if (type === 'warning') {
        await cap.Plugins.Haptics.notification({ type: 'WARNING' });
      } else if (type === 'medium') {
        await cap.Plugins.Haptics.impact({ style: 'MEDIUM' });
      } else {
        await cap.Plugins.Haptics.impact({ style: 'LIGHT' });
      }
      return;
    } catch {
      // Fallback to vibrate
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const pattern =
      type === 'warning' ? [25, 40, 25] : type === 'success' ? [18, 25, 18] : 14;
    navigator.vibrate(pattern);
  }
}

export async function shareOrDownloadBackup(
  filename: string,
  content: string
): Promise<'shared' | 'downloaded'> {
  const cap = getCapacitor();
  if (
    cap?.isNativePlatform?.() &&
    cap.Plugins?.Filesystem &&
    cap.Plugins?.Share
  ) {
    try {
      const result = await cap.Plugins.Filesystem.writeFile({
        path: filename,
        data: content,
        directory: 'CACHE',
        encoding: 'utf8',
      });
      await cap.Plugins.Share.share({
        title: filename,
        text: 'Cadangan terenkripsi Vaultomy (.vaultomy)',
        url: result.uri,
        dialogTitle: 'Bagikan Cadangan Vaultomy',
      });
      return 'shared';
    } catch {
      // Fallback to web download
    }
  }

  const file = new File([content], filename, { type: 'application/json' });
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: filename,
        text: 'Cadangan terenkripsi Vaultomy (AES-GCM 256)',
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

export function onAppBackground(callback: () => void): () => void {
  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      callback();
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);

  let removeCapListener: (() => Promise<void>) | null = null;
  const cap = getCapacitor();
  if (cap?.isNativePlatform?.() && cap.Plugins?.App) {
    void cap.Plugins.App.addListener('appStateChange', (state) => {
      if (state && state.isActive === false) {
        callback();
      }
    }).then((handle) => {
      removeCapListener = handle.remove;
    });
  }

  return () => {
    document.removeEventListener('visibilitychange', handleVisibility);
    if (removeCapListener) {
      void removeCapListener();
    }
  };
}

export function onDeepLinkOpen(callback: (url: string) => void): () => void {
  let removeCapListener: (() => Promise<void>) | null = null;
  const cap = getCapacitor();
  if (cap?.isNativePlatform?.() && cap.Plugins?.App) {
    void cap.Plugins.App.addListener('appUrlOpen', (data) => {
      if (typeof data?.url === 'string' && data.url.length > 0) {
        callback(data.url);
      }
    }).then((handle) => {
      removeCapListener = handle.remove;
    });
  }

  return () => {
    if (removeCapListener) {
      void removeCapListener();
    }
  };
}
