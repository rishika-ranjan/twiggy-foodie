'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles, Truck, UtensilsCrossed } from 'lucide-react';
import { Brand } from '@/components/Brand';
import { ALLERGENS, CITIES } from '@/lib/shared/food-options';
import { VerificationCodeForm } from './VerificationCodeForm';

export function AuthScreen({ onAuthenticated, notice }: { onAuthenticated: (token: string, verificationAvailable?: boolean) => void; notice: string }) {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [verificationEmail, setVerificationEmail] = useState('');
  const [needsLegacyEmail, setNeedsLegacyEmail] = useState(false);
  const [challenge, setChallenge] = useState<{ id: string; email: string } | null>(null);
  const [code, setCode] = useState('');
  const [verificationMessage, setVerificationMessage] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginCity, setLoginCity] = useState('Bengaluru');
  const [loginDiet, setLoginDiet] = useState('veg');
  const [loginAllergens, setLoginAllergens] = useState<string[]>([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const submitAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError('');
    try {
      const response = await fetch(authMode === 'login' ? '/api/auth/login' : '/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authMode === 'login'
          ? { identifier: email.trim(), password, ...(needsLegacyEmail ? { verificationEmail: verificationEmail.trim() } : {}) }
          : { username: username.trim(), email: email.trim(), password, city: loginCity, diet: loginDiet, allergens: loginAllergens }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not sign in.');
      if (data.requiresEmail) {
        setNeedsLegacyEmail(true);
        return;
      }
      if (data.verificationRequired) {
        setChallenge({ id: data.challengeId, email: data.email });
        setVerificationMessage('A new code is on its way.');
        setPassword('');
        return;
      }
      onAuthenticated(data.token, data.verificationAvailable);
      setPassword('');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!challenge) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      const response = await fetch('/api/auth/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId: challenge.id, code }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not verify the code.');
      onAuthenticated(data.token);
      setChallenge(null);
      setCode('');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not verify the code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const resendCode = async () => {
    if (!challenge) return;
    setAuthBusy(true);
    setAuthError('');
    setVerificationMessage('');
    try {
      const response = await fetch('/api/auth/resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId: challenge.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not resend the code.');
      setChallenge({ id: data.challengeId, email: data.email });
      setCode('');
      setVerificationMessage('A new code is on its way.');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not resend the code.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-shell">
        <header className="auth-header">
          <Brand iconSize={23} />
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
          {challenge ? (
            <VerificationCodeForm email={challenge.email} code={code} onCodeChange={setCode} onSubmit={verifyCode} onResend={() => void resendCode()} onBack={() => { setChallenge(null); setCode(''); setAuthError(''); setVerificationMessage(''); }} busy={authBusy} error={authError} message={verificationMessage} />
          ) : <form className="auth-card" onSubmit={submitAuth}>
            <div className="auth-card-heading">
              <span className="auth-card-icon"><UtensilsCrossed size={21} /></span>
              <span className="eyebrow">WELCOME TO TWIGGY</span>
              <h2>{authMode === 'login' ? 'Welcome back' : 'Join the table'}</h2>
              <p>{authMode === 'login' ? 'Sign in and pick up where you left off.' : 'Tell us a little about yourself to get started.'}</p>
            </div>
            <div className="auth-mode-tabs" aria-label="Account access">
              <button type="button" className={authMode === 'login' ? 'active' : ''} aria-pressed={authMode === 'login'} onClick={() => { setAuthMode('login'); setNeedsLegacyEmail(false); setAuthError(''); }}>Sign in</button>
              <button type="button" className={authMode === 'signup' ? 'active' : ''} aria-pressed={authMode === 'signup'} onClick={() => { setAuthMode('signup'); setNeedsLegacyEmail(false); setAuthError(''); }}>Create account</button>
            </div>
            <div className="auth-fields">
              {authMode === 'signup' && <div className="auth-field"><label htmlFor="auth-username">Username</label><div className="auth-input-wrap"><UtensilsCrossed size={18} aria-hidden="true" /><input id="auth-username" type="text" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}" required placeholder="Choose a username" /></div></div>}
              <div className="auth-field">
                <label htmlFor="auth-email">{authMode === 'login' ? 'Email or username' : 'Email address'}</label>
                <div className="auth-input-wrap"><Mail size={18} aria-hidden="true" /><input id="auth-email" type={authMode === 'login' ? 'text' : 'email'} autoComplete={authMode === 'login' ? 'username' : 'email'} value={email} onChange={(event) => setEmail(event.target.value)} required placeholder={authMode === 'login' ? 'Email or username' : 'you@example.com'} /></div>
              </div>
              <div className="auth-field">
                <label htmlFor="auth-password">Password</label>
                <div className="auth-input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input id="auth-password" type={showPassword ? 'text' : 'password'} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} required placeholder="Enter your password" /><button type="button" className="auth-password-toggle" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
              </div>
              {authMode === 'login' && needsLegacyEmail && <div className="auth-field"><label htmlFor="verification-email">Email for verification</label><div className="auth-input-wrap"><Mail size={18} aria-hidden="true" /><input id="verification-email" type="email" autoComplete="email" value={verificationEmail} onChange={(event) => setVerificationEmail(event.target.value)} required placeholder="Your real email address" /></div><small className="auth-field-help">Your existing username-only account needs an email to receive the code.</small></div>}
              {authMode === 'signup' && (
                <div className="auth-signup-extra">
                  <div className="auth-selects">
                    <div className="auth-field"><label htmlFor="auth-city">Your city</label><select id="auth-city" className="auth-select" value={loginCity} onChange={(event) => setLoginCity(event.target.value)}>{CITIES.map((city) => <option key={city}>{city}</option>)}</select></div>
                    <div className="auth-field"><label htmlFor="auth-diet">Food preference</label><select id="auth-diet" className="auth-select" value={loginDiet} onChange={(event) => setLoginDiet(event.target.value)}><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></div>
                  </div>
                  <div className="auth-allergens">
                    <div><strong>Foods to avoid</strong><small>Optional · choose any allergens</small></div>
                    <div className="chip-list">{ALLERGENS.map((allergen) => <button key={allergen} type="button" aria-pressed={loginAllergens.includes(allergen)} className={`filter-chip ${loginAllergens.includes(allergen) ? 'selected' : ''}`} onClick={() => setLoginAllergens((current) => current.includes(allergen) ? current.filter((item) => item !== allergen) : [...current, allergen])}>{loginAllergens.includes(allergen) && <Check size={13} />}{allergen}</button>)}</div>
                  </div>
                </div>
              )}
            </div>
            {authError && <p className="form-error" role="alert">{authError}</p>}
            {notice && <p className="form-error" role="status">{notice}</p>}
            <button className="primary-button auth-submit" type="submit" disabled={authBusy}>{authBusy ? 'Please wait...' : needsLegacyEmail ? 'Send verification code' : authMode === 'login' ? 'Sign in to Twiggy' : 'Create my account'} <ArrowRight size={18} /></button>
            <p className="auth-card-footnote"><ShieldCheck size={14} /> Your food preferences stay with your account.</p>
          </form>}
        </div>
      </div>
    </main>
  );
}
