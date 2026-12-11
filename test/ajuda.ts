import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Config } from '../src/config.ts';
import type { ProtheusApi } from '../src/protheus/api.ts';
import { ProtheusSimulado } from '../src/protheus/simulado.ts';
import type { EventoAuditoria } from '../src/seguranca/auditoria.ts';
import { criarServidor } from '../src/servidor.ts';

/** 10/12/2026 às 10h, horário local. Todas as datas do simulado são relativas a ela. */
export const HOJE = new Date(2026, 11, 10, 10, 0, 0);

export const configPadrao: Config = {
  modo: 'simulado',
  filiais: ['01', '02'],
  maxLinhas: 50,
  limitePorMinuto: 30,
  mascararDocumentos: true,
};

export async function conectar(opcoes: { config?: Partial<Config>; api?: ProtheusApi; agora?: () => Date } = {}) {
  const eventos: EventoAuditoria[] = [];
  const agora = opcoes.agora ?? (() => HOJE);
  const servidor = criarServidor({
    api: opcoes.api ?? new ProtheusSimulado(HOJE),
    config: { ...configPadrao, ...opcoes.config },
    auditoria: (e) => eventos.push(e),
    agora,
  });

  const [ladoCliente, ladoServidor] = InMemoryTransport.createLinkedPair();
  const cliente = new Client({ name: 'teste', version: '1.0.0' });
  await Promise.all([servidor.connect(ladoServidor), cliente.connect(ladoCliente)]);

  /** Chama a ferramenta e devolve o JSON (ou o texto do erro). */
  const chamar = async (nome: string, args: Record<string, unknown>) => {
    const r = await cliente.callTool({ name: nome, arguments: args });
    const texto = (r.content as { type: string; text: string }[])[0]!.text;
    return r.isError ? { erro: texto, dados: undefined as any } : { erro: undefined, dados: JSON.parse(texto) };
  };

  return { cliente, chamar, eventos, fechar: () => cliente.close() };
}
