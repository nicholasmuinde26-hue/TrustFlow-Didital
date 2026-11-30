import { useEffect } from 'react';
import { requireOptionalNativeModule } from 'expo';

type ScreenCaptureModule = typeof import('expo-screen-capture');

let cached: ScreenCaptureModule | null | undefined;

function getScreenCapture(): ScreenCaptureModule | null {
  if (cached !== undefined) return cached;
  // Probe first: if the native module is absent (e.g. Expo Go), evaluating
  // expo-screen-capture throws — and Metro reports that as fatal even inside
  // try/catch — so never require the package in that case.
  if (requireOptionalNativeModule('ExpoScreenCapture') == null) {
    cached = null;
    return cached;
  }
  let mod: ScreenCaptureModule | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('expo-screen-capture');
  } catch {
    mod = null;
  }
  cached = mod ?? null;
  return cached;
}

/**
 * Safe drop-in for expo-screen-capture's usePreventScreenCapture. The package
 * requireNativeModule()s at import time, which crashes binaries that don't
 * ship ExpoScreenCapture (e.g. Expo Go) — this lazy-loads it and no-ops when
 * unavailable. In dev builds (__DEV__) protection is skipped entirely so
 * developers can take screenshots and use the app-switcher preview.
 */
export function usePreventScreenCaptureSafe(key = 'default') {
  useEffect(() => {
    if (__DEV__) return;
    const mod = getScreenCapture();
    if (!mod) return;
    void mod.preventScreenCaptureAsync(key).catch(() => {});
    return () => {
      void mod.allowScreenCaptureAsync(key).catch(() => {});
    };
  }, [key]);
}
