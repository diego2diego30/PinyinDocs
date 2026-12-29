import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { checkForUpdates } from './checkForUpdates';
import { SharedView } from './components/SharedView';
import { parseSharePath } from './shares/api';
import './styles.css';

registerSW({
  immediate: true,
  onRegisteredSW: (_url, registration) => registration && checkForUpdates(registration),
});

const sharedToken = parseSharePath(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>{sharedToken ? <SharedView token={sharedToken} /> : <App />}</StrictMode>,
);
