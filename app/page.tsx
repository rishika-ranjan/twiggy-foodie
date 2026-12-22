'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';

interface ToolTrace {
  toolName: string;
  args: unknown;
  result?: unknown;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools?: ToolTrace[];
}

interface CartData {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; subtotal: number }[];
  total_amount: number;
  user_budget: number;
  within_budget: boolean;
}

interface OrderData {
  order_id: string;
  restaurant: string;
  status: string;
  total_amount: number;
  items: { name: string; quantity: number }[];
}

interface UserProfile {
  email: string;
  apiToken: string;
  city: string;
  address: string;
  diet: string;
  allergens: string[];
  defaultBudget: number;
}

const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export default function TwiggyGeniePage() {
  const [token, setToken] = useState<string>('twg_demo_token_2026');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hi! I am Genie, your Twiggy AI food assistant. Tell me what you are craving (e.g., "Order something spicy under ₹300 that arrives in 30 mins, no peanuts"), or tap the mic to order by voice!',
    },
  ]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [hinglishMode, setHinglishMode] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [copiedToken, setCopiedToken] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const fetchUserData = useCallback(async (activeToken: string) => {
    try {
      const headers = { Authorization: `Bearer ${activeToken}` };
      const [profRes, cartRes, ordRes] = await Promise.all([
        fetch('/api/profile', { headers }),
        fetch('/api/cart', { headers }),
        fetch('/api/orders', { headers }),
      ]);
      if (profRes.ok) setProfile(await profRes.json());
      if (cartRes.ok) setCart(await cartRes.json());
      if (ordRes.ok) {
        const data = await ordRes.json();
        setOrders(data.orders || []);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('twiggy_token');
    if (saved) setToken(saved);
  }, []);

  useEffect(() => {
    if (token) {
      localStorage.setItem('twiggy_token', token);
      fetchUserData(token);
    }
  }, [token, fetchUserData]);

  useEffect(() => {
    const hasActive = orders.some((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
    if (!hasActive || !token) return;
    const interval = setInterval(() => fetchUserData(token), 5000);
    return () => clearInterval(interval);
  }, [orders, token, fetchUserData]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const speakText = (text: string) => {
    if (!voiceOutput || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, ''));
    utterance.lang = hinglishMode ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utterance);
  };

  const toggleVoiceInput = () => {
    if (typeof window === 'undefined') return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert('Speech recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = hinglishMode ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setInput(transcript);
    };
    recognition.start();
  };

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || isStreaming) return;

    const userMsg: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: trimmed };
    const assistantId = crypto.randomUUID();
    const nextHistory = [...messages, userMsg];

    setMessages([...nextHistory, { id: assistantId, role: 'assistant', content: '', tools: [] }]);
    setInput('');
    setIsStreaming(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          hinglishMode,
          messages: nextHistory
            .filter((m) => m.id !== 'welcome')
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({ error: 'Chat request failed' }));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: `Error: ${errData.error || 'Failed to connect'}` } : m
          )
        );
        setIsStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        for (const line of chunk.split('\n\n')) {
          if (!line.startsWith('data: ')) continue;
          const event = JSON.parse(line.slice(6));
          if (event.type === 'text') {
            fullText += event.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: fullText } : m))
            );
          } else if (event.type === 'tool-call') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, tools: [...(m.tools || []), { toolName: event.toolName, args: event.args }] }
                  : m
              )
            );
          } else if (event.type === 'tool-result') {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const tools = [...(m.tools || [])];
                const lastIdx = tools.findLastIndex((t) => t.toolName === event.toolName && !t.result);
                if (lastIdx >= 0) tools[lastIdx] = { ...tools[lastIdx], result: event.result };
                return { ...m, tools };
              })
            );
          } else if (event.type === 'error') {
            fullText += `\n\nError: ${event.error}`;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: fullText } : m))
            );
          }
        }
      }

      speakText(fullText);
      await fetchUserData(token);
    } finally {
      setIsStreaming(false);
    }
  };

  const handleProfileUpdate = async (patch: Partial<UserProfile>) => {
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(patch),
    });
    if (res.ok) setProfile(await res.json());
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/signup';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: authEmail, password: authPassword }),
    });
    const data = await res.json();
    if (res.ok && data.token) {
      setToken(data.token);
      setShowAuthModal(false);
      setAuthEmail('');
      setAuthPassword('');
    } else {
      alert(data.error || 'Authentication failed');
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-900 px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🍛</span>
          <div>
            <h1 className="font-bold text-lg text-orange-400">Twiggy Genie</h1>
            <p className="text-xs text-slate-400">MCP-Native Food Ordering Agent</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setHinglishMode(!hinglishMode)}
            className="px-3 py-1.5 rounded-full font-medium border bg-slate-800 border-slate-700 text-orange-300"
          >
            Hinglish: {hinglishMode ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => setVoiceOutput(!voiceOutput)}
            className="px-3 py-1.5 rounded-full font-medium border bg-slate-800 border-slate-700 text-emerald-300"
          >
            Voice Reply: {voiceOutput ? 'ON' : 'OFF'}
          </button>

