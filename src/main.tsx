import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './styles/index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { startAnalyticsIfConsented } from './services/analytics';

startAnalyticsIfConsented();
import { startCrashlytics } from './services/crashlytics';

startCrashlytics();

const container = document.getElementById('root');
if (!container) throw new Error('Root element not found');

createRoot(container).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
