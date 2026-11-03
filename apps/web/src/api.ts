import type { Periodo } from '@pulso/shared';

/** Base da API vista pelo navegador. Cookies de sessão vão com `credentials: 'include'`. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const PERIODOS: Periodo[] = ['hoje', '7d', 'mes'];
