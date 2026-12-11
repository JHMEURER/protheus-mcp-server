#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { lerConfig } from './config.ts';
import type { ProtheusApi } from './protheus/api.ts';
import { ProtheusRest } from './protheus/rest.ts';
import { ProtheusSimulado } from './protheus/simulado.ts';
import { criarAuditoria } from './seguranca/auditoria.ts';
import { criarServidor } from './servidor.ts';

// stdout é o canal do protocolo MCP: qualquer log vai para stderr.
const log = (msg: string) => process.stderr.write(`[protheus-mcp] ${msg}\n`);

try {
  const config = lerConfig();
  const api: ProtheusApi = config.rest ? new ProtheusRest(config.rest) : new ProtheusSimulado();

  const servidor = criarServidor({ api, config, auditoria: criarAuditoria(config.auditoria) });
  await servidor.connect(new StdioServerTransport());

  log(`pronto · modo ${config.modo} · filiais ${config.filiais.join(', ')} · até ${config.limitePorMinuto} chamadas/min por ferramenta`);
} catch (e) {
  log(`não iniciou: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
