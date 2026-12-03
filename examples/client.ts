// Faz por MCP a mesma sequência que o agente-atendimento faz com as ferramentas embutidas.
//
//   npm run build && npm run example      stdio: inicia dist/server.js com o perfil atendimento
//   npm run example -- --http             HTTP: usa MCP_URL e MCP_TOKEN, com o servidor já no ar
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

function createTransport() {
  if (process.argv.includes('--http')) {
    const url = process.env.MCP_URL || 'http://127.0.0.1:3100/mcp';
    const token = process.env.MCP_TOKEN || 'tok_atendimento_exemplo';
    return new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
  }

  return new StdioClientTransport({
    command: process.execPath,
    args: [path.join(__dirname, '..', 'dist', 'server.js'), '--stdio'],
    env: { ...getDefaultEnvironment(), MCP_PROFILE: process.env.MCP_PROFILE || 'atendimento' },
  });
}

async function main() {
  const client = new Client({ name: 'exemplo-atendimento', version: '1.0.0' });
  await client.connect(createTransport());

  const call = async (name: string, input: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: input });
    const [content] = result.content as { type: string; text: string }[];
    if (result.isError) throw new Error(`${name}: ${content.text}`);
    console.log(`\n${name}(${JSON.stringify(input)})`);
    console.log(content.text);
    return JSON.parse(content.text);
  };

  const { tools } = await client.listTools();
  console.log('ferramentas liberadas para este perfil:');
  for (const tool of tools) console.log(`  ${tool.name}`);

  const { clientes } = await call('buscar_cliente', { termo: 'marina.duarte@exemplo.com' });
  const { faturas } = await call('listar_faturas', { cliente_id: clientes[0].id, status: 'aberta' });
  await call('segunda_via_fatura', { fatura_id: faturas[0].id });

  await client.close();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
