import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    updateSW(true);
  },
  onRegisteredSW(_swUrl, registration) {
    if (registration) {
      setInterval(() => {
        registration.update().catch(() => {});
      }, 5 * 60 * 1000);
    }
  },
});

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  let hasReloadedForNewSW = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hasReloadedForNewSW) return;
    hasReloadedForNewSW = true;
    window.location.reload();
  });
}

createRoot(document.getElementById('root')!).render(<App />);

