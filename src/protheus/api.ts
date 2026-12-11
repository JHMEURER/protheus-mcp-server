import type { Cliente, FiltroPedidos, Pedido, Produto, ResumoPedido, Saldo, Titulo } from './tipos.ts';

/**
 * Tudo o que o servidor MCP sabe pedir ao Protheus. Só leitura, de propósito:
 * não existe método de gravação para um modelo de IA chamar por engano.
 */
export interface ProtheusApi {
  buscarProdutos(termo: string, limite: number): Promise<Produto[]>;
  produto(codigo: string): Promise<Produto | null>;
  saldos(produto: string, filiais: string[]): Promise<Saldo[]>;
  cliente(codigo: string, loja: string): Promise<Cliente | null>;
  pedidos(filtro: FiltroPedidos): Promise<ResumoPedido[]>;
  pedido(filial: string, numero: string): Promise<Pedido | null>;
  titulosEmAberto(cliente: string, loja: string, filiais: string[]): Promise<Titulo[]>;
}

/** Erro vindo do ERP. A mensagem é segura para mostrar ao modelo; o detalhe fica só no log. */
export class ErroProtheus extends Error {
  readonly detalhe: string | undefined;
  constructor(mensagem: string, detalhe?: string) {
    super(mensagem);
    this.name = 'ErroProtheus';
    this.detalhe = detalhe;
  }
}
