'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';

interface ToolTrace { toolName: string; args: unknown; result?: unknown; }
interface ChatMessage { id: string; role: 'user' | 'assistant'; content: string; tools?: ToolTrace[]; }
interface CartData { restaurant: { id: string; name: string; is_open: boolean } | null; items: { dish_id: string; name: string; quantity: number; unit_price: number; subtotal: number }[]; total_amount: number; user_budget: number; within_budget: boolean; }
interface OrderData { order_id: string; restaurant: string; status: string; total_amount: number; }
interface UserProfile { email: string; apiToken: string; city: string; diet: string; allergens: string[]; defaultBudget: number; }

const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export default function TwiggyGeniePage() {
  const [token, setToken] = useState('twg_demo_token_2026');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([{ id: 'welcome', role: 'assistant', content: 'Hi! I am Genie, your Twiggy AI food assistant. Ask me to order food, edit your cart, or track orders!' }]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [hinglishMode, setHinglishMode] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [copied, setCopied] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const loadData = useCallback(async (t: string) => {
    const h = { Authorization: `Bearer ${t}` };
    const [p, c, o] = await Promise.all([fetch('/api/profile', { headers: h }), fetch('/api/cart', { headers: h }), fetch('/api/orders', { headers: h })]);
    if (p.ok) setProfile(await p.json());
    if (c.ok) setCart(await c.json());
    if (o.ok) { const d = await o.json(); setOrders(d.orders || []); }
  }, []);

  useEffect(() => { const s = localStorage.getItem('twiggy_token'); if (s) setToken(s); }, []);
  useEffect(() => { if (token) { localStorage.setItem('twiggy_token', token); loadData(token); } }, [token, loadData]);
  useEffect(() => {
    if (!orders.some((o) => !['DELIVERED', 'CANCELLED'].includes(o.status))) return;
    const id = setInterval(() => loadData(token), 5000);
    return () => clearInterval(id);
  }, [orders, token, loadData]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const toggleVoice = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return alert('Speech recognition not supported in this browser.');
    const rec = new SR();
    rec.lang = hinglishMode ? 'hi-IN' : 'en-IN';
    rec.onstart = () => setIsListening(true);
    rec.onend = () => setIsListening(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => setInput(e.results[0][0].transcript);
    rec.start();
  };

  const sendMessage = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || isStreaming) return;
    const uMsg: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: text };
    const aId = crypto.randomUUID();
    const hist = [...messages, uMsg];
    setMessages([...hist, { id: aId, role: 'assistant', content: '', tools: [] }]);
    setInput('');
    setIsStreaming(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ hinglishMode, messages: hist.filter((m) => m.id !== 'welcome').map((m) => ({ role: m.role, content: m.content })) }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: 'Request failed' }));
        setMessages((p) => p.map((m) => (m.id === aId ? { ...m, content: `Error: ${err.error}` } : m)));
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let full = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of dec.decode(value, { stream: true }).split('\n\n')) {
          if (!line.startsWith('data: ')) continue;
          const ev = JSON.parse(line.slice(6));
          if (ev.type === 'text') { full += ev.text; setMessages((p) => p.map((m) => (m.id === aId ? { ...m, content: full } : m))); }
          else if (ev.type === 'tool-call') setMessages((p) => p.map((m) => (m.id === aId ? { ...m, tools: [...(m.tools || []), { toolName: ev.toolName, args: ev.args }] } : m)));
          else if (ev.type === 'tool-result') setMessages((p) => p.map((m) => {
            if (m.id !== aId) return m;
            const tools = [...(m.tools || [])];
            const idx = tools.findLastIndex((t) => t.toolName === ev.toolName && !t.result);
            if (idx >= 0) tools[idx] = { ...tools[idx], result: ev.result };
            return { ...m, tools };
          }));
          else if (ev.type === 'error') { full += `\nError: ${ev.error}`; setMessages((p) => p.map((m) => (m.id === aId ? { ...m, content: full } : m))); }
        }
      }
      if (voiceOutput && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(full.replace(/[*#_`]/g, ''));
        u.lang = hinglishMode ? 'hi-IN' : 'en-IN';
        window.speechSynthesis.speak(u);
      }
      await loadData(token);
    } finally { setIsStreaming(false); }
  };

  const updateProfile = async (patch: Partial<UserProfile>) => {
    const r = await fetch('/api/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(patch) });
    if (r.ok) setProfile(await r.json());
  };

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch(authMode === 'login' ? '/api/auth/login' : '/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const d = await r.json();
    if (r.ok && d.token) { setToken(d.token); setShowAuth(false); setEmail(''); setPassword(''); }
    else alert(d.error || 'Auth failed');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-900 px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><span className="text-2xl">🍛</span><div><h1 className="font-bold text-lg text-orange-400">Twiggy Genie</h1><p className="text-xs text-slate-400">MCP Food Ordering Agent</p></div></div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button type="button" onClick={() => setHinglishMode(!hinglishMode)} className="px-3 py-1.5 rounded-full bg-slate-800 border border-slate-700 text-orange-300">Hinglish: {hinglishMode ? 'ON' : 'OFF'}</button>
          <button type="button" onClick={() => setVoiceOutput(!voiceOutput)} className="px-3 py-1.5 rounded-full bg-slate-800 border border-slate-700 text-emerald-300">Voice: {voiceOutput ? 'ON' : 'OFF'}</button>
          <button type="button" onClick={() => { navigator.clipboard.writeText(token); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="px-3 py-1.5 rounded-full bg-slate-800 border border-slate-700">{copied ? 'Copied!' : 'Copy MCP Token'}</button>
          <button type="button" onClick={() => setShowAuth(true)} className="px-3 py-1.5 rounded-full bg-orange-500 text-white font-semibold">{profile ? profile.email.split('@')[0] : 'Sign In'}</button>
        </div>
      </header>
      <main className="flex-1 max-w-7xl w-full mx-auto grid grid-cols-1 lg:grid-cols-3 gap-4 p-4">
        <section className="lg:col-span-2 flex flex-col bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden h-[calc(100vh-6rem)]">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                {m.tools && m.tools.length > 0 && (
                  <div className="mb-2 w-full max-w-xl space-y-1">
                    {m.tools.map((t, i) => (
                      <details key={i} className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs">
                        <summary className="cursor-pointer font-mono text-orange-300">MCP Tool: {t.toolName} ({t.result ? 'done' : 'running'})</summary>
                        <pre className="mt-1 text-[11px] text-slate-400 whitespace-pre-wrap">{JSON.stringify({ args: t.args, result: t.result }, null, 2).slice(0, 600)}</pre>
                      </details>
                    ))}
                  </div>
                )}
                <div className={`max-w-xl rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${m.role === 'user' ? 'bg-orange-500 text-white' : 'bg-slate-800 border border-slate-700'}`}>{m.content || (isStreaming ? 'Thinking...' : '')}</div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <div className="px-4 py-2 border-t border-slate-800 flex gap-2 overflow-x-auto text-xs">
