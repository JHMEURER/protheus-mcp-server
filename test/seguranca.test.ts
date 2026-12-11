import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ErroProtheus, type ProtheusApi } from '../src/protheus/api.ts';
import { ProtheusSimulado } from '../src/protheus/simulado.ts';
import { LimitadorDeChamadas } from '../src/seguranca/limite.ts';
import { mascararDocumento } from '../src/seguranca/mascara.ts';
import { conectar, HOJE } from './ajuda.ts';

describe('segurança', () => {
  test('filial fora da lista é recusada antes de chegar no ERP, e fica auditada', async () => {
    const c = await conectar();
    const { erro } = await c.chamar('consultar_estoque', { produto: 'EL0030', filiais: ['01', '03'] });
    assert.equal(erro, 'Filial 03 não está liberada para consulta via MCP. Filiais permitidas: 01, 02.');
    assert.equal(c.eventos.at(-1)!.resultado, 'recusado');

    const p = await c.chamar('consultar_pedido', { filial: '03', numero: '000001' });
    assert.match(p.erro!, /Filial 03 não está liberada/);
    await c.fechar();
  });

  test('entrada fora do formato nem chega na ferramenta', async () => {
    const c = await conectar();
    const r = await c.cliente.callTool({ name: 'consultar_estoque', arguments: { produto: "EL0010' OR '1'='1" } });
    assert.equal(r.isError, true);
    assert.equal(c.eventos.length, 0);
    await c.fechar();
  });

  test('limite de chamadas por minuto, com janela deslizante', async () => {
    let agora = HOJE.getTime();
    const c = await conectar({ config: { limitePorMinuto: 2 }, agora: () => new Date(agora) });

    assert.equal((await c.chamar('buscar_produtos', { termo: 'cabo' })).erro, undefined);
    assert.equal((await c.chamar('buscar_produtos', { termo: 'cabo' })).erro, undefined);
    const bloqueada = await c.chamar('buscar_produtos', { termo: 'cabo' });
    assert.match(bloqueada.erro!, /Limite de 2 chamadas por minuto para "buscar_produtos" atingido\. Tente de novo em 60s/);

    // outra ferramenta tem a própria cota
    assert.equal((await c.chamar('consultar_cliente', { cliente: '000101' })).erro, undefined);

    agora += 61_000;
    assert.equal((await c.chamar('buscar_produtos', { termo: 'cabo' })).erro, undefined);
    await c.fechar();
  });

  test('erro do ERP não vaza detalhe técnico para o modelo, só para a auditoria', async () => {
    const quebrada: ProtheusApi = Object.assign(Object.create(ProtheusSimulado.prototype), {
      buscarProdutos: async () => {
        throw new ErroProtheus('O Protheus devolveu um erro nessa consulta.', '500 ORA-00942: table or view does not exist');
      },
      cliente: async () => {
        throw new TypeError("Cannot read properties of undefined (reading 'A1_COD')");
      },
    });
    const c = await conectar({ api: quebrada });

    const a = await c.chamar('buscar_produtos', { termo: 'cabo' });
    assert.equal(a.erro, 'O Protheus devolveu um erro nessa consulta.');
    assert.match(c.eventos.at(-1)!.motivo!, /ORA-00942/);

    const b = await c.chamar('consultar_cliente', { cliente: '000101' });
    assert.equal(b.erro, 'Erro interno no servidor MCP ao executar a consulta.');
    assert.match(c.eventos.at(-1)!.motivo!, /A1_COD/);
    await c.fechar();
  });

  test('máscara de documento pode ser desligada por configuração', async () => {
    const c = await conectar({ config: { mascararDocumentos: false } });
    const { dados } = await c.chamar('consultar_cliente', { cliente: '000101' });
    assert.equal(dados.cliente.documento, '12345678000190');
    await c.fechar();
  });

  test('auditoria registra ferramenta, argumentos, resultado e linhas', async () => {
    const c = await conectar();
    await c.chamar('listar_pedidos', { cliente: '000101' });
    const e = c.eventos.at(-1)!;
    assert.equal(e.ferramenta, 'listar_pedidos');
    assert.deepEqual(e.argumentos, { cliente: '000101' });
    assert.equal(e.resultado, 'ok');
    assert.equal(e.linhas, 3);
    await c.fechar();
  });
});

describe('mascararDocumento', () => {
  test('CNPJ mantém raiz parcial e o número da filial', () => {
    assert.equal(mascararDocumento('12.345.678/0001-90'), '12.345.***/0001-**');
  });
  test('CPF esconde começo e dígitos', () => {
    assert.equal(mascararDocumento('123.456.789-09'), '***.456.789-**');
  });
  test('formato desconhecido some', () => {
    assert.equal(mascararDocumento('ABC123'), '***');
    assert.equal(mascararDocumento(''), '');
  });
});

describe('LimitadorDeChamadas', () => {
  test('libera de novo conforme as chamadas antigas saem da janela', () => {
    let t = 0;
    const l = new LimitadorDeChamadas(2, () => t);
    assert.equal(l.consumir('x'), 0);
    t = 30_000;
    assert.equal(l.consumir('x'), 0);
    assert.equal(l.consumir('x'), 30);
    t = 60_000;
    assert.equal(l.consumir('x'), 0);
  });
});
