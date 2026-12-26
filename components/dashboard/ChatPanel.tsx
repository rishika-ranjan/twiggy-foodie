'use client';

import { Sparkles } from 'lucide-react';
import type { ReplyLanguage } from '@/lib/shared/reply-language';
import { ChatComposer } from './ChatComposer';
import { ChatMessages } from './ChatMessages';
import type { ChatMessage } from './types';

const TRY_ASKING = [
  'Order something spicy under ₹300 in 30 mins',
  'Cozy rainy-evening comfort food',
  'Add a peanut dish to my cart',
  'Order 12 paneer platters for a party',
  'Yes, place the order',
];

interface Props {
  messages: ChatMessage[];
  name: string;
  input: string;
  onInputChange: (value: string) => void;
  onSendMessage: (prompt?: string) => void;
  isStreaming: boolean;
  replyLanguage: ReplyLanguage;
  onLanguageChange: (language: ReplyLanguage) => void;
  voiceOutput: boolean;
  voiceStatus: 'idle' | 'generating' | 'playing';
  onToggleVoiceOutput: () => void;
  isListening: boolean;
  onToggleVoiceInput: () => void;
}

export function ChatPanel({ messages, name, input, onInputChange, onSendMessage, isStreaming, replyLanguage, onLanguageChange, voiceOutput, voiceStatus, onToggleVoiceOutput, isListening, onToggleVoiceInput }: Props) {
  return (
    <section className="chat-card" aria-label="Chat with Genie">
      <div className="chat-header"><div className="chat-header-title"><span className="chat-icon"><Sparkles size={19} /></span><div><h2>Chat with Genie</h2><p><span className="live-dot" /> Here to help you choose</p></div></div></div>
      <ChatMessages messages={messages} isStreaming={isStreaming} name={name} onSuggestion={onSendMessage} />
      <div className="prompt-strip"><span>Try asking</span>{TRY_ASKING.map((prompt) => <button key={prompt} type="button" disabled={isStreaming} onClick={() => onSendMessage(prompt)}>{prompt}</button>)}</div>
      <ChatComposer input={input} onInputChange={onInputChange} onSubmit={() => onSendMessage()} isStreaming={isStreaming} replyLanguage={replyLanguage} onLanguageChange={onLanguageChange} voiceOutput={voiceOutput} voiceStatus={voiceStatus} onToggleVoiceOutput={onToggleVoiceOutput} isListening={isListening} onToggleVoiceInput={onToggleVoiceInput} />
    </section>
  );
}
