import dotenv from 'dotenv';
import { isProfile, Profile } from './auth/profiles';

// no stdio, nada além do protocolo pode sair no stdout
dotenv.config({ quiet: true });

function int(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isNaN(value) ? fallback : value;
}

function transport(): 'stdio' | 'http' {
  const args = process.argv.slice(2);
  if (args.includes('--http')) return 'http';
  if (args.includes('--stdio')) return 'stdio';
  return process.env.MCP_TRANSPORT === 'http' ? 'http' : 'stdio';
}

function profile(): Profile {
  const value = process.env.MCP_PROFILE || 'leitura';
  if (!isProfile(value)) throw new Error(`MCP_PROFILE: perfil ${value} não existe`);
  return value;
}

export function loadConfig() {
  return {
    transport: transport(),
    profile: profile(),
    host: process.env.HOST || '127.0.0.1',
    port: int('PORT', 3100),
    tokens: process.env.MCP_TOKENS ?? '',
  };
}
