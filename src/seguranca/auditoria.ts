import { appendFileSync } from 'node:fs';

export type EventoAuditoria = {
  em: string;
  ferramenta: string;
  argumentos: unknown;
  resultado: 'ok' | 'recusado' | 'erro';
  duracaoMs: number;
  linhas?: number;
  motivo?: string;
};

export type Auditoria = (evento: EventoAuditoria) => void;

/**
 * Uma linha JSON por chamada. Responde "o que a IA consultou, quando e com quais filtros".
 * Nunca escreve em stdout: no transporte stdio, stdout é o canal do protocolo MCP.
 */
export function criarAuditoria(arquivo?: string): Auditoria {
  return (evento) => {
    const linha = JSON.stringify(evento) + '\n';
    if (arquivo) appendFileSync(arquivo, linha);
    else process.stderr.write(linha);
  };
}
