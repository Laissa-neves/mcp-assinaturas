import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { AuditEntry, AuditLog } from '../src/audit';
import { Profile } from '../src/auth/profiles';
import { Database } from '../src/data/database';
import { createMcpServer } from '../src/mcp/server';
import { createTools } from '../src/tools';

export const NOW = new Date('2026-11-12T12:00:00Z');

// monta dados, auditoria e ferramentas novos para cada teste
export function createContext() {
  const written: AuditEntry[] = [];
  const db = new Database();
  const audit = new AuditLog((entry) => written.push(entry), () => NOW);
  const tools = createTools(db, audit, () => NOW);
  return { db, audit, tools, written };
}

// liga um cliente do SDK a um servidor do perfil, sem rede
export async function connect(profile: Profile, context = createContext()) {
  const server = createMcpServer({ tools: context.tools, profile, audit: context.audit });
  const client = new Client({ name: 'testes', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, ...context };
}

export function text(result: Awaited<ReturnType<Client['callTool']>>): string {
  const content = result.content as { type: string; text: string }[];
  return content[0].text;
}
