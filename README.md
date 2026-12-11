# protheus-mcp-server

[![CI](https://github.com/JHMEURER/protheus-mcp-server/actions/workflows/ci.yml/badge.svg)](https://github.com/JHMEURER/protheus-mcp-server/actions/workflows/ci.yml)
![MCP](https://img.shields.io/badge/MCP-servidor-000000)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![TLPP](https://img.shields.io/badge/TLPP-REST-003B73)
![Testes](https://img.shields.io/badge/node:test-26_testes-6E9F18)

**Servidor [MCP](https://modelcontextprotocol.io) que deixa um assistente de IA (Claude, Copilot, Cursor...) consultar o TOTVS Protheus com segurança.** O usuário pergunta "por que o pedido 010230 está travado?" e a IA responde com dados do ERP, sem ninguém abrir o SIGAFAT.

![Demonstração](docs/demo.png)

O foco é o que separa um experimento de algo que dá para ligar num ERP de verdade:

- **Somente leitura.** Não existe ferramenta de gravação para o modelo chamar por engano. Todas declaram `readOnlyHint`.
- **Filiais liberadas.** O modelo só enxerga as filiais configuradas. A regra é conferida no servidor MCP e de novo no TLPP.
- **Limite de chamadas.** Uma janela deslizante por ferramenta impede que um agente em loop derrube o AppServer.
- **Teto de linhas.** Nenhuma consulta despeja a tabela inteira no contexto do modelo.
- **Dado sensível mascarado.** O CNPJ chega como `12.345.***/0001-**`.
- **Auditoria.** Uma linha JSON por chamada, com ferramenta, filtros, resultado, linhas e duração.
- **Erro sem vazamento.** `ORA-00942` vai para o log. O modelo recebe uma mensagem que ele consegue explicar ao usuário.
- **Entrada validada.** Códigos fora do formato são barrados pelo schema antes de qualquer consulta, e o TLPP usa só SQL parametrizado.

---

## O que a IA consegue responder

| Ferramenta | Pergunta típica | Origem |
|---|---|---|
| `buscar_produtos` | "qual o código do disjuntor 20A?" | SB1 |
| `consultar_estoque` | "tem disjuntor na filial Sul?" | SB2, com disponível e disponível após pedidos já calculados |
| `consultar_cliente` | "o cliente X pode comprar mais?" | SA1 + SE1 + SC5, com crédito livre e alertas |
| `titulos_em_aberto` | "o que está vencido desse cliente?" | SE1, com dias de atraso |
| `listar_pedidos` | "quais pedidos estão bloqueados por crédito?" | SC5, com status interpretado |
| `consultar_pedido` | "por que o pedido não andou?" | SC5/SC6/SC9 com **diagnóstico**: falta de saldo item a item ou motivo do bloqueio de crédito |

Além das ferramentas, o servidor expõe:

- o recurso `protheus://glossario`, que explica status, campos e cálculos para o modelo;
- dois prompts prontos, `diagnosticar_pedido` e `analise_de_credito`.

> **As contas ficam no servidor, não no modelo.** Disponível, dias de atraso e crédito livre chegam prontos. A IA interpreta, mas não faz aritmética com dinheiro.

## Arquitetura

```mermaid
flowchart LR
    U[Usuário] --> IA[Assistente de IA<br/>Claude · Copilot · Cursor]
    IA <-->|MCP · stdio| S
    subgraph S [protheus-mcp-server]
      direction TB
      F[Ferramentas<br/>validação zod] --> G[Guarda<br/>limite · filiais · auditoria · máscara]
      G --> P{{ProtheusApi}}
    end
    P -->|modo simulado| M[(Dados em memória)]
    P -->|modo rest| R[Endpoints TLPP<br/>McpConsultas.tlpp]
    R --> DB[(SB1 · SB2 · SA1<br/>SC5 · SC6 · SC9 · SE1)]
```

## Rodando

Precisa de Node 22.18 ou mais novo. O TypeScript roda direto, sem build.

```bash
npm install
npm run demo      # sobe o servidor e faz as consultas da imagem acima
npm test          # 26 testes
```

### No Claude Code

O repositório já traz um [`.mcp.json`](.mcp.json). Abra a pasta no Claude Code, aprove o servidor `protheus` e pergunte:

> Por que o pedido 010230 da filial 01 está travado?

### No Claude Desktop (ou outro cliente MCP)

```json
{
  "mcpServers": {
    "protheus": {
      "command": "node",
      "args": ["/caminho/protheus-mcp-server/src/index.ts"],
      "env": { "MCP_FILIAIS": "01,02" }
    }
  }
}
```

Para inspecionar as ferramentas sem IA, use `npm run inspector`, que abre o MCP Inspector.

## Configuração

| Variável | Padrão | Para quê |
|---|---|---|
| `PROTHEUS_MODO` | `simulado` | `simulado` (dados em memória) ou `rest` |
| `PROTHEUS_URL` | | URL do REST do AppServer, ex.: `http://erp:8181/rest` |
| `PROTHEUS_USUARIO` / `PROTHEUS_SENHA` | | Usuário de serviço só com acesso às rotas de consulta |
| `PROTHEUS_TIMEOUT_MS` | `15000` | Timeout de cada chamada ao ERP |
| `MCP_FILIAIS` | `01,02` | Filiais que o modelo pode consultar |
| `MCP_MAX_LINHAS` | `50` | Teto de linhas por resposta |
| `MCP_LIMITE_POR_MINUTO` | `30` | Chamadas por ferramenta por minuto |
| `MCP_MASCARAR_DOCUMENTOS` | `true` | Mascara CNPJ/CPF |
| `MCP_AUDITORIA` | stderr | Arquivo JSONL de auditoria |

> No transporte stdio, `stdout` é o canal do protocolo. Todo log e toda auditoria vão para `stderr` ou arquivo.

## Modo REST: o lado Protheus

[`protheus/McpConsultas.tlpp`](protheus/McpConsultas.tlpp) traz os endpoints REST em TLPP, com annotations, que o modo `rest` consome:

| Endpoint | Tabelas |
|---|---|
| `GET /api/mcp/v1/produtos?termo=&limite=` | SB1 |
| `GET /api/mcp/v1/produtos/:codigo` | SB1 |
| `GET /api/mcp/v1/produtos/:codigo/saldos?filiais=` | SB2 |
| `GET /api/mcp/v1/clientes/:codigo/:loja` | SA1 |
| `GET /api/mcp/v1/clientes/:codigo/:loja/titulos?filiais=` | SE1 |
| `GET /api/mcp/v1/pedidos?filiais=&cliente=&status=&desde=&limite=` | SC5 + SC6 + SC9 |
| `GET /api/mcp/v1/pedidos/:filial/:numero` | SC5 + SC6 + SC9 |

- Todas as consultas usam `FWExecStatement` com parâmetros. Nenhum valor do request é concatenado no SQL.
- O status do pedido sai da SC9. `C9_BLCRED` preenchido indica bloqueio de crédito e `C9_BLEST` preenchido indica bloqueio de estoque. Liberação sem bloqueio é `LIBERADO`, e `C5_NOTA` indica faturado.
- As filiais pedidas são conferidas contra o `MV_XMCPFIL` e o teto de linhas vem do `MV_XMCPMAX`. O ERP não confia no cliente.
- Do lado Node, a resposta é validada com zod. Se o JSON vier fora do contrato, a consulta falha com uma mensagem clara em vez de entregar lixo ao modelo.

> O fonte TLPP não foi compilado neste repositório (não há AppServer no CI). O modo `rest` tem testes com `fetch` simulado cobrindo URL, autenticação, 404, 401, timeout e resposta fora do contrato.

## Testes

```bash
npm test
```

São 26 testes com `node:test`. Os testes de ferramenta sobem cliente e servidor MCP em memória (`InMemoryTransport`) e chamam as ferramentas como um assistente chamaria. Eles cobrem:

- diagnóstico de bloqueio de estoque e de crédito;
- cálculo de crédito livre e de dias de atraso;
- filial não liberada;
- limite de chamadas com janela deslizante;
- entrada maliciosa barrada pelo schema;
- erro do ERP que não vaza para o modelo;
- máscara de documento e auditoria;
- cliente REST.

## Estrutura

```
src/
  index.ts              entrada stdio
  servidor.ts           McpServer, instruções, recurso e prompts
  config.ts             variáveis de ambiente validadas
  ferramentas/
    base.ts             registro com limite, auditoria e tratamento de erro
    estoque.ts          buscar_produtos, consultar_estoque
    clientes.ts         consultar_cliente, titulos_em_aberto
    pedidos.ts          listar_pedidos, consultar_pedido (com diagnóstico)
  protheus/
    api.ts              contrato ProtheusApi (só leitura)
    tipos.ts            schemas zod dos dados do ERP
    rest.ts             cliente dos endpoints TLPP
    simulado.ts         empresa fictícia em memória
  seguranca/
    auditoria.ts  limite.ts  mascara.ts
protheus/
  McpConsultas.tlpp     endpoints REST de leitura em TLPP
```

## Outros projetos da série

- [**protheus-queue-bridge**](https://github.com/JHMEURER/protheus-queue-bridge): fila assíncrona entre APIs e o Protheus (MsExecAuto) com idempotência e retentativa
- [**protheus-queue-monitor**](https://github.com/JHMEURER/protheus-queue-monitor): painel em Angular + PO UI para operar essa fila ([demo](https://jhmeurer.github.io/protheus-queue-monitor/))

---

Feito por **João Henrique Meurer** · [LinkedIn](https://www.linkedin.com/in/joaomeurer)
