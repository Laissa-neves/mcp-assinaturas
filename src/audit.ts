import { Profile } from './auth/profiles';

export type AuditResult = 'ok' | 'erro' | 'negado';

export interface AuditEntry {
  at: string;
  profile: Profile;
  tool: string;
  result: AuditResult;
}

// uma linha por chamada, em stderr: no stdio, o stdout é do protocolo
const toStderr = (entry: AuditEntry) => {
  console.error(`[auditoria] ${entry.at} perfil=${entry.profile} ferramenta=${entry.tool} resultado=${entry.result}`);
};

export class AuditLog {
  private entries: AuditEntry[] = [];

  constructor(
    private write: (entry: AuditEntry) => void = toStderr,
    private now: () => Date = () => new Date(),
    private limit = 500,
  ) {}

  // os argumentos da chamada ficam de fora, porque podem ter CPF e e-mail
  record(profile: Profile, tool: string, result: AuditResult): void {
    const entry = { at: this.now().toISOString(), profile, tool, result };
    this.entries.push(entry);
    if (this.entries.length > this.limit) this.entries.shift();
    this.write(entry);
  }

  list(limit = 50): AuditEntry[] {
    return this.entries.slice(-limit).reverse();
  }
}
