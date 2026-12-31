import type { AIConversation, AIMessage, AISettings, ProviderKey } from './types';
import { anthropicToolSchemas, callOmniTool, geminiToolSchemas, openAiToolSchemas } from '../../utils/omniTools';
export type { AIConversation, AIMessage, AISettings, ProviderKey };

// Default settings
export const defaultAISettings: AISettings = {
  providers: {
    openai: { apiKey: '', model: 'gpt-3.5-turbo' },
    anthropic: { apiKey: '', model: 'claude-3-haiku-20240307' },
    google: { apiKey: '', model: 'gemini-pro' },
    deepseek: { apiKey: '', model: 'deepseek-chat' },
    grok: { apiKey: '', model: 'grok-1' },
    openrouter: { apiKey: '', model: 'openrouter/auto' },
    groq: { apiKey: '', model: 'llama-3.3-70b-versatile' },
    mistral: { apiKey: '', model: 'mistral-small-latest' },
    together: { apiKey: '', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
    perplexity: { apiKey: '', model: 'sonar' },
    lmstudio: { apiKey: 'lm-studio', baseUrl: 'http://localhost:1234/v1', model: 'default' },
    ollama: { apiKey: 'ollama', baseUrl: 'http://localhost:11434/v1', model: '' },
    atomicchat: { apiKey: 'atomic-chat', baseUrl: 'http://127.0.0.1:1337/v1', model: 'default' },
    vllm: { apiKey: 'vllm', baseUrl: 'http://localhost:8000/v1', model: '' },
    llamacpp: { apiKey: 'llamacpp', baseUrl: 'http://localhost:8080/v1', model: '' },
    custom: { apiKey: '', baseUrl: '', model: '' },
  },
  defaultProvider: 'openai',
  maxTokens: 1000,
  temperature: 0.7,
  enableTools: true,
};

const STORAGE_KEYS = {
  CHATS: 'omni_ai_chats',
  SETTINGS: 'omni_ai_settings',
};

export const loadChats = (): AIConversation[] => {
  const data = localStorage.getItem(STORAGE_KEYS.CHATS);
  return data ? JSON.parse(data) : [];
};

export const saveChats = (chats: AIConversation[]) => {
  localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(chats));
};

export const loadSettings = (): AISettings => {
  const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
  if (!data) return defaultAISettings;
  try {
    const parsed = JSON.parse(data);
    return {
      ...defaultAISettings,
      ...parsed,
      providers: { ...defaultAISettings.providers, ...(parsed.providers || {}) },
      enableTools: parsed.enableTools !== false,
    };
  } catch {
    return defaultAISettings;
  }
};

export const saveSettings = (settings: AISettings) => {
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
};

export const createConversation = (provider: string): AIConversation => ({
  id: Date.now().toString(),
  title: 'New Chat',
  messages: [],
  provider,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

export const updateTitle = (messages: AIMessage[]): string => {
  const firstUserMsg = messages.find(m => m.role === 'user');
  if (!firstUserMsg) return 'New Chat';
  const content = firstUserMsg.content.trim();
  return content.length > 30 ? content.substring(0, 30) + '...' : content;
};

// Connection test for providers
export const testConnection = async (
  provider: string,
  settings: AISettings
): Promise<{ success: boolean; error?: string }> => {
  const providerSettings = settings.providers[provider as ProviderKey];
  if (!providerSettings) {
    return { success: false, error: 'Unknown provider' };
  }

  try {
    const testConv: AIConversation = {
      id: 'test',
      title: 'Test',
      messages: [{ role: 'user', content: 'Say hi in one word.', timestamp: new Date().toISOString() }],
      provider,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      await sendMessage(testConv, settings, controller.signal);
    } finally {
      clearTimeout(timeout);
    }
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Connection failed';
    return { success: false, error: msg };
  }
};

// API call with streaming support
export const sendMessage = async (
  conversation: AIConversation,
  settings: AISettings,
  abortSignal?: AbortSignal,
  onChunk?: (chunk: string) => void
): Promise<string> => {
  const provider = conversation.provider as ProviderKey;
  const providerSettings = settings.providers[provider];
  if (!providerSettings) {
    throw new Error('Unknown provider: ' + provider);
  }

  const messages = conversation.messages;
  const maxTokens = settings.maxTokens;
  const temperature = settings.temperature;
  const model = providerSettings.model || '';
  const useTools = settings.enableTools !== false;
  const token = providerSettings.apiKey || '';

  switch (provider) {
    case 'openai': {
      const url = 'https://api.openai.com/v1/chat/completions';
      const m = model || 'gpt-3.5-turbo';
      if (useTools) {
        try {
          return await callOpenAIWithTools(url, token, m, messages, maxTokens, temperature, abortSignal, onChunk);
        } catch (err) {
          toolFallbackCheck(err, abortSignal);
        }
      }
      return callOpenAICompatible(url, token, m, messages, maxTokens, temperature, abortSignal, onChunk);
    }
    case 'anthropic': {
      const m = model || 'claude-3-haiku-20240307';
      if (useTools) {
        try {
          return await callAnthropicWithTools(token, m, messages, maxTokens, temperature, abortSignal, onChunk);
        } catch (err) {
          toolFallbackCheck(err, abortSignal);
        }
      }
      return callAnthropic(token, m, messages, maxTokens, temperature, abortSignal, onChunk);
    }
    case 'google': {
      const m = model || 'gemini-pro';
      if (useTools) {
        try {
          return await callGoogleWithTools(token, m, messages, maxTokens, temperature, abortSignal, onChunk);
        } catch (err) {
          toolFallbackCheck(err, abortSignal);
        }
      }
      return callGoogle(token, m, messages, maxTokens, temperature, abortSignal, onChunk);
    }
    case 'deepseek': {
      const url = 'https://api.deepseek.com/chat/completions';
      const m = model || 'deepseek-chat';
      if (useTools) {
        try {
          return await callOpenAIWithTools(url, token, m, messages, maxTokens, temperature, abortSignal, onChunk);
        } catch (err) {
          toolFallbackCheck(err, abortSignal);
        }
      }
      return callOpenAICompatible(url, token, m, messages, maxTokens, temperature, abortSignal, onChunk);
    }
    case 'grok': {
      const url = 'https://api.x.ai/v1/chat/completions';
      const m = model || 'grok-1';
      if (useTools) {
        try {
          return await callOpenAIWithTools(url, token, m, messages, maxTokens, temperature, abortSignal, onChunk);
        } catch (err) {
          toolFallbackCheck(err, abortSignal);
        }
      }
      return callOpenAICompatible(url, token, m, messages, maxTokens, temperature, abortSignal, onChunk);
    }
    case 'openrouter':
    case 'groq':
    case 'mistral':
    case 'together':
    case 'perplexity': {
      const endpoints: Record<string, { url: string; model: string }> = {
        openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/auto' },
        groq: { url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile' },
        mistral: { url: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest' },
        together: { url: 'https://api.together.xyz/v1/chat/completions', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
        perplexity: { url: 'https://api.perplexity.ai/chat/completions', model: 'sonar' },
      };
      const endpoint = endpoints[provider];
      const m = model || endpoint.model;
      if (useTools) {
        try {
          return await callOpenAIWithTools(endpoint.url, token, m, messages, maxTokens, temperature, abortSignal, onChunk);
        } catch (err) {
          toolFallbackCheck(err, abortSignal);
        }
      }
      return callOpenAICompatible(endpoint.url, token, m, messages, maxTokens, temperature, abortSignal, onChunk);
    }
    case 'lmstudio':
    case 'ollama':
    case 'atomicchat':
    case 'vllm':
    case 'llamacpp':
    case 'custom': {
      const baseUrl = providerSettings.baseUrl;
      if (!baseUrl) {
        throw new Error('Base URL not set for provider: ' + provider);
      }
      let normalized = baseUrl.replace(/\/+$/, '');
      if (['lmstudio', 'ollama', 'atomicchat', 'vllm', 'llamacpp'].includes(provider) && !normalized.endsWith('/v1')) {
        normalized += '/v1';
      }
      const url = normalized + '/chat/completions';
      const key = providerSettings.apiKey || 'none';
      if (useTools) {
        try {
          return await callOpenAIWithTools(url, key, model, messages, maxTokens, temperature, abortSignal, onChunk, true);
        } catch (err) {
          toolFallbackCheck(err, abortSignal);
        }
      }
      if (onChunk) {
        try {
          return await callOpenAICompatible(url, key, model, messages, maxTokens, temperature, abortSignal, onChunk);
        } catch (err) {
          const fullText = await callOpenAICompatible(url, key, model, messages, maxTokens, temperature, abortSignal);
          const words = fullText.split(/(\s+)/);
          for (let i = 0; i < words.length; i++) {
            onChunk(words[i]);
          }
          return fullText;
        }
      }
      return callOpenAICompatible(url, key, model, messages, maxTokens, temperature, abortSignal);
    }
    default:
      throw new Error('Unsupported provider: ' + provider);
  }
};

// Anthropic (Claude)
async function callAnthropic(apiKey: string, model: string, messages: AIMessage[], maxTokens: number, temperature: number, signal?: AbortSignal, onChunk?: (chunk: string) => void): Promise<string> {
  const system = messages.find(m => m.role === 'system')?.content || '';
  const chatMessages = messages.filter(m => m.role !== 'system');

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      system: system,
      messages: chatMessages.map(m => ({ role: m.role, content: m.content })),
      max_tokens: maxTokens,
      temperature,
      stream: !!onChunk,
    }),
    signal,
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error?.message || 'Anthropic API error');
  }

  if (onChunk) {
    const reader = response.body?.getReader();
    if (!reader) throw new Error('No response body');
    const decoder = new TextDecoder();
    let fullText = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value);
      const lines = chunk.split('\n').filter(line => line.startsWith('data: '));
      for (const line of lines) {
        const data = line.slice(6);
        try {
          const parsed = JSON.parse(data);
          if (parsed.type === 'content_block_delta') {
            const text = parsed.delta?.text;
            if (text) {
              fullText += text;
              onChunk(text);
            }
          }
        } catch (_) {
          // ignore
        }
      }
    }
    return fullText;
  } else {
    const data = await response.json();
    return data.content?.[0]?.text || '';
  }
}

// Google Gemini
async function callGoogle(apiKey: string, model: string, messages: AIMessage[], maxTokens: number, temperature: number, signal?: AbortSignal, onChunk?: (chunk: string) => void): Promise<string> {
  const contents = messages.map(m => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));

  // For Gemini, the model name is part of the URL
  const modelPath = model || 'gemini-pro';
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelPath}:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents,
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
      },
    }),
    signal,
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error?.message || 'Google API error');
  }

  if (onChunk) {
    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const words = text.split(' ');
    for (let i = 0; i < words.length; i++) {
      onChunk(words[i] + (i < words.length - 1 ? ' ' : ''));
      await new Promise(r => setTimeout(r, 20));
    }
    return text;
  } else {
    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }
}

// Helper for OpenAI-compatible endpoints (OpenAI, DeepSeek, Grok, LM Studio, Ollama, Custom)
async function callOpenAICompatible(url: string, apiKey: string, model: string, messages: AIMessage[], maxTokens: number, temperature: number, signal?: AbortSignal, onChunk?: (chunk: string) => void): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey && apiKey !== 'none' && apiKey !== 'lm-studio' && apiKey !== 'ollama' && apiKey !== 'atomic-chat' && apiKey !== 'vllm' && apiKey !== 'llamacpp') {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const isLocal = url.includes('localhost') || url.includes('127.0.0.1') || url.includes('192.168.');
  const body: Record<string, unknown> = {
    model: model || 'default',
    messages: messages.map(m => ({ role: m.role, content: m.content })),
    temperature,
    stream: !!onChunk,
  };
  // Only include max_tokens for cloud providers; local models may not support it
  if (maxTokens > 0 && !isLocal) {
    body.max_tokens = maxTokens;
  }

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') throw new Error('Request timed out');
      // CORS or network error
      if (err.message.includes('Failed to fetch') || err.message.includes('NetworkError') || err.message.includes('CORS')) {
        throw new Error('Cannot connect to server. Make sure the server is running and allows connections from this app (CORS). Check the Base URL and try again.');
      }
    }
    throw err;
  }

  if (!response.ok) {
    let errorMsg = 'API error';
    try {
      const error = await response.json();
      errorMsg = error.error?.message || error.message || errorMsg;
    } catch (_) { /* ignore parse error */ }
    throw new Error(errorMsg);
  }

  if (onChunk) {
    const reader = response.body?.getReader();
    if (!reader) throw new Error('No response body');
    const decoder = new TextDecoder();
    let fullText = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value);
      const lines = chunk.split('\n').filter(line => line.startsWith('data: '));
      for (const line of lines) {
        const data = line.slice(6);
        if (data === '[DONE]') continue;
        try {
          const parsed = JSON.parse(data);
          const content = parsed.choices[0]?.delta?.content;
          if (content) {
            fullText += content;
            onChunk(content);
          }
        } catch (_) {
          // ignore
        }
      }
    }
    return fullText;
  } else {
    const data = await response.json();
    return data.choices[0]?.message?.content || '';
  }
}

// ── Tool calling loops (Omni tools: health data, tasks, notes, reports) ──

async function runTool(name: string, args: Record<string, unknown>): Promise<{ result: Record<string, unknown>; isError: boolean }> {
  try {
    const result = await callOmniTool(name, args);
    return { result, isError: result.ok === false };
  } catch (err) {
    return { result: { ok: false, error: err instanceof Error ? err.message : String(err) }, isError: true };
  }
}

function emitChunks(onChunk: ((chunk: string) => void) | undefined, text: string) {
  if (!onChunk || !text) return;
  const words = text.split(' ');
  words.forEach((word, i) => onChunk(i === words.length - 1 ? word : word + ' '));
}

async function postToolJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  signal?: AbortSignal
): Promise<any> {
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
  let data: any = null;
  try {
    data = await response.json();
  } catch (_) {
    // ignore parse errors
  }
  if (!response.ok) {
    const message =
      data?.error?.message ||
      (typeof data?.error === 'string' ? data.error : '') ||
      data?.message ||
      `API error (${response.status})`;
    throw new Error(message);
  }
  return data || {};
}

async function callOpenAIWithTools(
  url: string,
  apiKey: string,
  model: string,
  messages: AIMessage[],
  maxTokens: number,
  temperature: number,
  signal?: AbortSignal,
  onChunk?: (chunk: string) => void,
  isLocal = false
): Promise<string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey && apiKey !== 'none' && apiKey !== 'lm-studio' && apiKey !== 'ollama' && apiKey !== 'atomic-chat' && apiKey !== 'vllm' && apiKey !== 'llamacpp') {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  const chat: any[] = messages.map((m) => ({ role: m.role, content: m.content }));
  let finalText = '';
  for (let round = 0; round < 12; round++) {
    const body: Record<string, unknown> = {
      model: model || 'default',
      messages: chat,
      temperature,
      stream: false,
      tools: openAiToolSchemas(),
      tool_choice: 'auto',
    };
    if (maxTokens > 0 && !isLocal) body.max_tokens = maxTokens;
    const data = await postToolJson(url, headers, body, signal);
    const message = data.choices?.[0]?.message;
    if (!message) break;
    const toolCalls: any[] = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    const content = typeof message.content === 'string' ? message.content : '';
    if (!toolCalls.length) {
      finalText = content;
      break;
    }
    chat.push({ role: 'assistant', content, tool_calls: toolCalls });
    for (const call of toolCalls) {
      const name = call.function?.name || '';
      let args: Record<string, unknown> = {};
      let parseError = '';
      try {
        const raw = call.function?.arguments;
        if (typeof raw === 'string' && raw.trim()) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') args = parsed;
        } else if (raw && typeof raw === 'object') {
          args = raw;
        }
      } catch (_) {
        parseError = `Invalid JSON arguments for tool ${name}`;
      }
      const toolResult = parseError
        ? { ok: false, error: parseError }
        : (await runTool(name, args)).result;
      chat.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(toolResult) });
    }
    if (round === 11) finalText = content || 'I could not finish the tool steps. Please try again.';
  }
  emitChunks(onChunk, finalText);
  return finalText;
}

async function callAnthropicWithTools(
  apiKey: string,
  model: string,
  messages: AIMessage[],
  maxTokens: number,
  temperature: number,
  signal?: AbortSignal,
  onChunk?: (chunk: string) => void
): Promise<string> {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const chat: any[] = messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: m.content }));
  const headers = {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
  };
  let finalText = '';
  for (let round = 0; round < 12; round++) {
    const body: Record<string, unknown> = {
      model,
      messages: chat,
      max_tokens: maxTokens,
      temperature,
      tools: anthropicToolSchemas(),
    };
    if (system) body.system = system;
    const data = await postToolJson('https://api.anthropic.com/v1/messages', headers, body, signal);
    const blocks: any[] = Array.isArray(data.content) ? data.content : [];
    const toolUses = blocks.filter((block) => block.type === 'tool_use');
    const text = blocks.filter((block) => block.type === 'text').map((block) => block.text || '').join('');
    if (!toolUses.length) {
      finalText = text;
      break;
    }
    chat.push({ role: 'assistant', content: blocks });
    const results: any[] = [];
    for (const block of toolUses) {
      const { result, isError } = await runTool(String(block.name || ''), block.input && typeof block.input === 'object' ? block.input : {});
      results.push({
        type: 'tool_result',
        tool_use_id: block.id,
        content: JSON.stringify(result),
        is_error: isError,
      });
    }
    chat.push({ role: 'user', content: results });
    if (round === 11) finalText = text || 'I could not finish the tool steps. Please try again.';
  }
  emitChunks(onChunk, finalText);
  return finalText;
}

async function callGoogleWithTools(
  apiKey: string,
  model: string,
  messages: AIMessage[],
  maxTokens: number,
  temperature: number,
  signal?: AbortSignal,
  onChunk?: (chunk: string) => void
): Promise<string> {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const chat: any[] = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] }));
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model || 'gemini-pro'}:generateContent?key=${apiKey}`;
  let finalText = '';
  for (let round = 0; round < 12; round++) {
    const body: Record<string, unknown> = {
      contents: chat,
      generationConfig: { temperature, maxOutputTokens: maxTokens },
      tools: [{ functionDeclarations: geminiToolSchemas() }],
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const data = await postToolJson(url, { 'Content-Type': 'application/json' }, body, signal);
    const candidate = data.candidates?.[0];
    if (!candidate) break;
    const parts: any[] = Array.isArray(candidate.content?.parts) ? candidate.content.parts : [];
    const calls = parts.filter((part) => part.functionCall);
    const text = parts.filter((part) => typeof part.text === 'string').map((part) => part.text).join('');
    if (!calls.length) {
      finalText = text;
      break;
    }
    chat.push({ role: 'model', parts });
    const functionResponses: any[] = [];
    for (const part of calls) {
      const name = String(part.functionCall?.name || '');
      const input = part.functionCall?.args && typeof part.functionCall.args === 'object' ? part.functionCall.args : {};
      const { result } = await runTool(name, input);
      functionResponses.push({ functionResponse: { name, response: result } });
    }
    chat.push({ role: 'user', parts: functionResponses });
    if (round === 11) finalText = text || 'I could not finish the tool steps. Please try again.';
  }
  emitChunks(onChunk, finalText);
  return finalText;
}

function toolFallbackCheck(err: unknown, signal?: AbortSignal): void {
  if (signal?.aborted) throw err;
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  const unsupported =
    msg.includes('tool') || msg.includes('function') || msg.includes('unsupported') || msg.includes('not supported');
  if (!unsupported) throw err;
}

