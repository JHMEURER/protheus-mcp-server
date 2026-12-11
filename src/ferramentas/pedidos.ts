import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { STATUS_PEDIDO, type Pedido } from '../protheus/tipos.ts';
import { posicaoFinanceira } from './clientes.ts';
import { calcular } from './estoque.ts';
import { brl, codCliente, codFilial, ferramenta, filiaisPermitidas, hoje, Recusa, type Contexto } from './base.ts';

export function registrarPedidos(servidor: McpServer, ctx: Contexto) {
  ferramenta(
    servidor,
    ctx,
    'listar_pedidos',
    {
      titulo: 'Listar pedidos de venda',
      descricao:
        'Lista pedidos de venda (SC5) com status já interpretado, do mais recente para o mais antigo. ' +
        'Filtre por cliente, status ou data para não trazer a carteira inteira.',
      entrada: {
        cliente: codCliente.optional(),
        loja: z.string().regex(/^[A-Za-z0-9]{1,2}$/).optional().describe('Loja do cliente'),
        status: z.enum(STATUS_PEDIDO).optional(),
        desde: z.iso.date().optional().describe('Emissão a partir desta data (AAAA-MM-DD)'),
        filiais: z.array(codFilial).max(20).optional().describe('Vazio = todas as liberadas'),
        limite: z.number().int().min(1).max(100).optional(),
      },
    },
    async ({ cliente, loja, status, desde, filiais, limite }) => {
      if (desde && desde > hoje(ctx)) throw new Recusa('A data "desde" está no futuro.');
      const max = Math.min(limite ?? 20, ctx.config.maxLinhas);
      const achados = await ctx.api.pedidos({
        filiais: filiaisPermitidas(ctx, filiais),
        cliente,
        loja,
        status,
        desde,
        limite: max + 1,
      });
      const pedidos = achados.slice(0, max);
      return { linhas: pedidos.length, dados: { quantidade: pedidos.length, truncado: achados.length > max, pedidos } };
    },
  );

  ferramenta(
    servidor,
    ctx,
    'consultar_pedido',
    {
      titulo: 'Consultar pedido de venda',
      descricao:
        'Cabeçalho e itens de um pedido (SC5/SC6) com um diagnóstico do status. ' +
        'Se estiver bloqueado, explica o motivo provável: itens sem saldo (bloqueio de estoque) ou a situação de crédito do cliente.',
      entrada: {
        filial: codFilial,
        numero: z.string().regex(/^[A-Za-z0-9]{1,9}$/, 'número inválido').describe('Número do pedido (C5_NUM)'),
      },
    },
    async ({ filial, numero }) => {
      filiaisPermitidas(ctx, [filial]);
      const pedido = await ctx.api.pedido(filial, numero);
      if (!pedido) throw new Recusa(`Pedido ${numero} não encontrado na filial ${filial}.`);
      return { linhas: pedido.itens.length, dados: { ...pedido, diagnostico: await diagnosticar(ctx, pedido) } };
    },
  );
}

async function diagnosticar(ctx: Contexto, p: Pedido): Promise<string[]> {
  switch (p.status) {
    case 'EM_ABERTO':
      return ['Pedido incluído e ainda não liberado (liberação de pedido, MATA440).'];
    case 'LIBERADO':
      return ['Crédito e estoque liberados. Aguardando faturamento (documento de saída, MATA460).'];
    case 'FATURADO':
      return [`Faturado na nota ${p.notaFiscal}.`];
    case 'ENCERRADO':
      return ['Pedido encerrado, todos os itens entregues.'];

    case 'BLOQUEADO_ESTOQUE': {
      const motivos: string[] = [];
      for (const item of p.itens) {
        const pendente = item.quantidade - item.quantidadeEntregue;
        const saldo = (await ctx.api.saldos(item.produto, [p.filial]))
          .filter((s) => s.armazem === item.armazem)
          .map(calcular)[0];
        const disponivel = saldo?.disponivel ?? 0;
        if (disponivel < pendente) {
          motivos.push(
            `Item ${item.item} (${item.produto}): pede ${pendente}, disponível ${disponivel} no armazém ${item.armazem}. Faltam ${pendente - disponivel}.`,
          );
        }
      }
      return motivos.length
        ? ['Bloqueio de estoque (SC9 C9_BLEST).', ...motivos]
        : ['Bloqueio de estoque, mas hoje há saldo para todos os itens. Dá para reavaliar a liberação.'];
    }

    case 'BLOQUEADO_CREDITO': {
      const cli = await ctx.api.cliente(p.cliente, p.loja);
      const fin = await posicaoFinanceira(ctx, p.cliente, p.loja);
      const motivos = ['Bloqueio de crédito (SC9 C9_BLCRED).'];
      if (!cli) return [...motivos, 'Cliente não encontrado no cadastro.'];
      if (cli.vencimentoLimite && cli.vencimentoLimite < hoje(ctx)) {
        motivos.push(`Limite de crédito vencido em ${cli.vencimentoLimite}.`);
      }
      if (fin.totalVencido > 0) {
        motivos.push(`Cliente com ${brl(fin.totalVencido)} em títulos vencidos (maior atraso: ${fin.maiorAtrasoDias} dias).`);
      }
      if (fin.totalEmAberto + p.valorTotal > cli.limiteCredito) {
        motivos.push(
          `Títulos em aberto (${brl(fin.totalEmAberto)}) + este pedido (${brl(p.valorTotal)}) passam o limite de ${brl(cli.limiteCredito)}.`,
        );
      }
      if (cli.risco === 'D' || cli.risco === 'E') motivos.push(`Cliente com risco ${cli.risco}.`);
      return motivos;
    }
  }
}
