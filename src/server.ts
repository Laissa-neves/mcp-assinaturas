import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { AuditLog } from './audit';
import { parseTokens, TokenAuth } from './auth/tokens';
import { loadConfig } from './config';
import { Database } from './data/database';
import { createHttpApp } from './http';
import { createMcpServer } from './mcp/server';
import { createTools } from './tools';

async function main() {
  const config = loadConfig();
  const audit = new AuditLog();
  const tools = createTools(new Database(), audit);

  if (config.transport === 'http') {
    const auth = new TokenAuth(parseTokens(config.tokens));
    if (auth.size === 0) throw new Error('MCP_TOKENS: defina ao menos um token para usar o HTTP');

    const app = createHttpApp({ tools, audit, auth, host: config.host });
    app.listen(config.port, config.host, () => {
      console.error(`mcp-assinaturas em http://${config.host}:${config.port}/mcp (${auth.size} tokens)`);
    });
    return;
  }

  const server = createMcpServer({ tools, profile: config.profile, audit });
  await server.connect(new StdioServerTransport());
  console.error(`mcp-assinaturas em stdio (perfil ${config.profile})`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
