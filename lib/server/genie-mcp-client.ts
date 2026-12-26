import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createTwiggyMcpServer } from './mcp-server';

export async function createGenieMcpClient(userId: string) {
  const server = createTwiggyMcpServer(userId);
  const client = new Client({ name: 'twiggy-genie', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  try {
    await client.connect(clientTransport);
  } catch (error) {
    await server.close();
    throw error;
  }

  return {
    async listTools() {
      return client.listTools();
    },
    async call(name: string, args: Record<string, unknown> = {}) {
      const result = await client.callTool({ name, arguments: args });
      const content: unknown[] = Array.isArray(result.content) ? result.content : [];
      const text = content.find((part): part is { type: 'text'; text: string } =>
        typeof part === 'object' && part !== null && 'type' in part && part.type === 'text' && 'text' in part && typeof part.text === 'string'
      );
      const data: unknown = text ? JSON.parse(text.text) : null;
      if (result.isError) {
        const message = data && typeof data === 'object' && 'error' in data ? String(data.error) : `${name} failed.`;
        throw new Error(message);
      }
      return data;
    },
    async close() {
      await client.close();
      await server.close();
    },
  };
}
