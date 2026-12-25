'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, ChevronRight, Clock3, Eye, EyeOff, Languages, LockKeyhole, LogOut, Mail, MapPin, MessageCircle, Mic, RefreshCw, Send, ShieldCheck, ShoppingBag, Sparkles, Trash2, Truck, UtensilsCrossed, Volume2, VolumeX } from 'lucide-react';
import { resolveReplyLanguage, type ReplyLanguage } from '@/lib/shared/reply-language';

interface ToolTrace { toolCallId: string; toolName: string; args: unknown; result?: unknown }
interface ChatMessage { id: string; role: 'user' | 'assistant'; content: string; language?: ReplyLanguage; tools?: ToolTrace[] }
interface CartData {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; subtotal: number }[];
  total_amount: number;
  user_budget: number;
  within_budget: boolean;
}
interface OrderData { order_id: string; restaurant: string; status: string; total_amount: number }
interface UserProfile { email: string; apiToken: string; city: string; diet: string; allergens: string[]; defaultBudget: number }
interface ChatEvent { type: string; text?: string; error?: string; toolCallId?: string; toolName?: string; args?: unknown; result?: unknown }
interface SpeechRecognitionLike {
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  start: () => void;
}

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const TOOL_TITLES: Record<string, string> = {
  search_restaurants: 'Search restaurants',
  get_menu: 'Check menu',
  add_to_cart: 'Add to cart',
  view_cart: 'View cart',
  preview_order: 'Preview order',
  place_order: 'Place order',
  track_order: 'Track order',
  cancel_order: 'Cancel order',
};

function toolSummary(trace: ToolTrace): string {
  if (trace.result === undefined) return 'Working...';
  if (Array.isArray(trace.result)) return `${trace.result.length} restaurants found`;
  const result = trace.result && typeof trace.result === 'object' ? trace.result as Record<string, unknown> : null;
  if (result?.error) return String(result.error);
  if (trace.toolName === 'get_menu' && Array.isArray(result?.dishes)) return `${result.dishes.length} dishes checked`;
  if ((trace.toolName === 'add_to_cart' || trace.toolName === 'view_cart') && Array.isArray(result?.items)) return `${result.items.length} ${result.items.length === 1 ? 'item' : 'items'} in cart`;
  if (trace.toolName === 'preview_order' && typeof result?.total_amount === 'number') return `Total ${money(result.total_amount)} · waiting for your confirmation`;
  if (trace.toolName === 'place_order') return 'Order placed';
  if (trace.toolName === 'track_order' && typeof result?.status === 'string') return `Status: ${result.status.replaceAll('_', ' ').toLowerCase()}`;
  if (trace.toolName === 'cancel_order') return 'Order cancelled';
  return 'Completed';
}
const SUGGESTIONS = [
  { title: 'Something spicy', detail: 'Under ₹300', prompt: 'Find something spicy under ₹300' },
  { title: 'Comfort food', detail: 'For a cozy evening', prompt: 'Suggest some cozy comfort food for dinner' },
  { title: 'Quick delivery', detail: 'In 30 minutes', prompt: 'What can I get delivered in 30 minutes?' },
];
const TRY_ASKING = [
  'Order something spicy under ₹300 in 30 mins',
  'Cozy rainy-evening comfort food',
  'Add a peanut dish to my cart',
  'Order 12 paneer platters for a party',
  'Yes, place the order',
];
const money = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export default function TwiggyGeniePage() {
  const [token, setToken] = useState('');
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [replyLanguage, setReplyLanguage] = useState<ReplyLanguage>('hinglish');
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'generating' | 'playing'>('idle');
  const [isListening, setIsListening] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [clearingCart, setClearingCart] = useState(false);
  const [notice, setNotice] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginCity, setLoginCity] = useState('Bengaluru');
  const [loginDiet, setLoginDiet] = useState('veg');
  const [loginAllergens, setLoginAllergens] = useState<string[]>([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const voiceRequestRef = useRef(0);
  const voiceEnabledRef = useRef(false);

  const loadData = useCallback(async (currentToken: string) => {
    const headers = { Authorization: `Bearer ${currentToken}` };
    const [profileResponse, cartResponse, ordersResponse] = await Promise.all([
      fetch('/api/profile', { headers }), fetch('/api/cart', { headers }), fetch('/api/orders', { headers }),
    ]);
    if (profileResponse.status === 401) {
      localStorage.removeItem('twiggy_token');
      setToken('');
      setProfile(null);
      setNotice('Your session has expired. Please sign in again.');
      return;
    }
    if (profileResponse.ok) setProfile(await profileResponse.json());
    if (cartResponse.ok) setCart(await cartResponse.json());
    if (ordersResponse.ok) setOrders((await ordersResponse.json()).orders || []);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('twiggy_token') || '';
    const timer = window.setTimeout(() => {
      const savedVoice = localStorage.getItem('twiggy_voice_output') === 'true';
      voiceEnabledRef.current = savedVoice;
      setVoiceOutput(savedVoice);
      setToken(saved);
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!token) return;
    localStorage.setItem('twiggy_token', token);
    const timer = window.setTimeout(() => { void loadData(token).catch(() => setNotice('Could not refresh your dashboard.')); }, 0);
    return () => window.clearTimeout(timer);
  }, [token, loadData]);
  useEffect(() => {
    if (!token || !orders.some((order) => !['DELIVERED', 'CANCELLED'].includes(order.status))) return;
    const timer = window.setInterval(() => { void loadData(token).catch(() => {}); }, 5000);
    return () => window.clearInterval(timer);
  }, [orders, token, loadData]);
  useEffect(() => { if (messages.length > 0) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => () => {
    audioRef.current?.pause();
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
  }, []);

  const stopVoice = () => {
    voiceRequestRef.current += 1;
    setVoiceStatus('idle');
    audioRef.current?.pause();
    audioRef.current = null;
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = null;
    window.speechSynthesis?.cancel();
  };

  const signOut = () => {
    localStorage.removeItem('twiggy_token');
    stopVoice();
    setToken(''); setProfile(null); setCart(null); setOrders([]); setMessages([]);
  };

  const submitAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setAuthBusy(true); setAuthError('');
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const accountEmail = normalizedEmail.includes('@') ? normalizedEmail : `${normalizedEmail}@twiggy.app`;
      const response = await fetch(authMode === 'login' ? '/api/auth/login' : '/api/auth/signup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: accountEmail, password, ...(authMode === 'signup' ? { city: loginCity, diet: loginDiet, allergens: loginAllergens } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not sign in.');
      setToken(data.token); setPassword('');
    } catch (error) { setAuthError(error instanceof Error ? error.message : 'Could not sign in.'); }
    finally { setAuthBusy(false); }
  };

  const updateProfile = async (patch: Partial<UserProfile>) => {
    if (!profile || savingProfile) return;
    setSavingProfile(true);
    try {
      const response = await fetch('/api/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(patch) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save preferences.');
      setProfile(data); setNotice('Preferences saved');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not save preferences.'); }
    finally { setSavingProfile(false); }
  };

  const clearCart = async () => {
    if (clearingCart) return;
    setClearingCart(true);
    try {
      const response = await fetch('/api/cart', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('Could not clear your cart.');
      await loadData(token); setNotice('Cart cleared');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not clear your cart.'); }
    finally { setClearingCart(false); }
  };

  const toggleVoiceInput = () => {
    const speechWindow = window as Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) { setNotice('Voice input is not supported in this browser.'); return; }
    const recognition = new Recognition();
    recognition.lang = replyLanguage === 'hindi' ? 'hi-IN' : 'en-IN';
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onresult = (event) => setInput(event.results[0][0].transcript);
    recognition.start();
  };

  const playVoice = async (text: string, language: ReplyLanguage) => {
    stopVoice();
    const requestId = voiceRequestRef.current;
    const spokenText = text.replace(/[*#_`]/g, '').trim().slice(0, 1800);
    if (!spokenText) return;
    setVoiceStatus('generating');
    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text: spokenText, language }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({ error: 'Voice generation failed.' }));
        throw new Error(data.error || 'Voice generation failed.');
      }
      const accent = response.headers.get('X-Voice-Accent');
      const blob = await response.blob();
      if (requestId !== voiceRequestRef.current) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audioUrlRef.current = url;
      audio.onplaying = () => { if (audioRef.current === audio) setVoiceStatus('playing'); };
      audio.onended = () => { if (audioRef.current === audio) stopVoice(); };
      audio.onerror = () => { if (audioRef.current === audio) { stopVoice(); setNotice('Could not play the voice reply.'); } };
      await audio.play();
      if (accent !== 'indian') setNotice('An Indian voice was unavailable, so a standard generated voice is playing.');
      else if (text.length > 1800) setNotice('Voice is reading the first part of this reply.');
    } catch (error) {
      if (requestId === voiceRequestRef.current) {
        stopVoice();
        setNotice(error instanceof Error ? `Voice reply failed: ${error.message}` : 'Voice reply failed.');
      }
    }
  };

  const toggleVoiceOutput = () => {
    const enabled = !voiceEnabledRef.current;
    voiceEnabledRef.current = enabled;
    localStorage.setItem('twiggy_voice_output', String(enabled));
    setVoiceOutput(enabled);
    if (!enabled) stopVoice();
  };

  const sendMessage = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || isStreaming || !token) return;
    const responseLanguage = resolveReplyLanguage(text, replyLanguage);
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: text };
    const assistantId = crypto.randomUUID();
    const history = [...messages, userMessage];
    setMessages([...history, { id: assistantId, role: 'assistant', content: '', language: responseLanguage, tools: [] }]);
    setInput(''); setIsStreaming(true);
    let fullText = '';
    const updateAssistant = (change: (message: ChatMessage) => ChatMessage) => {
      setMessages((current) => current.map((message) => message.id === assistantId ? change(message) : message));
    };
    const processEvent = (event: ChatEvent) => {
      if (event.type === 'text') {
        fullText += event.text || '';
        updateAssistant((message) => ({ ...message, content: fullText }));
      } else if (event.type === 'tool-call') {
        updateAssistant((message) => ({ ...message, tools: [...(message.tools || []), { toolCallId: event.toolCallId || crypto.randomUUID(), toolName: event.toolName || 'tool', args: event.args }] }));
      } else if (event.type === 'tool-result') {
        updateAssistant((message) => {
          const tools = [...(message.tools || [])];
          const index = tools.findLastIndex((item) => item.toolCallId === event.toolCallId || (!event.toolCallId && item.toolName === event.toolName && item.result === undefined));
          if (index >= 0) tools[index] = { ...tools[index], result: event.result };
          return { ...message, tools };
        });
      } else if (event.type === 'error') {
        fullText += `\n${event.error || 'Something went wrong.'}`;
        updateAssistant((message) => ({ ...message, content: fullText, tools: message.tools?.map((item) => item.result === undefined ? { ...item, result: { error: event.error || 'Tool failed.' } } : item) }));
      }
    };
    try {
      const response = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ replyLanguage: responseLanguage, messages: history.map((message) => ({ role: message.role, content: message.content })) }),
      });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({ error: 'Request failed.' }));
        throw new Error(data.error || 'Request failed.');
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const packet = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 2);
          if (packet.startsWith('data: ')) processEvent(JSON.parse(packet.slice(6)) as ChatEvent);
          boundary = buffer.indexOf('\n\n');
        }
        if (done) break;
      }
      if (voiceEnabledRef.current && fullText) void playVoice(fullText, responseLanguage);
      await loadData(token);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Could not send your message.';
      fullText += `${fullText ? '\n' : ''}${errorMessage}`;
      updateAssistant((message) => ({
        ...message,
        content: fullText,
        tools: message.tools?.map((item) => item.result === undefined ? { ...item, result: { error: errorMessage } } : item),
      }));
    } finally { setIsStreaming(false); }
  };

  if (!ready) return <div className="app-loading" aria-label="Loading Twiggy Genie"><Sparkles size={28} /></div>;

  if (!token) return (
    <main className="auth-page">
      <div className="auth-shell">
        <header className="auth-header">
          <div className="brand"><span className="brand-mark"><UtensilsCrossed size={23} /></span><span>Twiggy <strong>Genie</strong></span></div>
          <span className="auth-header-note"><span className="live-dot" /> Your personal food assistant</span>
        </header>
        <div className="auth-layout">
          <section className="auth-intro" aria-labelledby="auth-intro-title">
            <span className="auth-intro-kicker"><Sparkles size={15} /> GOOD FOOD, MADE SIMPLE</span>
            <h1 id="auth-intro-title">Craving something good? <em>Just ask.</em></h1>
            <p>Discover food that fits your mood, your preferences, and your budget. Genie makes every step feel effortless.</p>
            <div className="auth-feature-row">
              <div><span><Sparkles size={17} /></span><strong>Thoughtful picks</strong><small>Made for your tastes</small></div>
              <div><span><ShieldCheck size={17} /></span><strong>Food that fits</strong><small>Diet and allergens first</small></div>
              <div><span><Truck size={17} /></span><strong>Easy tracking</strong><small>From cart to doorstep</small></div>
            </div>
          </section>
          <form className="auth-card" onSubmit={submitAuth}>
            <div className="auth-card-heading"><span className="auth-card-icon"><UtensilsCrossed size={21} /></span><span className="eyebrow">WELCOME TO TWIGGY</span><h2>{authMode === 'login' ? 'Welcome back' : 'Join the table'}</h2><p>{authMode === 'login' ? 'Sign in and pick up where you left off.' : 'Tell us a little about yourself to get started.'}</p></div>
            <div className="auth-mode-tabs" aria-label="Account access"><button type="button" className={authMode === 'login' ? 'active' : ''} aria-pressed={authMode === 'login'} onClick={() => { setAuthMode('login'); setAuthError(''); }}>Sign in</button><button type="button" className={authMode === 'signup' ? 'active' : ''} aria-pressed={authMode === 'signup'} onClick={() => { setAuthMode('signup'); setAuthError(''); }}>Create account</button></div>
            <div className="auth-fields">
              <div className="auth-field"><label htmlFor="auth-email">Email or username</label><div className="auth-input-wrap"><Mail size={18} aria-hidden="true" /><input id="auth-email" type="text" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@example.com" /></div></div>
              <div className="auth-field"><label htmlFor="auth-password">Password</label><div className="auth-input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input id="auth-password" type={showPassword ? 'text' : 'password'} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} required placeholder="Enter your password" /><button type="button" className="auth-password-toggle" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></div>
              {authMode === 'signup' && <div className="auth-signup-extra"><div className="auth-selects"><div className="auth-field"><label htmlFor="auth-city">Your city</label><select id="auth-city" className="auth-select" value={loginCity} onChange={(event) => setLoginCity(event.target.value)}>{CITIES.map((city) => <option key={city}>{city}</option>)}</select></div><div className="auth-field"><label htmlFor="auth-diet">Food preference</label><select id="auth-diet" className="auth-select" value={loginDiet} onChange={(event) => setLoginDiet(event.target.value)}><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></div></div><div className="auth-allergens"><div><strong>Foods to avoid</strong><small>Optional · choose any allergens</small></div><div className="chip-list">{ALLERGENS.map((allergen) => <button key={allergen} type="button" aria-pressed={loginAllergens.includes(allergen)} className={`filter-chip ${loginAllergens.includes(allergen) ? 'selected' : ''}`} onClick={() => setLoginAllergens((current) => current.includes(allergen) ? current.filter((item) => item !== allergen) : [...current, allergen])}>{loginAllergens.includes(allergen) && <Check size={13} />}{allergen}</button>)}</div></div></div>}
            </div>
            {authError && <p className="form-error" role="alert">{authError}</p>}{notice && <p className="form-error" role="status">{notice}</p>}
            <button className="primary-button auth-submit" type="submit" disabled={authBusy}>{authBusy ? 'Please wait...' : authMode === 'login' ? 'Sign in to Twiggy' : 'Create my account'} <ArrowRight size={18} /></button>
            <p className="auth-card-footnote"><ShieldCheck size={14} /> Your food preferences stay with your account.</p>
          </form>
        </div>
      </div>
    </main>
  );

  const name = profile?.email.split('@')[0] || 'there';
  const activeOrder = orders.find((order) => !['DELIVERED', 'CANCELLED'].includes(order.status));
  const itemCount = cart?.items.reduce((count, item) => count + item.quantity, 0) || 0;

  return <div className="dashboard-page">
    <header className="dashboard-header"><div className="dashboard-container header-inner"><div className="brand"><span className="brand-mark"><UtensilsCrossed size={22} /></span><span>Twiggy <strong>Genie</strong></span></div><div className="header-actions"><span className="header-location"><MapPin size={16} />{profile?.city || 'Your city'}</span><span className="header-account"><span className="avatar">{name[0]?.toUpperCase()}</span><span className="account-name">{name}</span></span><button type="button" className="signout-button" onClick={signOut} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button></div></div></header>
    <main className="dashboard-container dashboard-main"><div className="dashboard-heading"><div><span className="eyebrow"><Sparkles size={14} /> YOUR FOOD DASHBOARD</span><h1>What sounds good today?</h1><p>Ask Genie for ideas, build your cart, and keep track of every bite.</p></div>{activeOrder && <div className="active-order-pill"><span className="live-dot" /> Order {activeOrder.status.replaceAll('_', ' ').toLowerCase()}</div>}</div>
      <div className="dashboard-grid">
        <section className="chat-card" aria-label="Chat with Genie"><div className="chat-header"><div className="chat-header-title"><span className="chat-icon"><Sparkles size={19} /></span><div><h2>Chat with Genie</h2><p><span className="live-dot" /> Here to help you choose</p></div></div></div>
          <div className="chat-scroll" aria-live="polite">{messages.length === 0 ? <div className="chat-empty"><span className="chat-empty-icon"><MessageCircle size={29} /></span><h3>Let&apos;s find something delicious</h3><p>Tell me what you&apos;re in the mood for, or try one of these ideas.</p><div className="suggestion-grid">{SUGGESTIONS.map((suggestion) => <button key={suggestion.title} type="button" className="suggestion-card" onClick={() => void sendMessage(suggestion.prompt)}><span>{suggestion.title}</span><small>{suggestion.detail}</small><ChevronRight size={16} /></button>)}</div></div> : <div className="message-list">{messages.map((message) => <div key={message.id} className={`message-row ${message.role === 'user' ? 'from-user' : ''}`}><span className="message-avatar">{message.role === 'user' ? name[0]?.toUpperCase() : <Sparkles size={16} />}</span><div className="message-content"><span className="message-author">{message.role === 'user' ? 'You' : 'Genie'}</span><div className="message-bubble">{message.content || (isStreaming && message.id === messages.at(-1)?.id ? 'Genie is thinking...' : '')}</div>{message.tools && message.tools.length > 0 && <div className="tool-activity" aria-label="MCP activity"><div className="tool-activity-heading"><Sparkles size={14} /><strong>MCP activity</strong><span>Used for this reply</span></div><ol className="tool-list">{message.tools.map((trace) => { const failed = trace.result !== undefined && typeof trace.result === 'object' && trace.result !== null && 'error' in trace.result; return <li key={trace.toolCallId} className="tool-step"><span className={`tool-step-icon ${failed ? 'failed' : trace.result === undefined ? 'running' : 'complete'}`}>{trace.result === undefined ? <Clock3 size={13} /> : failed ? '!' : <Check size={13} />}</span><div className="tool-step-body"><strong>{TOOL_TITLES[trace.toolName] || trace.toolName.replaceAll('_', ' ')}</strong><small>{toolSummary(trace)}</small><details className="tool-detail"><summary>View tool details</summary><pre>{JSON.stringify({ tool: trace.toolName, input: trace.args, output: trace.result }, null, 2)}</pre></details></div></li>; })}</ol></div>}</div></div>)}<div ref={endRef} /></div>}</div>
          <div className="prompt-strip"><span>Try asking</span>{TRY_ASKING.map((prompt) => <button key={prompt} type="button" disabled={isStreaming} onClick={() => void sendMessage(prompt)}>{prompt}</button>)}</div>
          <div className="chat-composer"><div className="composer-top">{voiceStatus !== 'idle' && <span className="voice-status" role="status">{voiceStatus === 'generating' ? 'Preparing voice…' : 'Playing voice'}</span>}<div className="composer-toggles" aria-label="Reply options"><label className="reply-language"><Languages size={15} /><span className="sr-only">Reply language</span><select value={replyLanguage} aria-label="Reply language" onChange={(event) => { stopVoice(); setReplyLanguage(event.target.value as ReplyLanguage); }}><option value="english">English</option><option value="hindi">Hindi</option><option value="hinglish">Hinglish</option></select></label><button type="button" className={`composer-toggle ${voiceOutput ? 'selected' : ''}`} aria-pressed={voiceOutput} onClick={toggleVoiceOutput}>{voiceOutput ? <Volume2 size={15} /> : <VolumeX size={15} />} Voice reply</button></div></div><form className="composer-form" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}><button type="button" className={`mic-button ${isListening ? 'listening' : ''}`} onClick={toggleVoiceInput} aria-label={isListening ? 'Listening' : 'Use voice input'} title="Use voice input"><Mic size={20} /></button><input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about food, your cart, or an order..." aria-label="Message Genie" /><button type="submit" className="send-button" disabled={isStreaming || !input.trim()} aria-label="Send message"><Send size={18} /><span>Send</span></button></form></div>
        </section>
        <aside className="dashboard-sidebar" aria-label="Your food details">
          <section className="side-card"><div className="side-heading"><span className="side-icon green"><ShieldCheck size={18} /></span><div><h2>Your preferences</h2><p>We&apos;ll keep these in mind</p></div>{savingProfile && <span className="saving-label">Saving...</span>}</div>{profile ? <><div className="preference-fields"><label>Delivery city<select value={profile.city} disabled={savingProfile} onChange={(event) => void updateProfile({ city: event.target.value })}>{CITIES.map((city) => <option key={city}>{city}</option>)}</select></label><label>Dietary choice<select value={profile.diet} disabled={savingProfile} onChange={(event) => void updateProfile({ diet: event.target.value })}><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></label></div><div className="allergen-heading"><span>Foods to avoid</span><small>Select any that apply</small></div><div className="chip-list">{ALLERGENS.map((allergen) => { const selected = profile.allergens.includes(allergen); return <button key={allergen} type="button" aria-pressed={selected} disabled={savingProfile} className={`filter-chip ${selected ? 'selected' : ''}`} onClick={() => void updateProfile({ allergens: selected ? profile.allergens.filter((item) => item !== allergen) : [...profile.allergens, allergen] })}>{selected && <Check size={13} />}{allergen}</button>; })}</div></> : <p className="muted">Loading your preferences...</p>}</section>
          <section className="side-card"><div className="side-heading"><span className="side-icon orange"><ShoppingBag size={18} /></span><div><h2>Your cart</h2><p>{itemCount ? `${itemCount} ${itemCount === 1 ? 'item' : 'items'}${cart?.restaurant ? ` · ${cart.restaurant.name}` : ''}` : 'Ready when you are'}</p></div>{itemCount > 0 && <button type="button" className="icon-action" onClick={() => void clearCart()} disabled={clearingCart} aria-label="Clear cart" title="Clear cart"><Trash2 size={17} /></button>}</div>{itemCount === 0 ? <div className="side-empty"><ShoppingBag size={27} /><strong>Your cart is empty</strong><span>Ask Genie to add something tasty.</span></div> : <><div className="cart-items">{cart?.items.map((item) => <div key={item.dish_id} className="cart-item"><span className="cart-item-quantity">{item.quantity}×</span><span className="cart-item-name">{item.name}</span><strong>{money(item.subtotal)}</strong></div>)}</div><div className="cart-total"><span>Total</span><strong>{money(cart?.total_amount || 0)}</strong></div>{cart && !cart.within_budget && <p className="budget-note">This is above your usual {money(cart.user_budget)} budget.</p>}<button type="button" className="text-action" disabled={isStreaming} onClick={() => void sendMessage('Please preview my order and show the total before I confirm.')}>Review order with Genie <ArrowRight size={15} /></button></>}</section>
          <section className="side-card"><div className="side-heading"><span className="side-icon cream"><Truck size={19} /></span><div><h2>Your orders</h2><p>Updates as they happen</p></div><button type="button" className="icon-action" aria-label="Refresh orders" title="Refresh orders" onClick={() => void loadData(token).catch(() => setNotice('Could not refresh orders.'))}><RefreshCw size={17} /></button></div>{orders.length === 0 ? <div className="side-empty"><Clock3 size={27} /><strong>No orders yet</strong><span>Placed orders will appear here.</span></div> : <div className="order-list">{orders.slice(0, 3).map((order) => { const step = STEPS.indexOf(order.status); return <div key={order.order_id} className="order-card"><div className="order-top"><strong>{order.restaurant}</strong><span>{money(order.total_amount)}</span></div><div className="order-meta"><span className={`order-status ${order.status === 'CANCELLED' ? 'cancelled' : ''}`}>{order.status.replaceAll('_', ' ')}</span><span>#{order.order_id.slice(0, 8)}</span></div><div className="order-progress" aria-label={`Order status: ${order.status.replaceAll('_', ' ')}`}>{STEPS.map((status, index) => <span key={status} className={index <= step ? 'complete' : ''} />)}</div></div>; })}</div>}</section>
        </aside>
      </div>
    </main>
    {notice && <div className="toast" role="status">{notice}</div>}
  </div>;
}
