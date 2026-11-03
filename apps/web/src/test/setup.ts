import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { criarEstadoMock, criarHandlers } from '../mocks/handlers';

// jsdom + MSW em paralelo pode passar de 1 s em máquinas lentas.
configure({ asyncUtilTimeout: 5000 });

export const estadoMock = criarEstadoMock();
export const server = setupServer(...criarHandlers(estadoMock));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  estadoMock.reiniciar();
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
