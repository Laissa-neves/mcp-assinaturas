import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ErrorRequestHandler, Express, Response } from 'express';
import { AuditLog } from './audit';
import { TokenAuth } from './auth/tokens';
import { createMcpServer } from './mcp/server';
import { Tool } from './tools';

export interface HttpAppOptions {
  tools: Tool[];
  audit: AuditLog;
  auth: TokenAuth;
  host?: string;
}

const rpcError = (res: Response, status: number, message: string, code = -32000) =>
  res.status(status).json({ jsonrpc: '2.0', error: { code, message }, id: null });

// corpo que o leitor de JSON recusou: responde no formato do protocolo, sem página de erro nem pilha
const bodyError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) return;
  const status = typeof error?.status === 'number' ? error.status : 500;
  if (status === 413) rpcError(res, 413, 'corpo grande demais');
  else if (status >= 400 && status < 500) rpcError(res, 400, 'JSON inválido', -32700);
  else {
    console.error('falha ao ler a requisição:', error);
    rpcError(res, 500, 'erro interno');
  }
};

export function createHttpApp({ tools, audit, auth, host }: HttpAppOptions): Express {
  // já vem com leitura de JSON e, em endereço local, validação do cabeçalho Host
  const app = createMcpExpressApp({ host });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // sem sessão: cada requisição é autenticada e atendida por um servidor novo, com o perfil do token
  app.post('/mcp', async (req, res) => {
    const profile = auth.profileFor(req.headers.authorization);
    if (!profile) {
      res.set('WWW-Authenticate', 'Bearer');
      rpcError(res, 401, 'token ausente ou inválido');
      return;
    }

    const server = createMcpServer({ tools, profile, audit });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('falha ao atender requisição MCP:', error);
      if (!res.headersSent) rpcError(res, 500, 'erro interno');
    }
  });

  // GET e DELETE só fazem sentido com sessão
  app.all('/mcp', (_req, res) => {
    res.set('Allow', 'POST');
    rpcError(res, 405, 'método não permitido');
  });

  app.use(bodyError);

  return app;
}
