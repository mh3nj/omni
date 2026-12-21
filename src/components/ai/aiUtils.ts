import type { AIConversation, AIMessage, AISettings, ProviderKey } from './types';
export type { AIConversation, AIMessage, AISettings, ProviderKey };

// Default settings
export const defaultAISettings: AISettings = {
  providers: {
    openai: { apiKey: '', model: 'gpt-3.5-turbo' },
    anthropic: { apiKey: '', model: 'claude-3-haiku-20240307' },
    google: { apiKey: '', model: 'gemini-pro' },
    deepseek: { apiKey: '', model: 'deepseek-chat' },
    grok: { apiKey: '', model: 'grok-1' },
    lmstudio: { apiKey: 'lm-studio', baseUrl: 'http://localhost:1234/v1', model: 'default' },
    ollama: { apiKey: 'ollama', baseUrl: 'http://localhost:11434/v1', model: '' },
    custom: { apiKey: '', baseUrl: '', model: '' },
  },
  defaultProvider: 'openai',
  maxTokens: 1000,
  temperature: 0.7,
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
  return data ? { ...defaultAISettings, ...JSON.parse(data) } : defaultAISettings;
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

  switch (provider) {
    case 'openai':
      return callOpenAICompatible('https://api.openai.com/v1/chat/completions', providerSettings.apiKey, model || 'gpt-3.5-turbo', messages, maxTokens, temperature, abortSignal, onChunk);
    case 'anthropic':
      return callAnthropic(providerSettings.apiKey, model || 'claude-3-haiku-20240307', messages, maxTokens, temperature, abortSignal, onChunk);
    case 'google':
      return callGoogle(providerSettings.apiKey, model || 'gemini-pro', messages, maxTokens, temperature, abortSignal, onChunk);
    case 'deepseek':
      return callOpenAICompatible('https://api.deepseek.com/chat/completions', providerSettings.apiKey, model || 'deepseek-chat', messages, maxTokens, temperature, abortSignal, onChunk);
    case 'grok':
      return callOpenAICompatible('https://api.x.ai/v1/chat/completions', providerSettings.apiKey, model || 'grok-1', messages, maxTokens, temperature, abortSignal, onChunk);
    case 'lmstudio':
    case 'ollama':
    case 'custom': {
      const baseUrl = providerSettings.baseUrl;
      if (!baseUrl) {
        throw new Error('Base URL not set for provider: ' + provider);
      }
      // Normalize: ensure the URL ends with /v1/chat/completions
      let normalized = baseUrl.replace(/\/+$/, '');
      // If base URL doesn't end with /v1, append it for known local providers
      if ((provider === 'lmstudio' || provider === 'ollama') && !normalized.endsWith('/v1')) {
        normalized += '/v1';
      }
      const url = normalized + '/chat/completions';
      // For local providers, try streaming first; if it fails, fall back to non-streaming
      if (onChunk) {
        try {
          return await callOpenAICompatible(url, providerSettings.apiKey || 'none', model, messages, maxTokens, temperature, abortSignal, onChunk);
        } catch (err) {
          // If streaming failed (e.g. CORS, server doesn't support SSE), retry without streaming
          const fullText = await callOpenAICompatible(url, providerSettings.apiKey || 'none', model, messages, maxTokens, temperature, abortSignal);
          // Simulate chunked output for the UI
          const words = fullText.split(/(\s+)/);
          for (let i = 0; i < words.length; i++) {
            onChunk(words[i]);
          }
          return fullText;
        }
      }
      return callOpenAICompatible(url, providerSettings.apiKey || 'none', model, messages, maxTokens, temperature, abortSignal);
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
  if (apiKey && apiKey !== 'none' && apiKey !== 'lm-studio' && apiKey !== 'ollama') {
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