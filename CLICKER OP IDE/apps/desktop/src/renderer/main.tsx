import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles/global.css';
import './components/ErrorBoundary.css';

// Last-resort handlers so an unhandled rejection or uncaught error surfaces
// in the toast layer instead of black-screening the renderer (PRD §"BLACK
// SCREEN / APP FREEZE"). The ErrorBoundary covers React render crashes; these
// catch async failures that escape promise chains and global event listeners.
window.addEventListener('error', (event) => {
  // eslint-disable-next-line no-console
  console.error('[window.error]', event.error ?? event.message);
  try {
    window.clicker?.telemetry?.track('renderer.windowError', {
      message: String(event.message).slice(0, 200),
    });
  } catch {
    /* ignore */
  }
});
window.addEventListener('unhandledrejection', (event) => {
  // eslint-disable-next-line no-console
  console.error('[unhandledrejection]', event.reason);
  try {
    const message =
      event.reason instanceof Error ? event.reason.message : String(event.reason);
    window.clicker?.telemetry?.track('renderer.unhandledRejection', {
      message: message.slice(0, 200),
    });
  } catch {
    /* ignore */
  }
  // Prevent default so devtools doesn't flag a fatal — the app stays alive.
  event.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scope="App">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
