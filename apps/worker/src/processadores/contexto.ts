import type { FallbackLlm } from '@pulso/shared';
import type { Repositorio } from '../dados/tipos.js';
import type { Log } from '../log.js';
import type { Mensageiro } from '../whatsapp/mensageiro.js';

/** Dependências dos processadores (injetadas; os testes usam memória e relógio falso). */
export interface Contexto {
  repo: Repositorio;
  mensageiro: Mensageiro;
  agora: () => Date;
  /** URL pública do painel (WEB_URL). */
  webUrl: string;
  /** Sem fallback, mensagens que as regras não entendem viram ajuda. */
  fallbackLlm?: FallbackLlm;
  log: Log;
}
