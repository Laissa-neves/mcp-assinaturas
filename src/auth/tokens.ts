import { createHash, timingSafeEqual } from 'node:crypto';
import { isProfile, Profile } from './profiles';

const digest = (value: string) => createHash('sha256').update(value).digest();

// lê "token:perfil,token:perfil" e para na primeira entrada malformada
export function parseTokens(raw: string): Map<string, Profile> {
  const tokens = new Map<string, Profile>();
  for (const entry of raw.split(',').map((e) => e.trim()).filter(Boolean)) {
    const separator = entry.lastIndexOf(':');
    const token = entry.slice(0, separator);
    const profile = entry.slice(separator + 1);
    // sem os dois-pontos, o que sobra é o próprio token, e ele não pode aparecer na mensagem
    if (separator < 1) throw new Error('MCP_TOKENS: entrada inválida, use token:perfil');
    if (!isProfile(profile)) {
      throw new Error(`MCP_TOKENS: entrada inválida, use token:perfil (perfil ${profile || 'vazio'} não existe)`);
    }
    if (token.length < 16) throw new Error('MCP_TOKENS: cada token precisa de pelo menos 16 caracteres');
    tokens.set(token, profile);
  }
  return tokens;
}

export class TokenAuth {
  private entries: { hash: Buffer; profile: Profile }[];

  constructor(tokens: Map<string, Profile>) {
    this.entries = [...tokens].map(([token, profile]) => ({ hash: digest(token), profile }));
  }

  get size(): number {
    return this.entries.length;
  }

  // devolve o perfil do token, ou undefined se o cabeçalho não servir
  profileFor(authorization: string | undefined): Profile | undefined {
    const match = /^Bearer ([^\s]+)$/i.exec(authorization ?? '');
    if (!match) return undefined;

    const hash = digest(match[1]);
    let found: Profile | undefined;
    // compara com todos, em tempo constante, para não revelar nada pelo tempo de resposta
    for (const entry of this.entries) {
      if (timingSafeEqual(entry.hash, hash)) found = entry.profile;
    }
    return found;
  }
}
