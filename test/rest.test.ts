import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ErroProtheus } from '../src/protheus/api.ts';
import { ProtheusRest } from '../src/protheus/rest.ts';

type Chamada = { url: URL; headers: Record<string, string> };

function fakeFetch(resposta: (url: URL) => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  const f = (async (url: URL, init: RequestInit) => {
    chamadas.push({ url, headers: init.headers as Record<string, string> });
    return resposta(url);
  }) as unknown as typeof fetch;
  return { f, chamadas };
}

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

const rest = (f: typeof fetch, timeoutMs = 1000) =>
  new ProtheusRest({ url: 'http://erp:8181/rest', usuario: 'mcp', senha: 's3cr3t', timeoutMs, fetch: f });

const saldo = { filial: '01', produto: 'EL0010', armazem: '01', atual: 10, empenhado: 0, reservado: 0, pedidosAFaturar: 0 };

describe('ProtheusRest', () => {
  test('monta URL, filtros e autenticação Basic', async () => {
    const { f, chamadas } = fakeFetch(() => json([saldo]));
    const r = await rest(f).saldos('EL0010', ['01', '02']);

    assert.deepEqual(r, [saldo]);
    assert.equal(chamadas[0]!.url.href, 'http://erp:8181/rest/api/mcp/v1/produtos/EL0010/saldos?filiais=01%2C02');
    assert.equal(chamadas[0]!.headers.Authorization, 'Basic ' + Buffer.from('mcp:s3cr3t').toString('base64'));
  });

  test('não envia filtros vazios', async () => {
    const { f, chamadas } = fakeFetch(() => json([]));
    await rest(f).pedidos({ filiais: ['01'], cliente: '000101', limite: 21 });
    assert.equal(chamadas[0]!.url.search, '?filiais=01&cliente=000101&limite=21');
  });

  test('404 vira null', async () => {
    const { f } = fakeFetch(() => json({ code: 404 }, 404));
    assert.equal(await rest(f).cliente('999999', '01'), null);
  });

  test('401 vira mensagem de permissão sem expor a resposta', async () => {
    const { f } = fakeFetch(() => json({ errorMessage: 'senha inválida' }, 401));
    await assert.rejects(rest(f).buscarProdutos('cabo', 10), (e: ErroProtheus) => {
      assert.match(e.message, /não tem acesso/);
      return true;
    });
  });

  test('resposta fora do contrato é rejeitada', async () => {
    const { f } = fakeFetch(() => json([{ ...saldo, atual: '10' }]));
    await assert.rejects(rest(f).saldos('EL0010', ['01']), (e: ErroProtheus) => {
      assert.equal(e.message, 'A resposta do Protheus veio num formato inesperado.');
      assert.match(e.detalhe!, /atual/);
      return true;
    });
  });

  test('timeout vira mensagem amigável', async () => {
    const lento = (async (_url: URL, init: RequestInit) =>
      new Promise((_, rejeitar) =>
        init.signal!.addEventListener('abort', () => rejeitar(init.signal!.reason)),
      )) as unknown as typeof fetch;

    await assert.rejects(rest(lento, 20).produto('EL0010'), /demorou demais/);
  });
});
