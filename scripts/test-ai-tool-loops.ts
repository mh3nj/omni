import assert from 'node:assert/strict';

// Minimal browser globals so the shared Omni tools and store can run under Node.
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => (storage.has(key) ? storage.get(key)! : null),
  setItem: (key: string, value: string) => storage.set(key, String(value)),
  removeItem: (key: string) => storage.delete(key),
  clear: () => storage.clear(),
};
(globalThis as any).window = globalThis;
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).document = {
  createElement: () => ({ href: '', download: '', click() {} }),
  body: { appendChild() {}, removeChild() {} },
};
(URL as any).createObjectURL = () => 'blob:test';
(URL as any).revokeObjectURL = () => {};

type Provider = 'openai' | 'anthropic' | 'google';
let currentProvider: Provider = 'openai';
let expectedAmount = 0;
let calls = 0;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function toolCommand(): string {
  return `w ${expectedAmount}`;
}

(globalThis as any).fetch = async (input: any, init?: any) => {
  const url = String(input);
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(init?.headers || {})) headers[key.toLowerCase()] = String(value);
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  calls += 1;

  if (url.includes('api.openai.com')) {
    assert.equal(currentProvider, 'openai');
    assert.equal(headers['authorization'], 'Bearer test-openai-key');
    assert.equal(body.tools.length, 11);
    if (calls === 1) {
      return jsonResponse({
        choices: [
          {
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'quick_log', arguments: JSON.stringify({ command: toolCommand() }) },
                },
              ],
            },
          },
        ],
      });
    }
    const toolMessage = body.messages.find((m: any) => m.role === 'tool');
    assert.ok(toolMessage, 'OpenAI tool result message is sent');
    assert.equal(toolMessage.tool_call_id, 'call_1');
    assert.ok(String(toolMessage.content).includes(String(expectedAmount)));
    return jsonResponse({
      choices: [{ message: { role: 'assistant', content: `Logged ${expectedAmount} ml of water.` } }],
    });
  }

  if (url.includes('api.anthropic.com')) {
    assert.equal(currentProvider, 'anthropic');
    assert.equal(headers['x-api-key'], 'test-anthropic-key');
    assert.equal(headers['anthropic-version'], '2023-06-01');
    assert.equal(body.tools.length, 11);
    if (calls === 1) {
      return jsonResponse({
        content: [
          { type: 'text', text: 'Logging water.' },
          { type: 'tool_use', id: 'toolu_1', name: 'quick_log', input: { command: toolCommand() } },
        ],
      });
    }
    const last = body.messages[body.messages.length - 1];
    assert.equal(last.role, 'user');
    assert.equal(last.content[0].type, 'tool_result');
    assert.equal(last.content[0].tool_use_id, 'toolu_1');
    assert.ok(String(last.content[0].content).includes(String(expectedAmount)));
    assert.equal(last.content[0].is_error, false);
    return jsonResponse({ content: [{ type: 'text', text: `Logged ${expectedAmount} ml of water.` }] });
  }

  if (url.includes('generativelanguage.googleapis.com')) {
    assert.equal(currentProvider, 'google');
    assert.ok(url.includes('key=test-google-key'));
    assert.equal(body.tools[0].functionDeclarations.length, 11);
    if (calls === 1) {
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [{ functionCall: { name: 'quick_log', args: { command: toolCommand() } } }],
            },
          },
        ],
      });
    }
    const last = body.contents[body.contents.length - 1];
    assert.equal(last.role, 'user');
    const response = last.parts[0].functionResponse;
    assert.equal(response.name, 'quick_log');
    assert.ok(JSON.stringify(response.response).includes(String(expectedAmount)));
    return jsonResponse({
      candidates: [{ content: { parts: [{ text: `Logged ${expectedAmount} ml of water.` }] } }],
    });
  }

  throw new Error('Unexpected URL in mock fetch: ' + url);
};

const { defaultAISettings, sendMessage } = await import('../src/components/ai/aiUtils');
const { callOmniTool, omniTools } = await import('../src/utils/omniTools');
const { omniCore } = await import('../src/utils/omniCore');

async function runProviderTest(provider: Provider, amount: number) {
  storage.clear();
  currentProvider = provider;
  expectedAmount = amount;
  calls = 0;
  const settings = {
    ...defaultAISettings,
    defaultProvider: provider,
    enableTools: true,
    providers: {
      ...defaultAISettings.providers,
      [provider]: {
        ...defaultAISettings.providers[provider],
        apiKey: `test-${provider}-key`,
        model: provider === 'google' ? 'gemini-pro' : (defaultAISettings.providers[provider].model || ''),
      },
    },
  };
  const now = new Date().toISOString();
  const conversation = {
    id: `test-${provider}`,
    title: 'Tool loop test',
    messages: [{ role: 'user' as const, content: 'Log water for me.', timestamp: now }],
    provider,
    createdAt: now,
    updatedAt: now,
  };
  const result = await sendMessage(conversation, settings);
  assert.equal(calls, 2, `${provider} made two requests`);
  assert.equal(result, `Logged ${amount} ml of water.`);
  const water = JSON.parse(storage.get('omni_water') || '[]');
  assert.equal(water[0].amount, amount, `${provider} logged water`);
  const summary = await callOmniTool('health_summary', {});
  assert.equal(summary.water_today_ml, amount, `${provider} summary sees water`);
}

assert.equal(omniTools.length, 11, 'tool count');
await runProviderTest('openai', 250);
await runProviderTest('anthropic', 300);
await runProviderTest('google', 350);

// Notes and tasks tools must respect AI-readable consent unless full access is on.
storage.clear();
await omniCore.notes.create({ title: 'Private note', bodyMd: 'secret', aiReadable: false });
await omniCore.notes.create({ title: 'Shared note', bodyMd: 'ok', aiReadable: true });
await omniCore.tasks.create({ title: 'Private task', aiReadable: false });
await omniCore.tasks.create({ title: 'Shared task', aiReadable: true });

const notes = await callOmniTool('notes_list', {});
assert.deepEqual(notes.notes.map((n: any) => n.title), ['Shared note']);
const tasks = await callOmniTool('tasks_list', {});
assert.deepEqual(tasks.tasks.map((t: any) => t.title), ['Shared task']);
assert.equal(tasks.pending, 1);
const summary = await callOmniTool('health_summary', {});
assert.equal(summary.pending_tasks, 1);
assert.equal(summary.notes_count, 1);
await assert.rejects(() => callOmniTool('tasks_complete', { title: 'Private task' }));
const sharedDone = await callOmniTool('tasks_complete', { title: 'Shared task' });
assert.equal(sharedDone.task.status, 'done');

localStorage.setItem('omni_ai_full_access', 'true');
const allNotes = await callOmniTool('notes_list', {});
assert.equal(allNotes.notes.length, 2);
const allTasks = await callOmniTool('tasks_list', { include_done: true });
assert.equal(allTasks.tasks.length, 2);
const privateDone = await callOmniTool('tasks_complete', { title: 'Private task' });
assert.equal(privateDone.task.status, 'done');

console.log('AI_TOOL_LOOPS_OK: openai, anthropic, google, consent');
