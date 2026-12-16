import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor configuration for KhumsYar P1-A synthetic Android preview shell.
 *
 * Guardrails:
 * - Uses local bundled web assets (`dist/web`) with NO remote `server.url`
 *   so the installed Android app runs completely offline.
 * - `appId` is an experimental synthetic identifier until owner finalizes O05.
 */
const config: CapacitorConfig = {
  appId: 'org.afaqtahavol.khumsyar.p1a.synthetic',
  appName: 'خمس‌یار (آزمایشی مصنوعی)',
  webDir: 'dist/web',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
