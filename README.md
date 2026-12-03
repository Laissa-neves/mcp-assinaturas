# MCP Assinaturas

Servidor [MCP](https://modelcontextprotocol.io) (Model Context Protocol) que expõe como ferramentas os clientes, as faturas e os chamados de um sistema de assinaturas. Cada conexão tem um perfil, e o perfil define quais ferramentas ela enxerga e pode chamar.

É uma versão de estudo, com dados fictícios, de um tipo de integração que já construí em produção. Usa o mesmo domínio e as mesmas ferramentas do [agente-atendimento](https://github.com/Laissa-neves/agente-atendimento), só que fora do agente, atrás de um protocolo padrão.

## O que faz

- **Ferramentas por MCP**: busca de cliente, faturas, segunda via e chamados ficam disponíveis para qualquer cliente MCP, sem código de integração por agente.
- **Dois transportes**: stdio, para o cliente que inicia o servidor como processo local, e Streamable HTTP, para acesso pela rede.
- **Autenticação**: no HTTP, token Bearer. Cada token pertence a um perfil. No stdio, o perfil vem de variável de ambiente.
- **Permissão por ferramenta**: a lista de ferramentas já chega filtrada pelo perfil, e a chamada de uma ferramenta fora do perfil é recusada mesmo que o cliente saiba o nome dela.
- **Entrada validada**: todo argumento passa por um schema Zod antes de tocar nos dados. O mesmo schema gera o JSON Schema que o cliente recebe.
- **Auditoria**: cada chamada gera uma linha de log com perfil, ferramenta e resultado (`ok`, `erro` ou `negado`).

## Stack

Node.js, TypeScript, SDK oficial do MCP (`@modelcontextprotocol/sdk`), Express, Zod, Vitest e GitHub Actions.

## Como rodar

```bash
cp .env.example .env
npm install
npm run build
```

### stdio

Quem inicia o servidor é o cliente MCP. Para ver funcionando sem configurar nada, rode o cliente de exemplo, que sobe o servidor com o perfil `atendimento`, lista as ferramentas e pede uma segunda via:

```bash
npm run example
```

Com outro perfil, a mesma sequência para na ferramenta que ele não pode usar:

```bash
MCP_PROFILE=leitura npm run example
```

### HTTP

```bash
npm run start:http
```

O servidor atende em `http://127.0.0.1:3100/mcp`. Os tokens de exemplo estão no `.env.example`.

```bash
curl -X POST http://127.0.0.1:3100/mcp \
  -H 'Authorization: Bearer tok_leitura_exemplo' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"buscar_cliente","arguments":{"termo":"marina"}}}'
```

O cliente de exemplo também fala HTTP, com o servidor já no ar:

```bash
npm run example -- --http
```

### Configuração

| Variável | Padrão | O que faz |
|---|---|---|
| `MCP_TRANSPORT` | `stdio` | `stdio` ou `http`. O argumento `--stdio` ou `--http` tem prioridade |
| `MCP_PROFILE` | `leitura` | Perfil da conexão no stdio |
| `MCP_TOKENS` | vazio | Tokens do HTTP, no formato `token:perfil`, separados por vírgula |
| `HOST` | `127.0.0.1` | Endereço do HTTP |
| `PORT` | `3100` | Porta do HTTP |

## Ferramentas

| Ferramenta | O que faz | leitura | atendimento | admin |
|---|---|:-:|:-:|:-:|
| `buscar_cliente` | Busca por nome, e-mail ou CPF e traz a assinatura | sim | sim | sim |
| `listar_faturas` | Lista as faturas de um cliente, com filtro por status | sim | sim | sim |
| `listar_chamados` | Lista os chamados abertos, com filtro por cliente | sim | sim | sim |
| `segunda_via_fatura` | Gera segunda via de fatura aberta ou vencida | | sim | sim |
| `registrar_chamado` | Abre um chamado para a equipe de suporte | | sim | sim |
| `consultar_auditoria` | Lista as últimas chamadas registradas | | | sim |

## Rotas HTTP

| Método | Rota | O que faz |
|---|---|---|
| `POST` | `/mcp` | Mensagens MCP (JSON-RPC). Exige `Authorization: Bearer <token>` |
| `GET` | `/health` | Situação do serviço, sem autenticação |

## Usando em um cliente MCP

Qualquer cliente que leia o bloco `mcpServers` consegue usar o servidor. O arquivo `examples/mcp.json` tem os dois formatos.

Por stdio, o cliente inicia o processo:

```json
{
  "mcpServers": {
    "assinaturas": {
      "command": "node",
      "args": ["/caminho/para/mcp-assinaturas/dist/server.js", "--stdio"],
      "env": { "MCP_PROFILE": "atendimento" }
    }
  }
}
```

Por HTTP, com o servidor já no ar:

```json
{
  "mcpServers": {
    "assinaturas": {
      "type": "http",
      "url": "http://127.0.0.1:3100/mcp",
      "headers": { "Authorization": "Bearer tok_atendimento_exemplo" }
    }
  }
}
```

## Usando com o agente-atendimento

No agente-atendimento, as ferramentas ficam dentro do próprio projeto: `createTools` devolve a lista e o loop chama `executeTool` no mesmo processo. Com este servidor, o agente deixa de ter as ferramentas e passa a ter só um cliente MCP:

```
antes    agente ──► executeTool ──► dados
depois   agente ──► cliente MCP ──► mcp-assinaturas ──► dados
                                    (perfil, validação, auditoria)
```

O loop do agente não muda. Trocam os dois pontos em que ele toca nas ferramentas:

1. **Descrição das ferramentas para o modelo.** Em vez de ler a lista local, o agente chama `listTools()` ao conectar. Cada item já vem com `name`, `description` e `inputSchema`, um JSON Schema como o que a API do modelo recebe.
2. **Execução.** Quando o modelo pede uma ferramenta, o agente chama `callTool({ name, arguments })` e devolve o texto do resultado ao modelo. `isError: true` vira resultado marcado como erro, do mesmo jeito que hoje.

```ts
const client = new Client({ name: 'agente-atendimento', version: '1.0.0' });
await client.connect(transport);

const { tools } = await client.listTools();
// tools vai na chamada ao modelo, no lugar da lista local

const result = await client.callTool({ name: call.name, arguments: call.input });
// result.content[0].text e result.isError voltam para o modelo
```

`examples/client.ts` faz essa sequência sem o modelo no meio: conecta, lista as ferramentas e chama `buscar_cliente`, `listar_faturas` e `segunda_via_fatura`, usando o resultado de uma na seguinte.

O que se ganha com a separação: as mesmas ferramentas servem a mais de um agente, o agente só recebe as ferramentas do perfil com que conectou, e a regra de quem pode o quê fica em um lugar só, fora do prompt e fora do agente.

## Como está organizado

```
src/
  server.ts          escolhe o transporte e sobe o servidor
  config.ts          variáveis de ambiente e argumentos
  mcp/server.ts      servidor MCP de uma conexão: lista filtrada, permissão e auditoria
  http.ts            Streamable HTTP com token Bearer
  auth/profiles.ts   perfis e as ferramentas de cada um
  auth/tokens.ts     leitura dos tokens e comparação em tempo constante
  tools/index.ts     as ferramentas, seus schemas e a execução com validação
  audit.ts           registro das chamadas
  data/database.ts   clientes, assinaturas e faturas fictícios, em memória
examples/
  client.ts          cliente MCP que lista as ferramentas e pede uma segunda via
  mcp.json           configuração para clientes que leem mcpServers
tests/               testes das ferramentas, das permissões, do HTTP e de ponta a ponta
```

Cada conexão ganha um servidor MCP próprio, criado já com o perfil dela. O servidor usa a classe `Server` do SDK, de nível mais baixo, com os handlers de `tools/list` e `tools/call` escritos à mão, porque é neles que entram o filtro e a recusa.

## Decisões e limites

- **A permissão é conferida duas vezes.** Filtrar a lista evita que o modelo tente o que não pode, mas não protege nada: o cliente pode chamar uma ferramenta pelo nome. Por isso a chamada confere o perfil de novo e responde com erro de protocolo, sem executar.
- **Ferramenta sem regra não é liberada.** Os perfis listam o que cada um pode usar. Uma ferramenta nova fica fechada para todos, inclusive `admin`, até entrar na lista.
- **Erro de negócio não é erro de protocolo.** Entrada inválida, cliente que não existe e fatura já paga voltam como resultado com `isError`, para o modelo ler e decidir o que fazer. Erro de protocolo fica para o que o cliente não deveria ter tentado.
- **HTTP sem sessão.** Cada requisição é autenticada e atendida por um servidor novo. Simplifica o código, mas não há notificações do servidor para o cliente.
- **A auditoria não guarda os argumentos.** Eles podem ter CPF e e-mail. Fica só perfil, ferramenta, resultado e horário, em stderr e nos últimos 500 registros em memória. No stdio, o stdout é do protocolo e nada mais pode ser escrito nele.
- **Tokens fixos.** Servem para mostrar a ligação entre token e perfil. Em produção, o caminho é OAuth, que o MCP já prevê, com expiração e revogação. O HTTP não sobe sem ao menos um token configurado.
- **O perfil é da conexão, não do atendente.** Não há usuário final. Um agente que atende várias pessoas precisaria repassar quem está logado para que as ferramentas limitassem também os dados.
- **Sem banco.** Os dados e os chamados ficam em memória e somem ao reiniciar. Não há limite de requisições.

## Testes

```bash
npm test
```

Os testes cobrem as ferramentas, a lista filtrada e a chamada negada em cada perfil, a autenticação HTTP (sem token, token inválido, cabeçalho errado) e um fluxo de ponta a ponta com o cliente do SDK ligado ao servidor por transporte em memória.
