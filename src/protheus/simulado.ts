import type { ProtheusApi } from './api.ts';
import type { Cliente, FiltroPedidos, ItemPedido, Pedido, Produto, Saldo, StatusPedido, Titulo } from './tipos.ts';

/**
 * Protheus de mentira, em memória, para rodar sem ERP.
 * Empresa fictícia: distribuidora de materiais elétricos com filiais 01, 02 e 03.
 * As datas são relativas a "hoje", então a demo sempre mostra títulos vencidos e pedidos recentes.
 */
export class ProtheusSimulado implements ProtheusApi {
  readonly #produtos: Produto[];
  readonly #saldos: Saldo[];
  readonly #clientes: Cliente[];
  readonly #pedidos: Pedido[];
  readonly #titulos: Titulo[];

  constructor(hoje: Date = new Date()) {
    const dia = (delta: number) => {
      const d = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()));
      d.setUTCDate(d.getUTCDate() + delta);
      return d.toISOString().slice(0, 10);
    };

    this.#produtos = [
      produto('EL0001', 'CABO FLEXIVEL 2,5MM AZUL 100M', 'RL', 'ME', '0101', 289.9),
      produto('EL0002', 'CABO FLEXIVEL 4,0MM PRETO 100M', 'RL', 'ME', '0101', 459.0),
      produto('EL0010', 'DISJUNTOR DIN MONOPOLAR 20A', 'UN', 'ME', '0102', 18.5),
      produto('EL0011', 'DISJUNTOR DIN BIPOLAR 32A', 'UN', 'ME', '0102', 54.9),
      produto('EL0020', 'TOMADA 2P+T 10A BRANCA', 'UN', 'ME', '0103', 9.8),
      produto('EL0021', 'TOMADA 2P+T 20A BRANCA', 'UN', 'ME', '0103', 12.4),
      produto('EL0030', 'LAMPADA LED BULBO 9W 6500K', 'UN', 'ME', '0104', 7.9),
      produto('EL0031', 'LAMPADA LED TUBULAR 18W 120CM', 'UN', 'ME', '0104', 19.9),
      produto('EL0040', 'ELETRODUTO PVC CORRUGADO 3/4 50M', 'RL', 'ME', '0105', 79.0),
      produto('EL0050', 'FITA ISOLANTE 19MM X 20M', 'UN', 'ME', '0106', 6.5),
      produto('EL0099', 'REATOR ELETRONICO 2X40W (DESCONTINUADO)', 'UN', 'ME', '0104', 35.0, true),
    ];

    this.#saldos = [
      saldo('01', 'EL0001', '01', 340, 40, 20, 60),
      saldo('02', 'EL0001', '01', 85, 0, 10, 30),
      saldo('01', 'EL0002', '01', 120, 0, 0, 15),
      saldo('01', 'EL0010', '01', 2_400, 300, 0, 500),
      saldo('02', 'EL0010', '01', 18, 0, 0, 40),
      saldo('01', 'EL0011', '01', 600, 0, 50, 80),
      saldo('01', 'EL0020', '01', 5_200, 0, 0, 900),
      saldo('01', 'EL0020', '02', 1_000, 0, 0, 0),
      saldo('02', 'EL0020', '01', 750, 0, 0, 120),
      saldo('01', 'EL0021', '01', 0, 0, 0, 200),
      saldo('01', 'EL0030', '01', 9_800, 0, 1_200, 2_000),
      saldo('02', 'EL0030', '01', 1_500, 0, 0, 300),
      saldo('03', 'EL0030', '01', 4_000, 0, 0, 0),
      saldo('01', 'EL0031', '01', 640, 0, 0, 100),
      saldo('01', 'EL0040', '01', 210, 30, 0, 25),
      saldo('01', 'EL0050', '01', 3_100, 0, 0, 450),
      saldo('01', 'EL0099', '01', 12, 0, 0, 0),
    ];

    this.#clientes = [
      cliente('000101', '01', 'COMERCIAL HORIZONTE LTDA', '12345678000190', 'CAMPINAS', 'SP', 80_000, dia(180), 'B'),
      cliente('000102', '01', 'CONSTRUTORA VALE NORTE S/A', '23456789000101', 'BELO HORIZONTE', 'MG', 250_000, dia(90), 'A'),
      cliente('000103', '01', 'ELETRICA PIONEIRA LTDA ME', '34567890000112', 'LONDRINA', 'PR', 15_000, dia(-20), 'D'),
      cliente('000104', '01', 'MERCADO BOM PRECO LTDA', '45678901000123', 'JOINVILLE', 'SC', 30_000, dia(60), 'C'),
      cliente('000104', '02', 'MERCADO BOM PRECO LTDA - FILIAL', '45678901000204', 'BLUMENAU', 'SC', 10_000, dia(60), 'C'),
      cliente('000105', '01', 'INSTALADORA LUZ FORTE LTDA', '56789012000134', 'GOIANIA', 'GO', 20_000, dia(120), 'E', true),
    ];

    const p = (
      filial: string,
      numero: string,
      cli: string,
      emissao: number,
      condicao: string,
      status: StatusPedido,
      itens: [string, number, number?][],
      nota: string | null = null,
    ): Pedido => {
      const linhas: ItemPedido[] = itens.map(([cod, qtd, entregue], i) => {
        const prod = this.#produtos.find((x) => x.codigo === cod)!;
        return {
          item: String(i + 1).padStart(2, '0'),
          produto: cod,
          descricao: prod.descricao,
          quantidade: qtd,
          quantidadeEntregue: entregue ?? (status === 'FATURADO' || status === 'ENCERRADO' ? qtd : 0),
          precoUnitario: prod.precoVenda,
          total: arred(qtd * prod.precoVenda),
          armazem: '01',
        };
      });
      return {
        filial,
        numero,
        cliente: cli,
        loja: '01',
        emissao: dia(emissao),
        condicaoPagamento: condicao,
        status,
        valorTotal: arred(linhas.reduce((s, x) => s + x.total, 0)),
        notaFiscal: nota,
        itens: linhas,
      };
    };

    this.#pedidos = [
      p('01', '010231', '000101', -1, '030', 'EM_ABERTO', [['EL0001', 20], ['EL0010', 150]]),
      p('01', '010228', '000101', -3, '030', 'LIBERADO', [['EL0030', 600], ['EL0050', 100]]),
      p('01', '010219', '000101', -9, '030', 'FATURADO', [['EL0020', 400]], '000045871'),
      p('01', '010230', '000102', -1, '060', 'BLOQUEADO_ESTOQUE', [['EL0021', 200], ['EL0011', 40]]),
      p('01', '010225', '000102', -5, '060', 'FATURADO', [['EL0002', 15], ['EL0040', 25]], '000045880'),
      p('02', '020114', '000102', -2, '060', 'LIBERADO', [['EL0010', 40]]),
      p('01', '010229', '000103', -2, '001', 'BLOQUEADO_CREDITO', [['EL0031', 100], ['EL0030', 300]]),
      p('01', '010210', '000103', -40, '028', 'FATURADO', [['EL0001', 10]], '000045502'),
      p('02', '020110', '000104', -6, '030', 'ENCERRADO', [['EL0020', 120], ['EL0030', 300]], '000012044'),
      p('02', '020115', '000104', 0, '030', 'EM_ABERTO', [['EL0001', 30], ['EL0020', 50]]),
    ];

    this.#titulos = [
      titulo('01', 'NF', '000045871', 'A', '000101', dia(-9), dia(21), 3_920.0, 3_920.0),
      titulo('01', 'NF', '000044910', 'A', '000101', dia(-62), dia(-32), 6_150.0, 6_150.0),
      titulo('01', 'NF', '000044910', 'B', '000101', dia(-62), dia(-2), 6_150.0, 2_000.0),
      titulo('01', 'NF', '000045880', 'A', '000102', dia(-5), dia(55), 8_860.0, 8_860.0),
      titulo('01', 'NF', '000045502', '', '000103', dia(-40), dia(-12), 2_899.0, 2_899.0),
      titulo('01', 'NF', '000045120', '', '000103', dia(-75), dia(-47), 4_350.5, 4_350.5),
      titulo('02', 'NF', '000012044', 'A', '000104', dia(-6), dia(24), 2_706.0, 2_706.0),
      titulo('03', 'NF', '000003311', '', '000104', dia(-30), dia(-5), 990.0, 990.0),
    ];
  }

  async buscarProdutos(termo: string, limite: number) {
    const t = normalizar(termo);
    return this.#produtos
      .filter((p) => normalizar(p.codigo).includes(t) || normalizar(p.descricao).includes(t))
      .slice(0, limite);
  }

  async produto(codigo: string) {
    return this.#produtos.find((p) => p.codigo === codigo.toUpperCase()) ?? null;
  }

  async saldos(produto: string, filiais: string[]) {
    return this.#saldos.filter((s) => s.produto === produto.toUpperCase() && filiais.includes(s.filial));
  }

  async cliente(codigo: string, loja: string) {
    return this.#clientes.find((c) => c.codigo === codigo && c.loja === loja) ?? null;
  }

  async pedidos(f: FiltroPedidos) {
    return this.#pedidos
      .filter(
        (p) =>
          f.filiais.includes(p.filial) &&
          (!f.cliente || p.cliente === f.cliente) &&
          (!f.loja || p.loja === f.loja) &&
          (!f.status || p.status === f.status) &&
          (!f.desde || p.emissao >= f.desde),
      )
      .sort((a, b) => b.emissao.localeCompare(a.emissao) || b.numero.localeCompare(a.numero))
      .slice(0, f.limite)
      .map(({ itens: _itens, ...resumo }) => resumo);
  }

  async pedido(filial: string, numero: string) {
    return this.#pedidos.find((p) => p.filial === filial && p.numero === numero) ?? null;
  }

  async titulosEmAberto(cliente: string, loja: string, filiais: string[]) {
    return this.#titulos.filter(
      (t) => t.cliente === cliente && t.loja === loja && filiais.includes(t.filial) && t.saldo > 0,
    );
  }
}

function produto(
  codigo: string,
  descricao: string,
  unidade: string,
  tipo: string,
  grupo: string,
  precoVenda: number,
  bloqueado = false,
): Produto {
  return { codigo, descricao, unidade, tipo, grupo, precoVenda, bloqueado };
}

function saldo(
  filial: string,
  produto: string,
  armazem: string,
  atual: number,
  empenhado: number,
  reservado: number,
  pedidosAFaturar: number,
): Saldo {
  return { filial, produto, armazem, atual, empenhado, reservado, pedidosAFaturar };
}

function cliente(
  codigo: string,
  loja: string,
  nome: string,
  documento: string,
  cidade: string,
  uf: string,
  limiteCredito: number,
  vencimentoLimite: string,
  risco: string,
  bloqueado = false,
): Cliente {
  return { codigo, loja, nome, documento, cidade, uf, limiteCredito, vencimentoLimite, risco, bloqueado };
}

function titulo(
  filial: string,
  prefixo: string,
  numero: string,
  parcela: string,
  cliente: string,
  emissao: string,
  vencimentoReal: string,
  valor: number,
  saldo: number,
): Titulo {
  return { filial, prefixo, numero, parcela, tipo: 'NF', cliente, loja: '01', emissao, vencimentoReal, valor, saldo };
}

const arred = (n: number) => Math.round(n * 100) / 100;

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
