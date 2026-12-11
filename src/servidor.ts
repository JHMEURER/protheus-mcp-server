import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Config } from './config.ts';
import type { Contexto } from './ferramentas/base.ts';
import { codCliente, codFilial } from './ferramentas/base.ts';
import { registrarClientes } from './ferramentas/clientes.ts';
import { registrarEstoque } from './ferramentas/estoque.ts';
import { registrarPedidos } from './ferramentas/pedidos.ts';
import type { ProtheusApi } from './protheus/api.ts';
import type { Auditoria } from './seguranca/auditoria.ts';
import { LimitadorDeChamadas } from './seguranca/limite.ts';

const INSTRUCOES = `Servidor de consulta ao ERP TOTVS Protheus, somente leitura.
Valores em reais (BRL), datas no formato AAAA-MM-DD e quantidades na unidade do produto.
Os campos calculados (disponível, dias de atraso, crédito livre, diagnóstico) já vêm prontos: use-os em vez de refazer as contas.
Se uma ferramenta recusar a consulta (filial não liberada, limite de chamadas), explique ao usuário em vez de tentar contornar.
Nunca invente códigos de produto, cliente ou pedido: procure com buscar_produtos ou listar_pedidos.
Para entender status e campos, leia o recurso protheus://glossario.`;

const GLOSSARIO = `# Glossário do servidor MCP Protheus

## Status de pedido de venda
| Status | Significado no Protheus |
|---|---|
| EM_ABERTO | Pedido incluído (SC5/SC6), ainda não liberado (MATA440) |
| BLOQUEADO_CREDITO | Liberado, mas a SC9 está com C9_BLCRED preenchido |
| BLOQUEADO_ESTOQUE | Crédito ok, mas a SC9 está com C9_BLEST preenchido (falta saldo) |
| LIBERADO | Crédito e estoque liberados, aguardando faturamento (MATA460) |
| FATURADO | Nota fiscal emitida (C5_NOTA preenchido) |
| ENCERRADO | Todos os itens entregues |

## Estoque (SB2)
- **atual**: B2_QATU, saldo físico do armazém
- **empenhado**: B2_QEMP, reservado para ordens de produção
- **reservado**: B2_RESERVA, reservas manuais
- **pedidosAFaturar**: B2_QPEDVEN, pedidos de venda liberados ainda sem nota
- **disponivel** = atual - empenhado - reservado
- **disponivelAposPedidos** = disponivel - pedidosAFaturar

## Crédito (SA1 + SE1)
- **limite**: A1_LC, com validade em A1_VENCLC
- **risco**: A1_RISCO. A e B liberam automático dentro do limite; C depende de parâmetro; D é sempre manual; E bloqueia tudo
- **titulosEmAberto**: soma de E1_SALDO dos títulos a receber do cliente
- **pedidosEmCarteira**: pedidos ainda não faturados
- **livre** = limite - titulosEmAberto - pedidosEmCarteira
`;

export type Dependencias = {
  api: ProtheusApi;
  config: Config;
  auditoria: Auditoria;
  agora?: () => Date;
};

export function criarServidor(dep: Dependencias): McpServer {
  const servidor = new McpServer(
    { name: 'protheus-mcp-server', title: 'Protheus (somente leitura)', version: '1.0.0' },
    { instructions: INSTRUCOES },
  );

  const agora = dep.agora ?? (() => new Date());
  const ctx: Contexto = {
    api: dep.api,
    config: dep.config,
    auditoria: dep.auditoria,
    agora,
    limitador: new LimitadorDeChamadas(dep.config.limitePorMinuto, () => agora().getTime()),
  };

  registrarEstoque(servidor, ctx);
  registrarClientes(servidor, ctx);
  registrarPedidos(servidor, ctx);

  servidor.registerResource(
    'glossario',
    'protheus://glossario',
    {
      title: 'Glossário de status e campos',
      description: 'Como interpretar status de pedido, saldos de estoque e posição de crédito',
      mimeType: 'text/markdown',
    },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: GLOSSARIO }] }),
  );

  servidor.registerPrompt(
    'diagnosticar_pedido',
    {
      title: 'Por que o pedido não andou?',
      description: 'Investiga um pedido parado e sugere o próximo passo',
      argsSchema: { filial: codFilial, numero: z.string().describe('Número do pedido') },
    },
    ({ filial, numero }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Investigue o pedido ${numero} da filial ${filial}. Use consultar_pedido e, conforme o diagnóstico, ` +
              'consultar_estoque ou consultar_cliente. Responda em poucas linhas: situação atual, motivo e quem precisa agir ' +
              '(compras, financeiro ou comercial).',
          },
        },
      ],
    }),
  );

  servidor.registerPrompt(
    'analise_de_credito',
    {
      title: 'Análise de crédito do cliente',
      description: 'Resumo de crédito e atraso para decidir uma liberação',
      argsSchema: { cliente: codCliente, loja: z.string().optional().describe('Loja, padrão 01') },
    },
    ({ cliente, loja }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Faça uma análise de crédito do cliente ${cliente}/${loja ?? '01'}. Use consultar_cliente e titulos_em_aberto. ` +
              'Diga se você liberaria um novo pedido, com os números que sustentam a recomendação. A decisão final é de quem está analisando.',
          },
        },
      ],
    }),
  );

  return servidor;
}
