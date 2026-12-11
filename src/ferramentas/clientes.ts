import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Cliente } from '../protheus/tipos.ts';
import { mascararDocumento } from '../seguranca/mascara.ts';
import { arred, brl, codCliente, codLoja, diasEntre, ferramenta, hoje, Recusa, type Contexto } from './base.ts';

const EM_CARTEIRA = new Set(['EM_ABERTO', 'BLOQUEADO_CREDITO', 'BLOQUEADO_ESTOQUE', 'LIBERADO']);

export function registrarClientes(servidor: McpServer, ctx: Contexto) {
  ferramenta(
    servidor,
    ctx,
    'consultar_cliente',
    {
      titulo: 'Consultar cliente e crédito',
      descricao:
        'Cadastro do cliente (SA1) com a posição de crédito calculada: limite, títulos em aberto, pedidos em carteira e quanto ainda está livre. ' +
        'Traz alertas prontos (bloqueio, limite vencido, risco, atraso). O documento vem mascarado.',
      entrada: { cliente: codCliente, loja: codLoja },
    },
    async ({ cliente, loja }) => {
      const cad = await buscarCliente(ctx, cliente, loja);
      const fin = await posicaoFinanceira(ctx, cliente, loja);
      const carteira = (
        await ctx.api.pedidos({ filiais: ctx.config.filiais, cliente, loja, limite: 500 })
      ).filter((p) => EM_CARTEIRA.has(p.status));

      const emCarteira = arred(carteira.reduce((s, p) => s + p.valorTotal, 0));
      const dataHoje = hoje(ctx);
      const limiteVencido = cad.vencimentoLimite !== null && cad.vencimentoLimite < dataHoje;
      const livre = arred(cad.limiteCredito - fin.totalEmAberto - emCarteira);

      const alertas: string[] = [];
      if (cad.bloqueado) alertas.push('Cliente bloqueado no cadastro (A1_MSBLQL).');
      if (limiteVencido) alertas.push(`Limite de crédito vencido em ${cad.vencimentoLimite} (A1_VENCLC).`);
      if (cad.risco === 'E') alertas.push('Risco E: todo pedido cai em bloqueio de crédito.');
      else if (cad.risco === 'D') alertas.push('Risco D: liberação de crédito sempre manual.');
      if (fin.totalVencido > 0) {
        alertas.push(`${brl(fin.totalVencido)} vencidos, o mais antigo há ${fin.maiorAtrasoDias} dias.`);
      }
      if (livre < 0) alertas.push(`Compromissos passam o limite em ${brl(-livre)}.`);

      return {
        linhas: 1,
        dados: {
          cliente: {
            codigo: cad.codigo,
            loja: cad.loja,
            nome: cad.nome,
            documento: ctx.config.mascararDocumentos ? mascararDocumento(cad.documento) : cad.documento,
            cidade: cad.cidade,
            uf: cad.uf,
            risco: cad.risco,
            bloqueado: cad.bloqueado,
          },
          credito: {
            limite: cad.limiteCredito,
            vencimentoLimite: cad.vencimentoLimite,
            limiteVencido,
            titulosEmAberto: fin.totalEmAberto,
            titulosVencidos: fin.totalVencido,
            pedidosEmCarteira: emCarteira,
            livre,
          },
          alertas,
        },
      };
    },
  );

  ferramenta(
    servidor,
    ctx,
    'titulos_em_aberto',
    {
      titulo: 'Títulos em aberto',
      descricao:
        'Títulos a receber com saldo (SE1) de um cliente, com dias de atraso calculados e totais de vencido e a vencer. Valores em reais.',
      entrada: { cliente: codCliente, loja: codLoja },
    },
    async ({ cliente, loja }) => {
      await buscarCliente(ctx, cliente, loja);
      const fin = await posicaoFinanceira(ctx, cliente, loja);
      const titulos = fin.titulos.slice(0, ctx.config.maxLinhas);
      return {
        linhas: titulos.length,
        dados: {
          dataBase: hoje(ctx),
          totalEmAberto: fin.totalEmAberto,
          totalVencido: fin.totalVencido,
          totalAVencer: arred(fin.totalEmAberto - fin.totalVencido),
          truncado: fin.titulos.length > titulos.length,
          titulos,
        },
      };
    },
  );
}

async function buscarCliente(ctx: Contexto, codigo: string, loja: string): Promise<Cliente> {
  const c = await ctx.api.cliente(codigo, loja);
  if (!c) throw new Recusa(`Cliente ${codigo}/${loja} não encontrado.`);
  return c;
}

export async function posicaoFinanceira(ctx: Contexto, cliente: string, loja: string) {
  const dataHoje = hoje(ctx);
  const titulos = (await ctx.api.titulosEmAberto(cliente, loja, ctx.config.filiais))
    .map((t) => {
      const atraso = diasEntre(t.vencimentoReal, dataHoje);
      return { ...t, situacao: atraso > 0 ? 'VENCIDO' : 'A_VENCER', diasAtraso: Math.max(atraso, 0) };
    })
    .sort((a, b) => a.vencimentoReal.localeCompare(b.vencimentoReal));

  const vencidos = titulos.filter((t) => t.situacao === 'VENCIDO');
  return {
    titulos,
    totalEmAberto: arred(titulos.reduce((s, t) => s + t.saldo, 0)),
    totalVencido: arred(vencidos.reduce((s, t) => s + t.saldo, 0)),
    maiorAtrasoDias: vencidos.reduce((m, t) => Math.max(m, t.diasAtraso), 0),
  };
}
