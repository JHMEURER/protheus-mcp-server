import { z } from 'zod';

// Modelos de leitura devolvidos pela camada Protheus.
// São schemas zod porque a resposta do REST é validada antes de chegar ao modelo de IA.
// Os comentários indicam a origem padrão de cada campo no dicionário.

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const Produto = z.object({
  codigo: z.string(), // B1_COD
  descricao: z.string(), // B1_DESC
  unidade: z.string(), // B1_UM
  tipo: z.string(), // B1_TIPO
  grupo: z.string(), // B1_GRUPO
  precoVenda: z.number(), // B1_PRV1
  bloqueado: z.boolean(), // B1_MSBLQL = '1'
});
export type Produto = z.infer<typeof Produto>;

export const Saldo = z.object({
  filial: z.string(), // B2_FILIAL
  produto: z.string(), // B2_COD
  armazem: z.string(), // B2_LOCAL
  atual: z.number(), // B2_QATU
  empenhado: z.number(), // B2_QEMP
  reservado: z.number(), // B2_RESERVA
  pedidosAFaturar: z.number(), // B2_QPEDVEN
});
export type Saldo = z.infer<typeof Saldo>;

export const Cliente = z.object({
  codigo: z.string(), // A1_COD
  loja: z.string(), // A1_LOJA
  nome: z.string(), // A1_NOME
  documento: z.string(), // A1_CGC
  cidade: z.string(), // A1_MUN
  uf: z.string(), // A1_EST
  limiteCredito: z.number(), // A1_LC
  vencimentoLimite: data.nullable(), // A1_VENCLC
  risco: z.string(), // A1_RISCO
  bloqueado: z.boolean(), // A1_MSBLQL = '1'
});
export type Cliente = z.infer<typeof Cliente>;

export const STATUS_PEDIDO = [
  'EM_ABERTO',
  'BLOQUEADO_CREDITO',
  'BLOQUEADO_ESTOQUE',
  'LIBERADO',
  'FATURADO',
  'ENCERRADO',
] as const;
export const StatusPedido = z.enum(STATUS_PEDIDO);
export type StatusPedido = z.infer<typeof StatusPedido>;

export const ItemPedido = z.object({
  item: z.string(), // C6_ITEM
  produto: z.string(), // C6_PRODUTO
  descricao: z.string(), // C6_DESCRI
  quantidade: z.number(), // C6_QTDVEN
  quantidadeEntregue: z.number(), // C6_QTDENT
  precoUnitario: z.number(), // C6_PRCVEN
  total: z.number(), // C6_VALOR
  armazem: z.string(), // C6_LOCAL
});
export type ItemPedido = z.infer<typeof ItemPedido>;

export const ResumoPedido = z.object({
  filial: z.string(), // C5_FILIAL
  numero: z.string(), // C5_NUM
  cliente: z.string(), // C5_CLIENTE
  loja: z.string(), // C5_LOJACLI
  emissao: data, // C5_EMISSAO
  condicaoPagamento: z.string(), // C5_CONDPAG
  status: StatusPedido, // derivado de C5_NOTA, C5_LIBEROK e SC9 (C9_BLCRED / C9_BLEST)
  valorTotal: z.number(),
  notaFiscal: z.string().nullable(), // C5_NOTA
});
export type ResumoPedido = z.infer<typeof ResumoPedido>;

export const Pedido = ResumoPedido.extend({ itens: z.array(ItemPedido) });
export type Pedido = z.infer<typeof Pedido>;

export const Titulo = z.object({
  filial: z.string(), // E1_FILIAL
  prefixo: z.string(), // E1_PREFIXO
  numero: z.string(), // E1_NUM
  parcela: z.string(), // E1_PARCELA
  tipo: z.string(), // E1_TIPO
  cliente: z.string(), // E1_CLIENTE
  loja: z.string(), // E1_LOJA
  emissao: data, // E1_EMISSAO
  vencimentoReal: data, // E1_VENCREA
  valor: z.number(), // E1_VALOR
  saldo: z.number(), // E1_SALDO
});
export type Titulo = z.infer<typeof Titulo>;

export type FiltroPedidos = {
  filiais: string[];
  cliente?: string;
  loja?: string;
  status?: StatusPedido;
  desde?: string;
  limite: number;
};
