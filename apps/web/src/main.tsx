import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

async function iniciar() {
  // Só com VITE_MOCK=1 (dev ou build). Sem a variável o bloco é removido do bundle.
  if (import.meta.env.VITE_MOCK === '1') {
    const { iniciarMock } = await import('./mocks/browser');
    await iniciarMock();
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void iniciar();
