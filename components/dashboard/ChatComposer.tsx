'use client';

import { Languages, Mic, Send, Volume2, VolumeX } from 'lucide-react';
import type { ReplyLanguage } from '@/lib/shared/reply-language';

interface Props {
  input: string;
  onInputChange: (value: string) => void;
  onSubmit: () => void;
  isStreaming: boolean;
  replyLanguage: ReplyLanguage;
  onLanguageChange: (language: ReplyLanguage) => void;
  voiceOutput: boolean;
  voiceStatus: 'idle' | 'generating' | 'playing';
  onToggleVoiceOutput: () => void;
  isListening: boolean;
  onToggleVoiceInput: () => void;
}

export function ChatComposer({ input, onInputChange, onSubmit, isStreaming, replyLanguage, onLanguageChange, voiceOutput, voiceStatus, onToggleVoiceOutput, isListening, onToggleVoiceInput }: Props) {
  return (
    <div className="chat-composer">
      <div className="composer-top">
        {voiceStatus !== 'idle' && <span className="voice-status" role="status">{voiceStatus === 'generating' ? 'Preparing voice…' : 'Playing voice'}</span>}
        <div className="composer-toggles" aria-label="Reply options">
          <label className="reply-language"><Languages size={15} /><span className="sr-only">Reply language</span><select value={replyLanguage} aria-label="Reply language" onChange={(event) => onLanguageChange(event.target.value as ReplyLanguage)}><option value="english">English</option><option value="hindi">Hindi</option><option value="hinglish">Hinglish</option></select></label>
          <button type="button" className={`composer-toggle ${voiceOutput ? 'selected' : ''}`} aria-pressed={voiceOutput} onClick={onToggleVoiceOutput}>{voiceOutput ? <Volume2 size={15} /> : <VolumeX size={15} />} Voice reply</button>
        </div>
      </div>
      <form className="composer-form" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
        <button type="button" className={`mic-button ${isListening ? 'listening' : ''}`} onClick={onToggleVoiceInput} aria-label={isListening ? 'Listening' : 'Use voice input'} title="Use voice input"><Mic size={20} /></button>
        <input value={input} onChange={(event) => onInputChange(event.target.value)} placeholder="Ask about food, your cart, or an order..." aria-label="Message Genie" />
        <button type="submit" className="send-button" disabled={isStreaming || !input.trim()} aria-label="Send message"><Send size={18} /><span>Send</span></button>
      </form>
    </div>
  );
}
