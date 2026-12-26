let sentryInitialized = false;
let sentryMod = null;

export function initCrashReporter() {
  if (sentryInitialized || typeof window === 'undefined') return;
  sentryInitialized = true;

  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (dsn) {
    import('@sentry/react')
      .then((Sentry) => {
        Sentry.init({
          dsn,
          environment: import.meta.env.MODE || 'production',
          tracesSampleRate: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE || 0.1),
        });
        sentryMod = Sentry;
      })
      .catch(() => {});
  }

  window.addEventListener('error', (event) => {
    if (event?.error) reportCrash(event.error, { source: 'window.onerror' });
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (event?.reason) reportCrash(event.reason, { source: 'unhandledrejection' });
  });
}

export function reportCrash(error, context = {}) {
  try {
    if (sentryMod) {
      sentryMod.withScope((scope) => {
        Object.entries(context || {}).forEach(([k, v]) => scope.setExtra(k, v));
        sentryMod.captureException(error instanceof Error ? error : new Error(String(error)));
      });
    } else if (import.meta.env.DEV) {
      console.error('[EntryMate crashReporter]', error, context);
    }
  } catch {}
}
