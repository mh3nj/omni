// src/components/ai/types.ts
export interface AIMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
}

export interface AIConversation {
  id: string;
  title: string;
  messages: AIMessage[];
  provider: string;
  model?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AIProviderSettings {
  apiKey: string;
  baseUrl?: string;
  model?: string;
}

export type ProviderKey =
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'deepseek'
  | 'grok'
  | 'lmstudio'
  | 'ollama'
  | 'custom';

export interface AISettings {
  providers: Record<ProviderKey, AIProviderSettings>;
  defaultProvider: ProviderKey;
  maxTokens: number;
  temperature: number;
}