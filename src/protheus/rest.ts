import { z } from 'zod';
import { ErroProtheus, type ProtheusApi } from './api.ts';
import { Cliente, Pedido, Produto, ResumoPedido, Saldo, Titulo, type FiltroPedidos } from './tipos.ts';

type Opcoes = {
  url: string;
  usuario: string;
  senha: string;
  timeoutMs: number;
  fetch?: typeof fetch;
};

/**
 * Cliente para os endpoints TLPP em protheus/McpConsultas.tlpp.
 * Autenticação Basic com um usuário de serviço que só tem acesso de leitura.
 */
export class ProtheusRest implements ProtheusApi {
  readonly #base: string;
  readonly #auth: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor(o: Opcoes) {
    this.#base = `${o.url}/api/mcp/v1`;
    this.#auth = 'Basic ' + Buffer.from(`${o.usuario}:${o.senha}`).toString('base64');
    this.#timeoutMs = o.timeoutMs;
    this.#fetch = o.fetch ?? fetch;
  }

  buscarProdutos(termo: string, limite: number) {
    return this.#get(z.array(Produto), '/produtos', { termo, limite });
  }

  produto(codigo: string) {
    return this.#getOuNulo(Produto, `/produtos/${enc(codigo)}`);
  }

  saldos(produto: string, filiais: string[]) {
    return this.#get(z.array(Saldo), `/produtos/${enc(produto)}/saldos`, { filiais: filiais.join(',') });
  }

  cliente(codigo: string, loja: string) {
    return this.#getOuNulo(Cliente, `/clientes/${enc(codigo)}/${enc(loja)}`);
  }

  pedidos(f: FiltroPedidos) {
    return this.#get(z.array(ResumoPedido), '/pedidos', {
      filiais: f.filiais.join(','),
      cliente: f.cliente,
      loja: f.loja,
      status: f.status,
      desde: f.desde,
      limite: f.limite,
    });
  }

  pedido(filial: string, numero: string) {
    return this.#getOuNulo(Pedido, `/pedidos/${enc(filial)}/${enc(numero)}`);
  }

  titulosEmAberto(cliente: string, loja: string, filiais: string[]) {
    return this.#get(z.array(Titulo), `/clientes/${enc(cliente)}/${enc(loja)}/titulos`, {
      filiais: filiais.join(','),
    });
  }

  async #getOuNulo<T>(schema: z.ZodType<T>, caminho: string): Promise<T | null> {
    const r = await this.#chamar(caminho, {});
    if (r.status === 404) return null;
    return this.#ler(schema, r, caminho);
  }

  async #get<T>(schema: z.ZodType<T>, caminho: string, query: Record<string, string | number | undefined>) {
    return this.#ler(schema, await this.#chamar(caminho, query), caminho);
  }

  async #chamar(caminho: string, query: Record<string, string | number | undefined>) {
    const url = new URL(this.#base + caminho);
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));

    try {
      return await this.#fetch(url, {
        headers: { Authorization: this.#auth, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'TimeoutError') {
        throw new ErroProtheus('O Protheus demorou demais para responder. Tente de novo em instantes.', `timeout ${caminho}`);
      }
      throw new ErroProtheus('Não foi possível conectar ao Protheus.', String(e));
    }
  }

  async #ler<T>(schema: z.ZodType<T>, r: Response, caminho: string): Promise<T> {
    if (r.status === 401 || r.status === 403) {
      throw new ErroProtheus('O usuário de serviço do MCP não tem acesso a essa consulta no Protheus.', `${r.status} ${caminho}`);
    }
    if (!r.ok) {
      throw new ErroProtheus('O Protheus devolveu um erro nessa consulta.', `${r.status} ${caminho}: ${await r.text()}`);
    }
    const corpo = schema.safeParse(await r.json());
    if (!corpo.success) {
      throw new ErroProtheus('A resposta do Protheus veio num formato inesperado.', `${caminho}: ${corpo.error.message}`);
    }
    return corpo.data;
  }
}

const enc = encodeURIComponent;
