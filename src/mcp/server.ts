import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { AuditLog } from '../audit';
import { canUse, Profile } from '../auth/profiles';
import { executeTool, Tool } from '../tools';

export interface McpServerOptions {
  tools: Tool[];
  profile: Profile;
  audit: AuditLog;
}

const UNKNOWN_TOOL = 'desconhecida';

// um servidor por conexão, já preso ao perfil de quem conectou
export function createMcpServer({ tools, profile, audit }: McpServerOptions): Server {
  const server = new Server({ name: 'mcp-assinaturas', version: '1.0.0' }, { capabilities: { tools: {} } });
  const allowed = tools.filter((tool) => canUse(profile, tool.name));

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: allowed.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: z.toJSONSchema(tool.schema) as { type: 'object'; [key: string]: unknown },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: input } = request.params;

    // a lista filtrada não basta: o cliente pode chamar pelo nome uma ferramenta que não recebeu
    const exists = tools.some((tool) => tool.name === name);
    if (exists && !canUse(profile, name)) {
      audit.record(profile, name, 'negado');
      throw new McpError(ErrorCode.InvalidRequest, `o perfil ${profile} não pode usar a ferramenta ${name}`);
    }

    const result = executeTool(allowed, name, input ?? {});
    // nome que não existe vem de quem chamou e não vai para o registro como chegou
    audit.record(profile, exists ? name : UNKNOWN_TOOL, result.ok ? 'ok' : 'erro');
    return { content: [{ type: 'text', text: result.content }], isError: !result.ok };
  });

  return server;
}
