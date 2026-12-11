import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Config } from '../config.ts';
import { ErroProtheus, type ProtheusApi } from '../protheus/api.ts';
import type { Auditoria } from '../seguranca/auditoria.ts';
import type { LimitadorDeChamadas } from '../seguranca/limite.ts';

export type Contexto = {
  api: ProtheusApi;
  config: Config;
  auditoria: Auditoria;
  limitador: LimitadorDeChamadas;
  agora: () => Date;
};

/** Recusa que o modelo pode ler e corrigir sozinho (filial errada, filtro inválido...). */
export class Recusa extends Error {}

export type Saida = { dados: unknown; linhas?: number };

// Formatos de código aceitos. Validar aqui fecha a porta para qualquer coisa estranha chegar ao ERP.
export const codFilial = z.string().regex(/^[A-Za-z0-9]{2,12}$/, 'filial inválida').describe('Código da filial, ex.: "01"');
export const codCliente = z.string().regex(/^[A-Za-z0-9]{1,6}$/, 'código de cliente inválido').describe('Código do cliente (A1_COD), ex.: "000101"');
export const codLoja = z.string().regex(/^[A-Za-z0-9]{1,2}$/, 'loja inválida').default('01').describe('Loja do cliente (A1_LOJA). Padrão "01"');
export const codProduto = z.string().regex(/^[A-Za-z0-9._-]{1,15}$/, 'código de produto inválido').describe('Código do produto (B1_COD), ex.: "EL0010"');

/**
 * Registra uma ferramenta somente leitura com limite de chamadas, auditoria
 * e tratamento de erro que não vaza detalhe técnico do ERP para o modelo.
 */
export function ferramenta<S extends z.ZodRawShape>(
  servidor: McpServer,
  ctx: Contexto,
  nome: string,
  def: { titulo: string; descricao: string; entrada: S },
  executar: (args: z.infer<z.ZodObject<S>>) => Promise<Saida>,
) {
  const tratar = async (args: z.infer<z.ZodObject<S>>): Promise<CallToolResult> => {
    const inicio = performance.now();
    const auditar = (resultado: 'ok' | 'recusado' | 'erro', extra: { linhas?: number; motivo?: string } = {}) =>
      ctx.auditoria({
        em: ctx.agora().toISOString(),
        ferramenta: nome,
        argumentos: args,
        resultado,
        duracaoMs: Math.round(performance.now() - inicio),
        ...extra,
      });

    const espera = ctx.limitador.consumir(nome);
    if (espera > 0) {
      auditar('recusado', { motivo: 'limite de chamadas' });
      return erro(`Limite de ${ctx.config.limitePorMinuto} chamadas por minuto para "${nome}" atingido. Tente de novo em ${espera}s.`);
    }

    try {
      const { dados, linhas } = await executar(args);
      auditar('ok', { linhas });
      return { content: [{ type: 'text', text: JSON.stringify(dados, null, 2) }] };
    } catch (e) {
      if (e instanceof Recusa) {
        auditar('recusado', { motivo: e.message });
        return erro(e.message);
      }
      if (e instanceof ErroProtheus) {
        auditar('erro', { motivo: e.detalhe ?? e.message });
        return erro(e.message);
      }
      auditar('erro', { motivo: e instanceof Error ? e.message : String(e) });
      return erro('Erro interno no servidor MCP ao executar a consulta.');
    }
  };

  servidor.registerTool(
    nome,
    {
      title: def.titulo,
      description: def.descricao,
      inputSchema: def.entrada,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    // O SDK infere os tipos do schema; aqui o genérico S já garante o formato.
    tratar as never,
  );
}

function erro(texto: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: texto }] };
}

/** Garante que o modelo só consulte filiais liberadas. Sem filtro = todas as permitidas. */
export function filiaisPermitidas(ctx: Contexto, pedidas?: string[]): string[] {
  const permitidas = ctx.config.filiais;
  if (!pedidas?.length) return permitidas;
  const negadas = pedidas.filter((f) => !permitidas.includes(f));
  if (negadas.length) {
    throw new Recusa(
      `Filial ${negadas.join(', ')} não está liberada para consulta via MCP. Filiais permitidas: ${permitidas.join(', ')}.`,
    );
  }
  return pedidas;
}

export function hoje(ctx: Contexto): string {
  const d = ctx.agora();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
}

export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);
}

export const arred = (n: number) => Math.round(n * 100) / 100;

const formatoReal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
/** 7249.5 -> "R$ 7.249,50" (espaço normal, não o NBSP do Intl). */
export const brl = (n: number) => formatoReal.format(n).replace(/\s/g, ' ');
