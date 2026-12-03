import { expect, it } from 'vitest';
import { connect, text } from './helpers';

it('atende um pedido de segunda via de ponta a ponta', async () => {
  const { client, written } = await connect('atendimento');

  expect(client.getServerVersion()?.name).toBe('mcp-assinaturas');

  const { tools } = await client.listTools();
  const buscar = tools.find((tool) => tool.name === 'buscar_cliente');
  expect(buscar?.inputSchema.required).toEqual(['termo']);

  const busca = await client.callTool({ name: 'buscar_cliente', arguments: { termo: 'marina.duarte@exemplo.com' } });
  const cliente = JSON.parse(text(busca)).clientes[0];
  expect(cliente.assinatura.plano).toBe('Fibra 500');

  const lista = await client.callTool({ name: 'listar_faturas', arguments: { cliente_id: cliente.id, status: 'aberta' } });
  const fatura = JSON.parse(text(lista)).faturas[0];
  expect(fatura.id).toBe('fat_103');

  const segundaVia = await client.callTool({ name: 'segunda_via_fatura', arguments: { fatura_id: fatura.id } });
  expect(JSON.parse(text(segundaVia))).toEqual({
    fatura_id: 'fat_103',
    referencia: '2026-11',
    valor: '119,90',
    novo_vencimento: '2026-11-15',
    link: 'https://faturas.exemplo.com/2via/fat_103',
  });

  expect(written.map((entry) => `${entry.tool}:${entry.result}`)).toEqual([
    'buscar_cliente:ok',
    'listar_faturas:ok',
    'segunda_via_fatura:ok',
  ]);

  await client.close();
});
