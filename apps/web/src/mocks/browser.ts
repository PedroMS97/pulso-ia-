import { setupWorker } from 'msw/browser';
import { criarEstadoMock, criarHandlers } from './handlers';

/** Liga o mock da API no navegador (dev ou build com VITE_MOCK=1). */
export async function iniciarMock() {
  const estado = criarEstadoMock({ persistir: true });
  const worker = setupWorker(...criarHandlers(estado, { latenciaMs: 350 }));
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true });
}
