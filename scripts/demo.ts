// Sobe o servidor MCP via stdio (igual ao Claude Desktop/Code faria) e chama as ferramentas.
// Mostra exatamente o que o assistente de IA recebe em cada consulta.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { brl } from '../src/ferramentas/base.ts';

const cor = (c: number) => (s: string) => `\x1b[${c}m${s}\x1b[0m`;
const cinza = cor(90), verde = cor(32), amarelo = cor(33), vermelho = cor(31), ciano = cor(36), negrito = cor(1);

const cliente = new Client({ name: 'demo', version: '1.0.0' });
await cliente.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: ['src/index.ts'],
    env: { ...process.env, MCP_AUDITORIA: 'auditoria-demo.jsonl' } as Record<string, string>,
    stderr: 'ignore',
  }),
);

const { tools } = await cliente.listTools();
console.log(negrito('\nprotheus-mcp-server') + cinza(` · ${tools.length} ferramentas, todas somente leitura\n`));
for (const t of tools) console.log(`  ${ciano(t.name.padEnd(20))} ${cinza(t.title ?? '')}`);

async function chamar(pergunta: string, nome: string, args: Record<string, unknown>) {
  console.log(`\n${amarelo('❯')} ${negrito(pergunta)}`);
  console.log(cinza(`  ${nome}(${JSON.stringify(args)})`));
  const r = await cliente.callTool({ name: nome, arguments: args });
  const texto = (r.content as { text: string }[])[0]!.text;
  if (r.isError) {
    console.log(`  ${vermelho('✖ recusado:')} ${texto}`);
    return null;
  }
  return JSON.parse(texto);
}

const p = await chamar('Por que o pedido 010230 está travado?', 'consultar_pedido', { filial: '01', numero: '010230' });
console.log(`  ${p.status === 'LIBERADO' ? verde(p.status) : vermelho(p.status)} · cliente ${p.cliente} · ${brl(p.valorTotal)}`);
for (const d of p.diagnostico) console.log(`  ${verde('→')} ${d}`);

const c = await chamar('O Comercial Horizonte pode comprar mais?', 'consultar_cliente', { cliente: '000101' });
console.log(`  limite ${brl(c.credito.limite)} · em aberto ${brl(c.credito.titulosEmAberto)} · carteira ${brl(c.credito.pedidosEmCarteira)} · ${verde('livre ' + brl(c.credito.livre))}`);
for (const a of c.alertas) console.log(`  ${amarelo('!')} ${a}`);
console.log(cinza(`  documento entregue ao modelo: ${c.cliente.documento}`));

const e = await chamar('Tem disjuntor 20A na filial Sul?', 'consultar_estoque', { produto: 'EL0010', filiais: ['02'] });
for (const s of e.saldos) console.log(`  filial ${s.filial} · atual ${s.atual} · disponível ${s.disponivel} · após pedidos ${vermelho(String(s.disponivelAposPedidos))}`);
for (const a of e.avisos) console.log(`  ${amarelo('!')} ${a}`);

await chamar('E na filial 03?', 'consultar_estoque', { produto: 'EL0010', filiais: ['03'] });

console.log(cinza('\nCada chamada acima ficou registrada em auditoria-demo.jsonl\n'));
await cliente.close();
