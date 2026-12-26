'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CartData, ChatEvent, ChatMessage, OrderData, UserProfile } from '@/components/dashboard/types';
import { resolveReplyLanguage, type ReplyLanguage } from '@/lib/shared/reply-language';
interface SpeechRecognitionLike {
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  start: () => void;
}

export function useTwiggyGenie() {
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

  return {
    ready, token, setToken, profile, messages, input, setInput, isStreaming, cart, orders,
    replyLanguage, setReplyLanguage, voiceOutput, voiceStatus, isListening,
    savingProfile, clearingCart, notice, setNotice, loadData, signOut,
    updateProfile, clearCart, toggleVoiceInput, stopVoice, toggleVoiceOutput, sendMessage,
  };
}