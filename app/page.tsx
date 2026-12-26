'use client';

import { Sparkles } from 'lucide-react';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { CartCard } from '@/components/dashboard/CartCard';
import { ChatPanel } from '@/components/dashboard/ChatPanel';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { DashboardHeading } from '@/components/dashboard/DashboardHeading';
import { OrdersCard } from '@/components/dashboard/OrdersCard';
import { PreferencesCard } from '@/components/dashboard/PreferencesCard';
import { useTwiggyGenie } from '@/hooks/useTwiggyGenie';

export default function TwiggyGeniePage() {
  const {
    ready, token, setToken, profile, messages, input, setInput, isStreaming, cart, orders,
    replyLanguage, setReplyLanguage, voiceOutput, voiceStatus, isListening,
    savingProfile, clearingCart, notice, setNotice, loadData, signOut,
    updateProfile, clearCart, toggleVoiceInput, stopVoice, toggleVoiceOutput, sendMessage,
  } = useTwiggyGenie();

  if (!ready) return <div className="app-loading" aria-label="Loading Twiggy Genie"><Sparkles size={28} /></div>;
  if (!token) return <AuthScreen onAuthenticated={(nextToken, verificationAvailable) => { setToken(nextToken); if (verificationAvailable === false) setNotice('Email verification is not configured for this environment.'); }} notice={notice} />;

  const name = profile?.username || profile?.email.split('@')[0] || 'there';

  return (
    <div className="dashboard-page">
      <DashboardHeader profile={profile} onSignOut={signOut} />
      <main className="dashboard-container dashboard-main">
        <DashboardHeading orders={orders} />
        <div className="dashboard-grid">
          <ChatPanel
            messages={messages}
            name={name}
            input={input}
            onInputChange={setInput}
            onSendMessage={(prompt) => void sendMessage(prompt)}
            isStreaming={isStreaming}
            replyLanguage={replyLanguage}
            onLanguageChange={(language) => { stopVoice(); setReplyLanguage(language); }}
            voiceOutput={voiceOutput}
            voiceStatus={voiceStatus}
            onToggleVoiceOutput={toggleVoiceOutput}
            isListening={isListening}
            onToggleVoiceInput={toggleVoiceInput}
          />
          <aside className="dashboard-sidebar" aria-label="Your food details">
            <PreferencesCard profile={profile} saving={savingProfile} onUpdate={(patch) => void updateProfile(patch)} />
            <CartCard cart={cart} clearing={clearingCart} isStreaming={isStreaming} onClear={() => void clearCart()} onReview={() => void sendMessage('Please preview my order and show the total before I confirm.')} />
            <OrdersCard orders={orders} onRefresh={() => void loadData(token).catch(() => setNotice('Could not refresh orders.'))} />
          </aside>
        </div>
      </main>
      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  );
}
