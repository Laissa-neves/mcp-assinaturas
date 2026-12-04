import { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseTokens, TokenAuth } from '../src/auth/tokens';
import { createHttpApp } from '../src/http';
import { createContext } from './helpers';

const TOKENS = 'tok_leitura_teste:leitura,tok_atendimento_teste:atendimento';

let app: Express;
let context: ReturnType<typeof createContext>;

beforeEach(() => {
  context = createContext();
  app = createHttpApp({ tools: context.tools, audit: context.audit, auth: new TokenAuth(parseTokens(TOKENS)) });
});

const rpc = (method: string, params: unknown, authorization?: string) => {
  const req = request(app).post('/mcp').set('Accept', 'application/json, text/event-stream');
  if (authorization) req.set('Authorization', authorization);
  return req.send({ jsonrpc: '2.0', id: 1, method, params });
};

describe('autenticação', () => {
  it('recusa requisição sem token', async () => {
    const res = await rpc('tools/list', {});
    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(res.body.error.message).toBe('token ausente ou inválido');
  });

  it('recusa token que não existe', async () => {
    const res = await rpc('tools/list', {}, 'Bearer tok_inventado_teste');
    expect(res.status).toBe(401);
  });

  it('recusa cabeçalho que não é Bearer', async () => {
    const res = await rpc('tools/list', {}, 'Basic tok_leitura_teste');
    expect(res.status).toBe(401);
  });

  it('não executa nada nem registra auditoria sem autenticação', async () => {
    await rpc('tools/call', { name: 'buscar_cliente', arguments: { termo: 'marina' } });
    expect(context.written).toHaveLength(0);
  });
});

describe('com token válido', () => {
  it('lista as ferramentas do perfil do token', async () => {
    const leitura = await rpc('tools/list', {}, 'Bearer tok_leitura_teste');
    const atendimento = await rpc('tools/list', {}, 'Bearer tok_atendimento_teste');

    expect(leitura.status).toBe(200);
    expect(leitura.body.result.tools).toHaveLength(3);
    expect(atendimento.body.result.tools).toHaveLength(5);
  });

  it('chama uma ferramenta e registra a chamada', async () => {
    const res = await rpc(
      'tools/call',
      { name: 'buscar_cliente', arguments: { termo: 'bia.sampaio@exemplo.com' } },
      'Bearer tok_leitura_teste',
    );

    expect(JSON.parse(res.body.result.content[0].text).clientes[0].id).toBe('cli_3');
    expect(context.written).toEqual([expect.objectContaining({ profile: 'leitura', tool: 'buscar_cliente', result: 'ok' })]);
  });

  it('nega ferramenta fora do perfil do token', async () => {
    const res = await rpc(
      'tools/call',
      { name: 'segunda_via_fatura', arguments: { fatura_id: 'fat_103' } },
      'Bearer tok_leitura_teste',
    );

    expect(res.body.result).toBeUndefined();
    expect(res.body.error.message).toContain('não pode usar a ferramenta segunda_via_fatura');
    expect(context.written[0].result).toBe('negado');
  });
});

it('responde 405 para GET em /mcp', async () => {
  const res = await request(app).get('/mcp');
  expect(res.status).toBe(405);
});

describe('corpo inválido', () => {
  const raw = (body: string | Buffer) =>
    request(app).post('/mcp').set('Content-Type', 'application/json').set('Authorization', 'Bearer tok_leitura_teste').send(body);

  it('responde JSON quebrado no formato do protocolo, sem pilha', async () => {
    const res = await raw('{"jsonrpc": ');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ jsonrpc: '2.0', error: { code: -32700, message: 'JSON inválido' }, id: null });
    expect(res.text).not.toMatch(/node_modules|SyntaxError|at /);
  });

  it('recusa corpo acima do limite', async () => {
    const res = await raw(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { x: 'a'.repeat(200_000) } }));

    expect(res.status).toBe(413);
    expect(res.body.error.message).toBe('corpo grande demais');
  });
});

describe('parseTokens', () => {
  it('lê os pares token:perfil', () => {
    expect([...parseTokens(TOKENS)]).toEqual([
      ['tok_leitura_teste', 'leitura'],
      ['tok_atendimento_teste', 'atendimento'],
    ]);
  });

  it('recusa perfil desconhecido, entrada sem perfil e token curto', () => {
    expect(() => parseTokens('tok_qualquer_teste:gerente')).toThrow(/perfil gerente não existe/);
    expect(() => parseTokens('tok_sem_perfil_teste')).toThrow(/entrada inválida/);
    expect(() => parseTokens('abc:admin')).toThrow(/16 caracteres/);
  });

  it('não mostra o token quando faltam os dois-pontos', () => {
    let message = '';
    try {
      parseTokens('tok_sem_perfil_teste');
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('MCP_TOKENS: entrada inválida, use token:perfil');
  });
});
