const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

let loaderPromise = null;

/**
 * Dynamically load the Cashfree JS v3 SDK once and return a configured
 * Cashfree instance for the given mode ('sandbox' | 'production').
 */
export function loadCashfree(mode = 'sandbox') {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Cashfree checkout is only available in the browser'));
  }
  const resolvedMode = mode === 'production' ? 'production' : 'sandbox';
  const init = () => window.Cashfree({ mode: resolvedMode });
  if (window.Cashfree) return Promise.resolve(init());

  if (!loaderPromise) {
    loaderPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = CASHFREE_SDK_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loaderPromise = null;
        script.remove();
        reject(new Error('Failed to load Cashfree checkout SDK'));
      };
      document.head.appendChild(script);
    });
  }
  return loaderPromise.then(() => {
    if (!window.Cashfree) throw new Error('Cashfree checkout SDK unavailable');
    return init();
  });
}
