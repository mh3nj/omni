import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AIConversation, AIMessage } from './aiUtils';
import { loadSettings, sendMessage, updateTitle } from './aiUtils';
import { omniCore } from '../../utils/omniCore';

const HEALTH_SYSTEM_PROMPT = `You are Omni, a friendly and knowledgeable health assistant integrated into the Omni Life Balance health tracker app. You help users understand their health data, provide general wellness advice, and answer health-related questions. Always remind users that your advice is for informational purposes only and they should consult their healthcare provider for medical decisions. You have tools that can read and update the user's Omni data: health_summary, list_trackers, query_records, add_record, quick_log, tasks_list, tasks_add, tasks_complete, notes_list, notes_add, and doctor_report. Use these tools when the user asks about their data, wants to log or change something, or asks for a report. Do not invent health data; read it with a tool first. After using a tool, tell the user in simple words what you read or changed. Be concise, warm, and supportive. Respond in the same language the user writes in.`;

interface AIChatWindowProps {
  conversation: AIConversation;
  onUpdate: (conv: AIConversation) => void;
}

export default function AIChatWindow({ conversation, onUpdate }: AIChatWindowProps) {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const MAX_INPUT_LENGTH = 4000;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.messages, streamingText]);

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    if (trimmed.length > MAX_INPUT_LENGTH) return;

    const userMessage: AIMessage = {
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const updatedMessages = [...conversation.messages, userMessage];
    setInput('');
    setIsLoading(true);
    setStreamingText('');

    if (updatedMessages.length === 1) {
      const newTitle = updateTitle(updatedMessages);
      const updatedConv = { ...conversation, title: newTitle, messages: updatedMessages };
      onUpdate(updatedConv);
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const settings = loadSettings();
      let fullResponse = '';

      // Build a consent-filtered context block from notes and tasks the user
      // marked as AI readable. Only those items are returned by the core.
      let contextBlock = '';
      try {
        const contextItems = await omniCore.ai.context(trimmed, 8);
        if (contextItems.length > 0) {
          const lines = contextItems.map(
            (item) => `- [${item.kind}] ${item.title}: ${item.snippet.replace(/\s+/g, ' ').trim()}`
          );
          contextBlock = `\n\nUser-approved context (only items marked AI readable):\n${lines.join('\n')}`;
        }
      } catch {
        contextBlock = '';
      }

      // Always send the system prompt plus the current approved context.
      const messagesWithSystem = [
        {
          role: 'system' as const,
          content: HEALTH_SYSTEM_PROMPT + contextBlock,
          timestamp: new Date().toISOString(),
        },
        ...updatedMessages,
      ];

      const convToSendSystem = { ...conversation, messages: messagesWithSystem };

      await sendMessage(
        convToSendSystem,
        settings,
        controller.signal,
        (chunk) => {
          setStreamingText(prev => prev + chunk);
          fullResponse += chunk;
        }
      );

      const assistantMessage: AIMessage = {
        role: 'assistant',
        content: fullResponse,
        timestamp: new Date().toISOString(),
      };
      const finalMessages = [...updatedMessages, assistantMessage];
      setStreamingText('');

      const updatedConv = { ...conversation, messages: finalMessages, title: updateTitle(finalMessages) };
      onUpdate(updatedConv);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        // User cancelled
      } else {
        const errorMsg = error instanceof Error ? error.message : '';
        const key = errorMsg.toLowerCase().includes('key') ? 'no_key' : 'unknown';
        const errorMessage: AIMessage = {
          role: 'assistant',
          content: `⚠️ ${t('ai.errors.' + key)}`,
          timestamp: new Date().toISOString(),
        };
        const finalMessages = [...updatedMessages, errorMessage];
        const updatedConv = { ...conversation, messages: finalMessages };
        onUpdate(updatedConv);
      }
      setStreamingText('');
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  }, [input]);

  const messages = conversation.messages;
  const charCount = messages.reduce((acc, m) => acc + m.content.length, 0);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0" style={{ background: 'var(--bg-secondary)' }}>
      {/* Header */}
      <div className="p-3 border-b flex items-center" style={{ borderColor: 'var(--border-light)', background: 'var(--surface)' }}>
        <div className="flex items-center gap-2">
          <i className="fas fa-robot text-primary-500"></i>
          <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
            {conversation.title}
          </span>
          <span className="text-xs ml-2" style={{ color: 'var(--text-muted)' }}>
            {conversation.provider}
          </span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4" style={{ scrollbarGutter: 'stable' }}>
        {messages.length === 0 && !streamingText && (
          <div className="text-center mt-12" style={{ color: 'var(--text-muted)' }}>
            <i className="fas fa-comment-dots text-4xl mb-3 opacity-50"></i>
            <p>{t('ai.start_conversation')}</p>
          </div>
        )}
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] rounded-xl px-4 py-2 ${
                msg.role === 'user'
                  ? 'rounded-br-none'
                  : 'rounded-bl-none shadow-sm'
              }`}
              style={msg.role === 'user'
                ? { background: 'var(--accent)', color: 'var(--accent-text)' }
                : { background: 'var(--surface)', color: 'var(--text-primary)', border: '1px solid var(--border-light)' }
              }>
              <div className="text-sm whitespace-pre-wrap break-words">{msg.content}</div>
              <div className="text-xs mt-1" style={{ color: msg.role === 'user' ? 'rgba(255,255,255,0.7)' : 'var(--text-muted)' }}>
                {new Date(msg.timestamp).toLocaleTimeString()}
              </div>
            </div>
          </div>
        ))}
        {streamingText && (
          <div className="flex justify-start">
            <div className="max-w-[80%] rounded-xl px-4 py-2 rounded-bl-none shadow-sm"
              style={{ background: 'var(--surface)', color: 'var(--text-primary)', border: '1px solid var(--border-light)' }}>
              <div className="text-sm whitespace-pre-wrap break-words">{streamingText}</div>
              <div className="text-xs mt-1 flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                <i className="fas fa-circle text-primary-500 animate-pulse text-[8px]"></i>
                {t('ai.status.typing')}
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="p-3 border-t" style={{ borderColor: 'var(--border-light)', background: 'var(--surface)' }}>
        <div className="flex gap-2 items-end">
          <div className="flex-1 relative">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                if (e.target.value.length <= MAX_INPUT_LENGTH) {
                  setInput(e.target.value);
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder={t('ai.input_placeholder')}
              disabled={isLoading}
              maxLength={MAX_INPUT_LENGTH}
              className="w-full px-3 py-2 rounded-lg resize-none disabled:opacity-50"
              style={{ background: 'var(--bg-tertiary)', color: 'var(--text-primary)', border: '1px solid var(--border-medium)', minHeight: '44px', maxHeight: '150px' }}
            />
            {input.length > MAX_INPUT_LENGTH * 0.9 && (
              <div className="absolute right-2 bottom-1 text-xs" style={{ color: 'var(--status-warn-text)' }}>
                {input.length}/{MAX_INPUT_LENGTH}
              </div>
            )}
          </div>
          {isLoading ? (
            <button
              onClick={handleStop}
              className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition flex items-center gap-2 shrink-0"
            >              <i className="fas fa-stop"></i> {t('ai.stop')}
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!input.trim()}
              className="px-4 py-2 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shrink-0"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}>
              <i className="fas fa-paper-plane"></i> {t('ai.send')}
            </button>
          )}
        </div>
        <div className="text-xs mt-1 flex justify-between" style={{ color: 'var(--text-muted)' }}>
          <span>{t('ai.provider')}: {conversation.provider}</span>
          <span>{t('ai.tokens')}: {charCount} {t('ai.chars')}</span>
        </div>
      </div>
    </div>
  );
}