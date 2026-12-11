import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { conectar } from './ajuda.ts';

describe('ferramentas MCP (simulado)', () => {
  let c: Awaited<ReturnType<typeof conectar>>;
  before(async () => (c = await conectar()));
  after(() => c.fechar());

  test('expõe só ferramentas de leitura', async () => {
    const { tools } = await c.cliente.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      'buscar_produtos',
      'consultar_cliente',
      'consultar_estoque',
      'consultar_pedido',
      'listar_pedidos',
      'titulos_em_aberto',
    ]);
    for (const t of tools) {
      assert.equal(t.annotations?.readOnlyHint, true, t.name);
      assert.equal(t.annotations?.destructiveHint, false, t.name);
    }
  });

  test('buscar_produtos ignora acento e caixa', async () => {
    const { dados } = await c.chamar('buscar_produtos', { termo: 'lâmpada' });
    assert.deepEqual(dados.produtos.map((p: any) => p.codigo), ['EL0030', 'EL0031']);
  });

  test('consultar_estoque calcula disponível e avisa quando os pedidos passam o saldo', async () => {
    const { dados } = await c.chamar('consultar_estoque', { produto: 'EL0010' });
    const sul = dados.saldos.find((s: any) => s.filial === '02');
    assert.equal(sul.disponivel, 18);
    assert.equal(sul.disponivelAposPedidos, -22);
    assert.equal(dados.total.disponivel, 2_400 - 300 + 18);
    assert.match(dados.avisos.join(), /Filial 02 armazém 01: pedidos liberados passam o saldo em 22 UN/);
  });

  test('produto inexistente orienta a usar a busca', async () => {
    const { erro } = await c.chamar('consultar_estoque', { produto: 'XYZ999' });
    assert.match(erro!, /buscar_produtos/);
  });

  test('consultar_pedido explica o bloqueio de estoque item a item', async () => {
    const { dados } = await c.chamar('consultar_pedido', { filial: '01', numero: '010230' });
    assert.equal(dados.status, 'BLOQUEADO_ESTOQUE');
    assert.deepEqual(dados.diagnostico, [
      'Bloqueio de estoque (SC9 C9_BLEST).',
      'Item 01 (EL0021): pede 200, disponível 0 no armazém 01. Faltam 200.',
    ]);
  });

  test('consultar_pedido explica o bloqueio de crédito', async () => {
    const { dados } = await c.chamar('consultar_pedido', { filial: '01', numero: '010229' });
    assert.equal(dados.status, 'BLOQUEADO_CREDITO');
    assert.deepEqual(dados.diagnostico, [
      'Bloqueio de crédito (SC9 C9_BLCRED).',
      'Limite de crédito vencido em 2026-11-20.',
      'Cliente com R$ 7.249,50 em títulos vencidos (maior atraso: 47 dias).',
      'Cliente com risco D.',
    ]);
  });

  test('consultar_cliente calcula o crédito livre e mascara o CNPJ', async () => {
    const { dados } = await c.chamar('consultar_cliente', { cliente: '000101' });
    assert.equal(dados.cliente.documento, '12.345.***/0001-**');
    assert.deepEqual(dados.credito, {
      limite: 80_000,
      vencimentoLimite: '2027-06-08',
      limiteVencido: false,
      titulosEmAberto: 12_070,
      titulosVencidos: 8_150,
      pedidosEmCarteira: 13_963,
      livre: 80_000 - 12_070 - 13_963,
    });
    assert.deepEqual(dados.alertas, ['R$ 8.150,00 vencidos, o mais antigo há 32 dias.']);
  });

  test('titulos_em_aberto traz dias de atraso e só filiais liberadas', async () => {
    const { dados } = await c.chamar('titulos_em_aberto', { cliente: '000104' });
    // o título da filial 03 existe no ERP, mas não é devolvido
    assert.deepEqual(dados.titulos.map((t: any) => t.filial), ['02']);
    assert.equal(dados.totalVencido, 0);

    const h = await c.chamar('titulos_em_aberto', { cliente: '000101' });
    assert.deepEqual(h.dados.titulos.map((t: any) => [t.situacao, t.diasAtraso]), [
      ['VENCIDO', 32],
      ['VENCIDO', 2],
      ['A_VENCER', 0],
    ]);
  });

  test('listar_pedidos filtra por status e respeita o limite', async () => {
    const bloq = await c.chamar('listar_pedidos', { status: 'BLOQUEADO_CREDITO' });
    assert.deepEqual(bloq.dados.pedidos.map((p: any) => p.numero), ['010229']);

    const dois = await c.chamar('listar_pedidos', { limite: 2 });
    assert.equal(dois.dados.quantidade, 2);
    assert.equal(dois.dados.truncado, true);
  });

  test('recurso de glossário e prompts estão disponíveis', async () => {
    const r = await c.cliente.readResource({ uri: 'protheus://glossario' });
    assert.match((r.contents[0] as { text: string }).text, /C9_BLCRED/);

    const { prompts } = await c.cliente.listPrompts();
    assert.deepEqual(prompts.map((p) => p.name).sort(), ['analise_de_credito', 'diagnosticar_pedido']);
  });
});
