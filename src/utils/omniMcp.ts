import { callOmniTool, mcpToolSchemas } from './omniTools';

const PROTOCOL_VERSION = '2025-03-26';

function result(id: unknown, body: Record<string, unknown>) {
  return { jsonrpc: '2.0', id: id ?? 0, result: body };
}

function error(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? 0, error: { code, message } };
}

/** Handles one MCP JSON-RPC request for a desktop bridge or other transport. */
export async function handleOmniMcpRequest(request: any): Promise<Record<string, any> | null> {
  const id = request?.id;
  const method = String(request?.method || '');
  const params = request?.params && typeof request.params === 'object' ? request.params : {};
  if (request?.jsonrpc !== '2.0' || !method) {
    return id == null ? null : error(id, -32600, 'Invalid Request');
  }
  if (method === 'initialize') {
    const requested = String(params.protocolVersion || '');
    return result(id, {
      protocolVersion: requested || PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'omni', version: '3.1.0' },
      instructions:
        'Omni health tracker. Use tools to read and update health records, tasks, notes, and doctor reports for the user.',
    });
  }
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return null;
  if (method === 'ping') return result(id, {});
  if (method === 'tools/list') return result(id, { tools: mcpToolSchemas() });
  if (method === 'resources/list') return result(id, { resources: [] });
  if (method === 'prompts/list') return result(id, { prompts: [] });
  if (method === 'tools/call') {
    const name = String(params.name || '');
    const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    if (!name) return id == null ? null : error(id, -32602, 'Tool name is required');
    try {
      const output = await callOmniTool(name, args);
      return result(id, {
        content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
        isError: output.ok === false,
      });
    } catch (err) {
      return result(id, {
        content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        isError: true,
      });
    }
  }
  if (method.startsWith('notifications/')) return null;
  return error(id, -32601, `Method not found: ${method}`);
}
