import { z } from 'zod';

const lista = z
  .string()
  .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));

const booleano = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  PROTHEUS_MODO: z.enum(['simulado', 'rest']).default('simulado'),
  PROTHEUS_URL: z.url().optional(),
  PROTHEUS_USUARIO: z.string().optional(),
  PROTHEUS_SENHA: z.string().optional(),
  PROTHEUS_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),

  /** Filiais que o assistente pode consultar. Qualquer outra é recusada antes de chegar no ERP. */
  MCP_FILIAIS: lista.default(['01', '02']),
  /** Teto de linhas devolvidas por consulta, para não despejar uma tabela inteira no contexto do modelo. */
  MCP_MAX_LINHAS: z.coerce.number().int().min(1).max(500).default(50),
  /** Chamadas por ferramenta por minuto. Um agente em loop não derruba o AppServer. */
  MCP_LIMITE_POR_MINUTO: z.coerce.number().int().min(1).default(30),
  /** Mascara CNPJ/CPF antes de entregar ao modelo. */
  MCP_MASCARAR_DOCUMENTOS: booleano.default(true),
  /** Arquivo JSONL de auditoria. Vazio = stderr. */
  MCP_AUDITORIA: z.string().optional(),
});

export type Config = {
  modo: 'simulado' | 'rest';
  rest?: { url: string; usuario: string; senha: string; timeoutMs: number };
  filiais: string[];
  maxLinhas: number;
  limitePorMinuto: number;
  mascararDocumentos: boolean;
  auditoria?: string;
};

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = schema.parse(env);

  if (e.PROTHEUS_MODO === 'rest' && (!e.PROTHEUS_URL || !e.PROTHEUS_USUARIO || !e.PROTHEUS_SENHA)) {
    throw new Error('Modo rest exige PROTHEUS_URL, PROTHEUS_USUARIO e PROTHEUS_SENHA.');
  }

  return {
    modo: e.PROTHEUS_MODO,
    rest:
      e.PROTHEUS_MODO === 'rest'
        ? {
            url: e.PROTHEUS_URL!.replace(/\/+$/, ''),
            usuario: e.PROTHEUS_USUARIO!,
            senha: e.PROTHEUS_SENHA!,
            timeoutMs: e.PROTHEUS_TIMEOUT_MS,
          }
        : undefined,
    filiais: e.MCP_FILIAIS,
    maxLinhas: e.MCP_MAX_LINHAS,
    limitePorMinuto: e.MCP_LIMITE_POR_MINUTO,
    mascararDocumentos: e.MCP_MASCARAR_DOCUMENTOS,
    auditoria: e.MCP_AUDITORIA || undefined,
  };
}
