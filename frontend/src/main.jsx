import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { initCrashReporter } from './utils/crashReporter';

initCrashReporter();

// Multi-page build: each section also has its own HTML entry point
// (e.g. /pricing.html, /login.html, /app.html). Normalise the .html
// pathname to the clean route path expected by React Router.
(function normalizeMpaPath() {
  const { pathname, search, hash } = window.location;
  if (/\.html$/i.test(pathname)) {
    let clean = pathname.replace(/\.html$/i, '');
    if (clean === '/index' || clean === '') clean = '/';
    window.history.replaceState({}, '', clean + search + hash);
  }
})();

// Register PWA service workers for instant repeat loads (Guard scope + root web app).
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (window.location.pathname.startsWith('/guard')) {
      navigator.serviceWorker.register('/sw-guard.js', { scope: '/guard' }).catch(() => {});
    } else {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
