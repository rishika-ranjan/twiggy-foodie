'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';

interface ToolTrace { toolName: string; args: unknown; result?: unknown; }
interface ChatMessage { id: string; role: 'user' | 'assistant'; content: string; tools?: ToolTrace[]; }
interface CartData { restaurant: { id: string; name: string; is_open: boolean } | null; items: { dish_id: string; name: string; quantity: number; unit_price: number; subtotal: number }[]; total_amount: number; user_budget: number; within_budget: boolean; }
interface OrderData { order_id: string; restaurant: string; status: string; total_amount: number; }
interface UserProfile { email: string; apiToken: string; city: string; diet: string; allergens: string[]; defaultBudget: number; }

const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export default function TwiggyGeniePage() {
  const [token, setToken] = useState(""); const [isLoggedIn, setIsLoggedIn] = useState(false); const [loginCity, setLoginCity] = useState("Bengaluru"); const [loginDiet, setLoginDiet] = useState("veg");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([{ id: 'welcome', role: 'assistant', content: 'Hi! I am Genie, your Twiggy AI food assistant. Ask me to order food, edit your cart, or track orders!' }]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [hinglishMode, setHinglishMode] = useState(false);
  const [showTraces, setShowTraces] = useState(false);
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

  useEffect(() => { const s = localStorage.getItem("twiggy_token"); if (s) { setToken(s); setIsLoggedIn(true); } }, []);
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
    rec.lang = 'en-IN';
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
    if (r.ok) { await fetch("/api/profile",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+d.token},body:JSON.stringify({city:loginCity,diet:loginDiet})}); setToken(d.token); setIsLoggedIn(true); }
    else alert(d.error || 'Auth failed');
  };

  if (!isLoggedIn) return (<div className="min-h-screen bg-[#FF5200] text-white flex flex-col justify-between p-6"><header className="max-w-6xl w-full mx-auto flex justify-between items-center"><div className="flex items-center gap-2.5"><span className="bg-white text-[#FF5200] font-black text-xl px-3 py-1 rounded-xl shadow">T</span><span className="font-black text-2xl tracking-tight">Twiggy</span></div><button type="button" onClick={async()=>{await fetch("/api/profile",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer twg_demo_token_2026"},body:JSON.stringify({city:loginCity,diet:loginDiet})});setToken("twg_demo_token_2026");setIsLoggedIn(true);}} className="bg-slate-950 text-white text-xs font-bold px-4 py-2.5 rounded-full hover:bg-slate-900">Instant Demo Access</button></header><div className="max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center my-auto py-8"><div className="lg:col-span-7 space-y-6"><h1 className="text-4xl sm:text-5xl font-black leading-tight">Order safe &amp; delicious food. Discover best restaurants. Twiggy it!</h1><p className="text-orange-100 text-base">Sign in, choose your city and diet preference, and block any of the 7 dataset allergens before ordering.</p><div className="grid grid-cols-1 sm:grid-cols-3 gap-4"><div className="bg-white text-slate-900 rounded-3xl p-5 shadow-xl"><p className="font-black text-sm">FOOD DELIVERY</p><p className="text-xs text-slate-500">FROM TOP RESTAURANTS</p><span className="inline-block mt-3 text-[11px] font-extrabold bg-orange-100 text-[#FF5200] px-2.5 py-0.5 rounded-full">AI GENIE POWERED</span></div><div className="bg-white text-slate-900 rounded-3xl p-5 shadow-xl"><p className="font-black text-sm">ALLERGEN SHIELD</p><p className="text-xs text-slate-500">7 HARD BLOCKERS</p><span className="inline-block mt-3 text-[11px] font-extrabold bg-orange-100 text-[#FF5200] px-2.5 py-0.5 rounded-full">ZERO VIOLATIONS</span></div><div className="bg-white text-slate-900 rounded-3xl p-5 shadow-xl"><p className="font-black text-sm">LIVE TRACKING</p><p className="text-xs text-slate-500">5-STAGE ORDER FLOW</p><span className="inline-block mt-3 text-[11px] font-extrabold bg-orange-100 text-[#FF5200] px-2.5 py-0.5 rounded-full">REAL-TIME UPDATES</span></div></div></div><form onSubmit={submitAuth} className="lg:col-span-5 bg-white text-slate-900 rounded-3xl p-7 shadow-2xl space-y-4 text-sm"><div className="flex justify-between items-center"><div><h2 className="text-2xl font-black text-slate-900">{authMode==="login"?"Sign In":"Create Account"}</h2><p className="text-xs text-slate-500">Set city &amp; diet to start ordering</p></div><button type="button" onClick={()=>setAuthMode(authMode==="login"?"signup":"login")} className="text-xs font-bold text-[#FF5200] underline">{authMode==="login"?"New? Sign Up":"Have account? Sign In"}</button></div><input type="text" required placeholder="Username or Email" value={email} onChange={(e)=>setEmail(e.target.value.includes("@")?e.target.value:e.target.value+"@twiggy.app")} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900" /><input type="password" required placeholder="Password" value={password} onChange={(e)=>setPassword(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900" /><div className="grid grid-cols-2 gap-3"><select value={loginCity} onChange={(e)=>setLoginCity(e.target.value)} className="bg-slate-50 border border-slate-200 rounded-xl p-3 font-semibold text-slate-900"><option>Bengaluru</option><option>Mumbai</option><option>Delhi</option><option>Hyderabad</option><option>Chennai</option><option>Pune</option></select><select value={loginDiet} onChange={(e)=>setLoginDiet(e.target.value)} className="bg-slate-50 border border-slate-200 rounded-xl p-3 font-semibold text-slate-900"><option value="veg">Veg</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-Veg</option></select></div><button type="submit" className="w-full py-3.5 rounded-xl bg-[#FF5200] hover:bg-[#e64a00] font-extrabold text-white shadow-lg">Continue to Food Ordering</button></form></div><div /></div>);
  return () => clearInterval(id);
  }, [orders, token, loadData]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const toggleVoice = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return alert('Speech recognition not supported in this browser.');
    const rec = new SR();
    rec.lang = 'en-IN';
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
    if (r.ok) { await fetch("/api/profile",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+d.token},body:JSON.stringify({city:loginCity,diet:loginDiet})}); setToken(d.token); setIsLoggedIn(true); }
    else alert(d.error || 'Auth failed');
  };

  if (!isLoggedIn) return (<div className="relative min-h-screen overflow-hidden bg-[#FF5200] text-white flex items-center justify-center p-4"><div className="absolute inset-0 grid grid-cols-1 md:grid-cols-3"><div className="bg-gradient-to-b from-amber-300 via-orange-400 to-cyan-700 p-6 flex flex-col justify-between transition hover:brightness-110"><span className="text-xs font-bold bg-amber-100 text-amber-950 px-3 py-1 rounded-full w-fit">Goa Beach - Morning Breakfast</span><div className="bg-slate-950/60 backdrop-blur p-4 rounded-2xl border border-white/20"><p className="font-bold text-amber-200">Coastal Sunrise Breakfast</p><p className="text-xs">Golden Arabian Sea waves, Goan poi, masala chai</p></div></div><div className="bg-gradient-to-b from-emerald-500 via-green-700 to-teal-950 p-6 flex flex-col justify-between transition hover:brightness-110"><span className="text-xs font-bold bg-emerald-100 text-emerald-950 px-3 py-1 rounded-full w-fit">South India - Afternoon Lunch</span><div className="bg-slate-950/60 backdrop-blur p-4 rounded-2xl border border-white/20"><p className="font-bold text-emerald-200">Munnar Banana-Leaf Lunch</p><p className="text-xs">Misty green hills, crispy masala dosa, filter coffee</p></div></div><div className="bg-gradient-to-b from-indigo-950 via-amber-900 to-orange-700 p-6 flex flex-col justify-between transition hover:brightness-110"><span className="text-xs font-bold bg-amber-950/80 text-amber-200 px-3 py-1 rounded-full w-fit">Rajasthan Dunes - Candlelight Dinner</span><div className="bg-slate-950/60 backdrop-blur p-4 rounded-2xl border border-amber-400/25"><p className="font-bold text-amber-300">Royal Desert Sand Dinner</p><p className="text-xs">Starlit Thar dunes, flickering lanterns, royal feast</p></div></div></div><form onSubmit={submitAuth} className="relative z-10 bg-white text-slate-900 border-0 rounded-3xl p-6 w-full max-w-md space-y-3 text-sm shadow-2xl"><h1 className="text-2xl font-extrabold text-center text-[#FF5200]">Twiggy Genie</h1><p className="text-xs text-center text-slate-700">Enter username, password, city and food preference</p><input type="text" required placeholder="Username or Email" value={email} onChange={(e)=>setEmail(e.target.value.includes("@")?e.target.value:e.target.value+"@twiggy.app")} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-3.5 py-2.5" /><input type="password" required placeholder="Password" value={password} onChange={(e)=>setPassword(e.target.value)} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-3.5 py-2.5" /><div className="grid grid-cols-2 gap-2"><select value={loginCity} onChange={(e)=>setLoginCity(e.target.value)} className="bg-slate-50 border border-slate-200 text-slate-900 rounded-xl p-2"><option>Bengaluru</option><option>Mumbai</option><option>Delhi</option><option>Hyderabad</option><option>Chennai</option><option>Pune</option></select><select value={loginDiet} onChange={(e)=>setLoginDiet(e.target.value)} className="bg-slate-50 border border-slate-200 text-slate-900 rounded-xl p-2"><option value="veg">Veg</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-Veg</option></select></div><button type="submit" className="w-full py-2.5 rounded-xl bg-[#FF5200] hover:bg-[#e64a00] font-bold text-white">Sign In and Order</button><div className="flex justify-between text-xs text-orange-100"><button type="button" onClick={()=>setAuthMode(authMode==="login"?"signup":"login")} className="underline">{authMode==="login"?"Create Account":"Sign In"}</button><button type="button" onClick={async()=>{await fetch("/api/profile",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer twg_demo_token_2026"},body:JSON.stringify({city:loginCity,diet:loginDiet})});setToken("twg_demo_token_2026");setIsLoggedIn(true);}} className="text-[#FF5200] underline">Demo User</button></div></form></div>);
  if (!isLoggedIn) return (<div className="relative min-h-screen overflow-hidden bg-[#FF5200] text-white flex items-center justify-center p-4"><div className="absolute inset-0 grid grid-cols-1 md:grid-cols-3"><div className="bg-gradient-to-b from-amber-300 via-orange-400 to-cyan-700 p-6 flex flex-col justify-between transition hover:brightness-110"><span className="text-xs font-bold bg-amber-100 text-amber-950 px-3 py-1 rounded-full w-fit">Goa Beach - Morning Breakfast</span><div className="bg-slate-950/60 backdrop-blur p-4 rounded-2xl border border-white/20"><p className="font-bold text-amber-200">Coastal Sunrise Breakfast</p><p className="text-xs">Golden Arabian Sea waves, Goan poi, masala chai</p></div></div><div className="bg-gradient-to-b from-emerald-500 via-green-700 to-teal-950 p-6 flex flex-col justify-between transition hover:brightness-110"><span className="text-xs font-bold bg-emerald-100 text-emerald-950 px-3 py-1 rounded-full w-fit">South India - Afternoon Lunch</span><div className="bg-slate-950/60 backdrop-blur p-4 rounded-2xl border border-white/20"><p className="font-bold text-emerald-200">Munnar Banana-Leaf Lunch</p><p className="text-xs">Misty green hills, crispy masala dosa, filter coffee</p></div></div><div className="bg-gradient-to-b from-indigo-950 via-amber-900 to-orange-700 p-6 flex flex-col justify-between transition hover:brightness-110"><span className="text-xs font-bold bg-amber-950/80 text-amber-200 px-3 py-1 rounded-full w-fit">Rajasthan Dunes - Candlelight Dinner</span><div className="bg-slate-950/60 backdrop-blur p-4 rounded-2xl border border-amber-400/25"><p className="font-bold text-amber-300">Royal Desert Sand Dinner</p><p className="text-xs">Starlit Thar dunes, flickering lanterns, royal feast</p></div></div></div><form onSubmit={submitAuth} className="relative z-10 bg-white text-slate-900 border-0 rounded-3xl p-6 w-full max-w-md space-y-3 text-sm shadow-2xl"><h1 className="text-2xl font-extrabold text-center text-orange-400">Twiggy Genie</h1><p className="text-xs text-center text-slate-700">Enter username, password, city and food preference</p><input type="text" required placeholder="Username or Email" value={email} onChange={(e)=>setEmail(e.target.value.includes("@")?e.target.value:e.target.value+"@twiggy.app")} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-3.5 py-2.5" /><input type="password" required placeholder="Password" value={password} onChange={(e)=>setPassword(e.target.value)} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-3.5 py-2.5" /><div className="grid grid-cols-2 gap-2"><select value={loginCity} onChange={(e)=>setLoginCity(e.target.value)} className="bg-slate-50 border border-slate-200 text-slate-900 rounded-xl p-2"><option>Bengaluru</option><option>Mumbai</option><option>Delhi</option><option>Hyderabad</option><option>Chennai</option><option>Pune</option></select><select value={loginDiet} onChange={(e)=>setLoginDiet(e.target.value)} className="bg-slate-50 border border-slate-200 text-slate-900 rounded-xl p-2"><option value="veg">Veg</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-Veg</option></select></div><button type="submit" className="w-full py-2.5 rounded-xl bg-[#FF5200] hover:bg-[#e64a00] font-bold text-white">Sign In and Order</button><div className="flex justify-between text-xs text-orange-100"><button type="button" onClick={()=>setAuthMode(authMode==="login"?"signup":"login")} className="underline">{authMode==="login"?"Create Account":"Sign In"}</button><button type="button" onClick={async()=>{await fetch("/api/profile",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer twg_demo_token_2026"},body:JSON.stringify({city:loginCity,diet:loginDiet})});setToken("twg_demo_token_2026");setIsLoggedIn(true);}} className="text-orange-400 underline">Demo User</button></div></form></div>);
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-800 bg-[#FF5200] text-white px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><span className="text-2xl">🍛</span><div><h1 className="font-bold text-lg text-white">Twiggy Genie</h1><p className="text-xs text-slate-400">MCP + Hybrid pgvector RAG Ordering Agent</p></div></div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button type="button" onClick={() => setHinglishMode(!hinglishMode)} className="px-3 py-1.5 rounded-full bg-white/15 border border-white/25 text-white text-orange-300">Hinglish: {hinglishMode ? 'ON' : 'OFF'}</button>
          <button type="button" onClick={() => setVoiceOutput(!voiceOutput)} className="px-3 py-1.5 rounded-full bg-white/15 border border-white/25 text-white text-emerald-300">Voice: {voiceOutput ? 'ON' : 'OFF'}</button>
          <button type="button" onClick={() => { navigator.clipboard.writeText(token); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="px-3 py-1.5 rounded-full bg-white/15 border border-white/25 text-white">{copied ? 'Copied!' : 'Copy MCP Token'}</button>
          <button type="button" onClick={() => setShowAuth(true)} className="px-3 py-1.5 rounded-full bg-orange-500 text-white font-semibold">{profile ? profile.email.split('@')[0] : 'Sign In'}</button>
        </div>
      </header>
      {profile && <div className="bg-orange-50 border-b border-orange-200 px-6 py-2.5 text-xs text-slate-800 flex justify-between items-center"><span><b>Step 1 - Set Your Allergen Blockers:</b> Welcome <b>{profile.email.split("@")[0]}</b> ({profile.city} - {profile.diet.toUpperCase()})! Click any of the 7 allergen pills in <b>GUARDRAIL PROFILE</b> on the right before ordering.</span><button type="button" onClick={()=>{localStorage.removeItem("twiggy_token");setIsLoggedIn(false);setToken("");}} className="px-3 py-1 rounded-full bg-white/15 border border-white/25 text-white text-orange-300">Sign Out</button></div>}
      <main className="flex-1 max-w-7xl w-full mx-auto grid grid-cols-1 lg:grid-cols-3 gap-4 p-4">
        <section className="lg:col-span-2 flex flex-col bg-white border border-slate-200 shadow-sm rounded-2xl overflow-hidden h-[calc(100vh-6rem)]">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                {showTraces && m.tools && m.tools.length > 0 && (
                  <div className="mb-2 w-full max-w-xl space-y-1">
                    {m.tools.map((t, i) => (
                      <details key={i} className="bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3 py-1.5 text-xs">
                        <summary className="cursor-pointer font-mono text-orange-300">MCP Tool: {t.toolName} ({t.result ? 'done' : 'running'})</summary>
                        <pre className="mt-1 text-[11px] text-slate-400 whitespace-pre-wrap">{JSON.stringify({ args: t.args, result: t.result }, null, 2).slice(0, 600)}</pre>
                      </details>
                    ))}
                  </div>
                )}
                <div className={`max-w-xl rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${m.role === 'user' ? 'bg-orange-500 text-white' : 'bg-white/15 border border-white/25 text-white'}`}>{m.content || (isStreaming ? 'Thinking...' : '')}</div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <div className="px-4 py-2 border-t border-slate-800 flex gap-2 overflow-x-auto text-xs">
            {['Order something spicy under ₹300 in 30 mins', 'Cozy rainy-evening comfort food', 'Add a peanut dish to my cart', 'Order 12 paneer platters for a party', 'Yes, place the order'].map((c) => (
              <button key={c} type="button" onClick={() => sendMessage(c)} disabled={isStreaming} className="shrink-0 px-3 py-1 rounded-full bg-white hover:bg-orange-50 border border-slate-200 text-slate-700 font-semibold">{c}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); sendMessage(); }} className="p-3 border-t border-slate-800 bg-slate-950 flex gap-2">
            <button type="button" onClick={toggleVoice} className={`p-2.5 rounded-xl border ${isListening ? 'border-red-500 text-red-400' : 'bg-slate-100 border-slate-700'}`}>🎙️</button>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask Genie to order food..." className="flex-1 bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-4 py-2 text-sm" />
            <button type="submit" disabled={isStreaming || !input.trim()} className="px-5 py-2 rounded-xl bg-orange-500 font-semibold text-sm text-white">Send</button>
          </form>
        </section>
        <aside className="space-y-4 overflow-y-auto h-[calc(100vh-6rem)]">
          {profile && (
            <div className="bg-white border border-slate-200 shadow-sm rounded-2xl p-4 space-y-2 text-xs">
              <h2 className="font-bold uppercase text-slate-400">Guardrail Profile</h2>
              <div className="grid grid-cols-2 gap-2">
                <select value={profile.city} onChange={(e) => updateProfile({ city: e.target.value })} className="bg-white/15 border border-white/25 text-white rounded-lg p-1.5">
                  {['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={profile.diet} onChange={(e) => updateProfile({ diet: e.target.value })} className="bg-white/15 border border-white/25 text-white rounded-lg p-1.5">
                  <option value="veg">Veg</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-Veg</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-1 mt-2">{["peanut","tree_nut","dairy","gluten","soy","egg","shellfish"].map(function(a){ const active=profile.allergens.includes(a); return <button key={a} onClick={function(){ updateProfile({ allergens: active ? profile.allergens.filter(function(x){ return x!==a; }) : profile.allergens.concat(a) }); }} className={"px-2 py-0.5 rounded text-[11px] border "+(active ? "bg-red-500/20 border-red-500/50 text-red-300" : "bg-slate-100 border-slate-700 text-slate-400")}>{active ? "x "+a : "+ "+a}</button>; })}</div>
            </div>
          )}
          <div className="bg-white border border-slate-200 shadow-sm rounded-2xl p-4 space-y-2 text-xs">
            <div className="flex justify-between font-bold text-slate-400"><span>LIVE CART</span><span className="text-orange-400">{cart?.restaurant?.name}</span></div>
            {!cart || cart.items.length === 0 ? <p className="text-slate-600 py-3 text-center">Cart is empty</p> : (
              <>
                {cart.items.map((it) => <div key={it.dish_id} className="flex justify-between py-1 border-b border-slate-800"><span>{it.name} x{it.quantity}</span><span>₹{it.subtotal}</span></div>)}
                <div className="flex justify-between font-bold text-sm pt-2"><span>Total</span><span className="text-emerald-400">₹{cart.total_amount}</span></div>
              </>
            )}
          </div>
          <div className="bg-white border border-slate-200 shadow-sm rounded-2xl p-4 space-y-2 text-xs">
            <h2 className="font-bold uppercase text-slate-400">Live Order Tracker</h2>
            {orders.length === 0 ? <p className="text-slate-600 py-2 text-center">No orders yet</p> : orders.slice(0, 3).map((o) => (
              <div key={o.order_id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 space-y-1.5">
                <div className="flex justify-between font-semibold"><span>{o.restaurant}</span><span className="text-orange-400">₹{o.total_amount}</span></div>
                <div className="flex justify-between"><span className="text-emerald-300 font-mono">{o.status}</span><span className="text-slate-600">#{o.order_id.slice(0, 8)}</span></div>
                <div className="grid grid-cols-5 gap-1">{STEPS.map((s, i) => <div key={s} className={`h-1.5 rounded ${i <= STEPS.indexOf(o.status) ? 'bg-orange-500' : 'bg-slate-100'}`} />)}</div>
              </div>
            ))}
          </div>
        </aside>
      </main>
      {showAuth && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4">
          <form onSubmit={submitAuth} className="bg-slate-50 border border-slate-200 text-slate-900 rounded-2xl p-5 w-full max-w-sm space-y-3 text-sm">
            <div className="flex justify-between font-bold"><span>{authMode === 'login' ? 'Sign In' : 'Sign Up'}</span><button type="button" onClick={() => setShowAuth(false)}>X</button></div>
            <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-white/15 border border-white/25 text-white rounded-lg px-3 py-2" />
            <input type="password" required placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-white/15 border border-white/25 text-white rounded-lg px-3 py-2" />
            <button type="submit" className="w-full py-2 rounded-lg bg-orange-500 font-semibold text-white">{authMode === 'login' ? 'Sign In' : 'Create Account'}</button>
            <div className="flex justify-between text-xs text-slate-400">
              <button type="button" onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')} className="underline">{authMode === 'login' ? 'Sign up' : 'Log in'}</button>
              <button type="button" onClick={() => { setToken('twg_demo_token_2026'); setShowAuth(false); }} className="text-orange-400 underline">Demo User</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
