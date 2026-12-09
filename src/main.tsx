import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ConfigMancante from './ConfigMancante.tsx';
import { configurazioneMancante } from './lib/supabase';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{configurazioneMancante ? <ConfigMancante /> : <App />}</StrictMode>
);
