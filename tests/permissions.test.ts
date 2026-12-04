import { describe, expect, it } from 'vitest';
import { canUse } from '../src/auth/profiles';
import { connect, text } from './helpers';

const toolNames = async (profile: Parameters<typeof connect>[0]) => {
  const { client } = await connect(profile);
  const { tools } = await client.listTools();
  return tools.map((tool) => tool.name).sort();
};

describe('lista de ferramentas por perfil', () => {
  it('leitura recebe só as consultas', async () => {
    expect(await toolNames('leitura')).toEqual(['buscar_cliente', 'listar_chamados', 'listar_faturas']);
  });

  it('atendimento recebe também segunda via e abertura de chamado', async () => {
    expect(await toolNames('atendimento')).toEqual([
      'buscar_cliente',
      'listar_chamados',
      'listar_faturas',
      'registrar_chamado',
      'segunda_via_fatura',
    ]);
  });

  it('admin recebe todas', async () => {
    const names = await toolNames('admin');
    expect(names).toHaveLength(6);
    expect(names).toContain('consultar_auditoria');
  });

  it('ferramenta sem regra não é liberada para ninguém', () => {
    expect(canUse('admin', 'apagar_cliente')).toBe(false);
  });
});

describe('chamada de ferramenta', () => {
  const chamado = { cliente_id: 'cli_1', assunto: 'Cancelamento', descricao: 'Cliente pediu o cancelamento do plano.' };

  it('recusa ferramenta fora do perfil, mesmo chamada pelo nome', async () => {
    const { client, db, written } = await connect('leitura');

    await expect(client.callTool({ name: 'registrar_chamado', arguments: chamado })).rejects.toThrow(
      /perfil leitura não pode usar a ferramenta registrar_chamado/,
    );
    expect(db.listChamados()).toHaveLength(0);
    expect(written).toEqual([expect.objectContaining({ profile: 'leitura', tool: 'registrar_chamado', result: 'negado' })]);
  });

  it('atendimento não consulta a auditoria', async () => {
    const { client } = await connect('atendimento');
    await expect(client.callTool({ name: 'consultar_auditoria', arguments: {} })).rejects.toThrow(/não pode usar/);
  });

  it('executa a ferramenta permitida e registra ok', async () => {
    const { client, db, written } = await connect('atendimento');

    const result = await client.callTool({ name: 'registrar_chamado', arguments: chamado });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(text(result))).toEqual({ chamado_id: 'cha_1', prioridade: 'normal' });
    expect(db.listChamados()).toHaveLength(1);
    expect(written).toEqual([
      { at: '2026-11-12T12:00:00.000Z', profile: 'atendimento', tool: 'registrar_chamado', result: 'ok' },
    ]);
  });

  it('entrada inválida volta como erro da ferramenta e é registrada', async () => {
    const { client, written } = await connect('leitura');

    const result = await client.callTool({ name: 'listar_faturas', arguments: { cliente_id: '1 OR 1=1' } });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('entrada inválida');
    expect(written[0].result).toBe('erro');
  });

  it('ferramenta que não existe volta como erro', async () => {
    const { client, written } = await connect('admin');

    const result = await client.callTool({ name: 'apagar_cliente', arguments: {} });
    expect(result.isError).toBe(true);
    expect(text(result)).toBe('ferramenta desconhecida: apagar_cliente');
    expect(written[0].result).toBe('erro');
  });

  it('nome inventado não entra na auditoria como chegou', async () => {
    const { client, written } = await connect('admin');

    await client.callTool({ name: 'x\n[auditoria] perfil=admin ferramenta=abrir_chamado resultado=ok', arguments: {} });
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ tool: 'desconhecida', result: 'erro' });
  });
});
