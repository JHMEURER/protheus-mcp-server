import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Saldo } from '../protheus/tipos.ts';
import { codFilial, codProduto, ferramenta, filiaisPermitidas, Recusa, type Contexto } from './base.ts';

export function registrarEstoque(servidor: McpServer, ctx: Contexto) {
  ferramenta(
    servidor,
    ctx,
    'buscar_produtos',
    {
      titulo: 'Buscar produtos',
      descricao:
        'Procura produtos no cadastro (SB1) por parte do código ou da descrição. Use antes de consultar estoque quando o usuário citar o produto pelo nome.',
      entrada: {
        termo: z.string().trim().min(2).max(60).describe('Parte do código ou da descrição, ex.: "disjuntor"'),
        limite: z.number().int().min(1).max(100).optional().describe('Máximo de resultados'),
      },
    },
    async ({ termo, limite }) => {
      const max = Math.min(limite ?? 20, ctx.config.maxLinhas);
      const achados = await ctx.api.buscarProdutos(termo, max + 1);
      const produtos = achados.slice(0, max);
      return {
        linhas: produtos.length,
        dados: { encontrados: produtos.length, truncado: achados.length > max, produtos },
      };
    },
  );

  ferramenta(
    servidor,
    ctx,
    'consultar_estoque',
    {
      titulo: 'Consultar estoque',
      descricao:
        'Saldo de um produto por filial e armazém (SB2), já com o disponível calculado. ' +
        'disponivel = atual - empenhado - reservado. disponivelAposPedidos também desconta pedidos de venda liberados e ainda não faturados.',
      entrada: {
        produto: codProduto,
        filiais: z.array(codFilial).max(20).optional().describe('Filiais a consultar. Vazio = todas as liberadas'),
      },
    },
    async ({ produto, filiais }) => {
      const fil = filiaisPermitidas(ctx, filiais);
      const cadastro = await ctx.api.produto(produto);
      if (!cadastro) throw new Recusa(`Produto ${produto} não encontrado. Use buscar_produtos para achar o código.`);

      const saldos = (await ctx.api.saldos(cadastro.codigo, fil)).map(calcular);
      const soma = (k: keyof ReturnType<typeof calcular>) => saldos.reduce((s, x) => s + (x[k] as number), 0);

      return {
        linhas: saldos.length,
        dados: {
          produto: {
            codigo: cadastro.codigo,
            descricao: cadastro.descricao,
            unidade: cadastro.unidade,
            bloqueado: cadastro.bloqueado,
          },
          filiaisConsultadas: fil,
          saldos,
          total: {
            atual: soma('atual'),
            disponivel: soma('disponivel'),
            disponivelAposPedidos: soma('disponivelAposPedidos'),
          },
          avisos: [
            ...(cadastro.bloqueado ? ['Produto bloqueado para uso (B1_MSBLQL).'] : []),
            ...(saldos.length === 0 ? ['Nenhum saldo cadastrado nas filiais consultadas.'] : []),
            ...saldos
              .filter((s) => s.disponivelAposPedidos < 0)
              .map((s) => `Filial ${s.filial} armazém ${s.armazem}: pedidos liberados passam o saldo em ${-s.disponivelAposPedidos} ${cadastro.unidade}.`),
          ],
        },
      };
    },
  );
}

export function calcular(s: Saldo) {
  const disponivel = s.atual - s.empenhado - s.reservado;
  return { ...s, disponivel, disponivelAposPedidos: disponivel - s.pedidosAFaturar };
}
