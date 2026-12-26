'use client';

import { useEffect, useRef } from 'react';
import { ChevronRight, MessageCircle, Sparkles } from 'lucide-react';
import { ToolActivity } from './ToolActivity';
import type { ChatMessage } from './types';

const SUGGESTIONS = [
  { title: 'Something spicy', detail: 'Under ₹300', prompt: 'Find something spicy under ₹300' },
  { title: 'Comfort food', detail: 'For a cozy evening', prompt: 'Suggest some cozy comfort food for dinner' },
  { title: 'Quick delivery', detail: 'In 30 minutes', prompt: 'What can I get delivered in 30 minutes?' },
];

interface Props {
  messages: ChatMessage[];
  isStreaming: boolean;
  name: string;
  onSuggestion: (prompt: string) => void;
}

export function ChatMessages({ messages, isStreaming, name, onSuggestion }: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (messages.length > 0) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages]);

  return (
    <div className="chat-scroll" aria-live="polite">
      {messages.length === 0 ? (
        <div className="chat-empty">
          <span className="chat-empty-icon"><MessageCircle size={29} /></span>
          <h3>Let&apos;s find something delicious</h3>
          <p>Tell me what you&apos;re in the mood for, or try one of these ideas.</p>
          <div className="suggestion-grid">{SUGGESTIONS.map((suggestion) => <button key={suggestion.title} type="button" className="suggestion-card" onClick={() => onSuggestion(suggestion.prompt)}><span>{suggestion.title}</span><small>{suggestion.detail}</small><ChevronRight size={16} /></button>)}</div>
        </div>
      ) : (
        <div className="message-list">
          {messages.map((message) => (
            <div key={message.id} className={`message-row ${message.role === 'user' ? 'from-user' : ''}`}>
              <span className="message-avatar">{message.role === 'user' ? name[0]?.toUpperCase() : <Sparkles size={16} />}</span>
              <div className="message-content">
                <span className="message-author">{message.role === 'user' ? 'You' : 'Genie'}</span>
                <div className="message-bubble">{message.content || (isStreaming && message.id === messages.at(-1)?.id ? 'Genie is thinking...' : '')}</div>
                {message.tools && <ToolActivity tools={message.tools} />}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}
    </div>
  );
}
