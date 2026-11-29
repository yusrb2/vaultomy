import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Clipboard } from '@capacitor/clipboard';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}

export async function initNativeStatusBar(
  theme: 'light' | 'dark' = 'light'
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setBackgroundColor({
      color: theme === 'dark' ? '#161412' : '#F8F5EE',
    });
    await StatusBar.setStyle({
      style: theme === 'dark' ? Style.Dark : Style.Light,
    });
  } catch {
    // Ignore on platforms where StatusBar customization is unsupported
  }
}

export async function writeClipboard(text: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Clipboard.write({ string: text });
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
  if (Capacitor.isNativePlatform()) {
    try {
      await Clipboard.write({ string: '' });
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
  if (Capacitor.isNativePlatform()) {
    try {
      if (type === 'success') {
        await Haptics.notification({ type: NotificationType.Success });
      } else if (type === 'warning') {
        await Haptics.notification({ type: NotificationType.Warning });
      } else if (type === 'medium') {
        await Haptics.impact({ style: ImpactStyle.Medium });
      } else {
        await Haptics.impact({ style: ImpactStyle.Light });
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
  if (Capacitor.isNativePlatform()) {
    try {
      const result = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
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
  if (Capacitor.isNativePlatform()) {
    void App.addListener('appStateChange', (state) => {
      if (!state.isActive) {
        callback();
      }
    }).then((handle) => {
      removeCapListener = () => handle.remove();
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
  if (Capacitor.isNativePlatform()) {
    void App.addListener('appUrlOpen', (event) => {
      if (event.url) {
        callback(event.url);
      }
    }).then((handle) => {
      removeCapListener = () => handle.remove();
    });
  }

  return () => {
    if (removeCapListener) {
      void removeCapListener();
    }
  };
}
