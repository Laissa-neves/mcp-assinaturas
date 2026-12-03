export const PROFILES = ['leitura', 'atendimento', 'admin'] as const;
export type Profile = (typeof PROFILES)[number];

const consultas = ['buscar_cliente', 'listar_faturas', 'listar_chamados'];
const acoes = ['segunda_via_fatura', 'registrar_chamado'];

// ferramenta que não aparece aqui não é liberada para ninguém
const permissions: Record<Profile, readonly string[]> = {
  leitura: consultas,
  atendimento: [...consultas, ...acoes],
  admin: [...consultas, ...acoes, 'consultar_auditoria'],
};

export function isProfile(value: unknown): value is Profile {
  return PROFILES.includes(value as Profile);
}

export function canUse(profile: Profile, tool: string): boolean {
  return permissions[profile].includes(tool);
}
