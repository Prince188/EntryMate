import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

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

// Guard PWA: register service worker only on /guard scope.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && window.location.pathname.startsWith('/guard')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw-guard.js', { scope: '/guard' }).catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
