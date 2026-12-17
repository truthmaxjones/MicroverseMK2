export interface FullscreenLandscapeResult {
  fullscreenEntered: boolean;
  orientationLocked: boolean;
  fullscreenSupported: boolean;
  orientationLockSupported: boolean;
  message?: string;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
};

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  return Boolean(
    doc.fullscreenEnabled ||
      doc.webkitFullscreenEnabled ||
      el.requestFullscreen ||
      el.webkitRequestFullscreen ||
      el.mozRequestFullScreen ||
      el.msRequestFullscreen
  );
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
  );
}

export function isOrientationLockSupported(): boolean {
  if (typeof screen === 'undefined') return false;
  const orientation = screen.orientation as LockableScreenOrientation | undefined;
  return typeof orientation?.lock === 'function';
}

export function isPortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

export async function requestAppFullscreen(targetEl?: HTMLElement | null): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (isFullscreenActive()) return true;

  const el = (targetEl ?? document.documentElement) as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      return isFullscreenActive();
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
      return isFullscreenActive();
    }
    if (typeof el.mozRequestFullScreen === 'function') {
      await el.mozRequestFullScreen();
      return isFullscreenActive();
    }
    if (typeof el.msRequestFullscreen === 'function') {
      await el.msRequestFullscreen();
      return isFullscreenActive();
    }
  } catch {
    return false;
  }
  return isFullscreenActive();
}

export async function exitAppFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as FullscreenDocument;
  try {
    if (isFullscreenActive()) {
      if (typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      } else if (typeof doc.mozCancelFullScreen === 'function') {
        await doc.mozCancelFullScreen();
      } else if (typeof doc.msExitFullscreen === 'function') {
        await doc.msExitFullscreen();
      }
    }
  } catch {
    // Ignore exit failures
  }
  unlockScreenOrientation();
}

export async function lockLandscapeOrientation(): Promise<boolean> {
  if (typeof screen === 'undefined') return false;
  const orientation = screen.orientation as LockableScreenOrientation | undefined;
  if (!orientation || typeof orientation.lock !== 'function') return false;

  for (const mode of ['landscape', 'landscape-primary']) {
    try {
      await orientation.lock(mode);
      return true;
    } catch {
      // Try next supported landscape orientation token
    }
  }
  return false;
}

export function unlockScreenOrientation(): void {
  if (typeof screen === 'undefined') return;
  const orientation = screen.orientation as LockableScreenOrientation | undefined;
  try {
    orientation?.unlock?.();
  } catch {
    // Ignore unlock errors on browsers that restrict orientation API
  }
}

/**
 * Must be called directly inside a user gesture (click/tap).
 * Attempts native fullscreen first (required by most mobile browsers before orientation.lock),
 * then requests native landscape orientation lock.
 */
export async function enterFullscreenLandscape(
  targetEl?: HTMLElement | null
): Promise<FullscreenLandscapeResult> {
  const fullscreenSupported = isFullscreenSupported();
  const orientationLockSupported = isOrientationLockSupported();

  const fullscreenEntered = await requestAppFullscreen(targetEl);
  const orientationLocked = await lockLandscapeOrientation();

  let message: string | undefined;
  if (fullscreenEntered && orientationLocked) {
    message = 'Fullscreen landscape locked.';
  } else if (fullscreenEntered && !orientationLocked) {
    message = isPortraitViewport()
      ? 'Fullscreen active. Rotate your device horizontally for landscape view.'
      : 'Fullscreen active. Landscape lock enforced for narrow screens.';
  } else if (!fullscreenEntered && orientationLocked) {
    message = 'Landscape locked. Browser restricted fullscreen mode.';
  } else {
    message = isPortraitViewport()
      ? 'Browser restricted native fullscreen/lock. Rotate your device horizontally to view in landscape.'
      : 'Landscape mode active. Browser restricted native fullscreen.';
  }

  return {
    fullscreenEntered,
    orientationLocked,
    fullscreenSupported,
    orientationLockSupported,
    message,
  };
}
