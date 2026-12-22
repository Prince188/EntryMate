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

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
