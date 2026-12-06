import './utils/apiConfig.js';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css'; // Or your global css path

// Auto-hide scrollbars when idle; reveal smoothly only while actively scrolling
if (typeof document !== 'undefined') {
  const scrollTimers = new WeakMap();
  document.addEventListener(
    'scroll',
    (event) => {
      const target = event.target === document ? document.documentElement : event.target;
      if (!target || !target.classList) return;
      target.classList.add('is-scrolling');
      const prevTimer = scrollTimers.get(target);
      if (prevTimer) clearTimeout(prevTimer);
      const nextTimer = setTimeout(() => {
        target.classList.remove('is-scrolling');
        scrollTimers.delete(target);
      }, 700);
      scrollTimers.set(target, nextTimer);
    },
    { capture: true, passive: true }
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);