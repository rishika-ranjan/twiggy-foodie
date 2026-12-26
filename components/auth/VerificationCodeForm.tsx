'use client';

import { ArrowLeft, ArrowRight, Mail } from 'lucide-react';
import type { FormEvent } from 'react';

interface Props {
  email: string;
  code: string;
  onCodeChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onResend: () => void;
  onBack: () => void;
  busy: boolean;
  error: string;
  message: string;
}

export function VerificationCodeForm({ email, code, onCodeChange, onSubmit, onResend, onBack, busy, error, message }: Props) {
  return (
    <form className="auth-card" onSubmit={onSubmit}>
      <div className="auth-card-heading">
        <span className="auth-card-icon"><Mail size={21} /></span>
        <span className="eyebrow">ONE MORE STEP</span>
        <h2>Check your email</h2>
        <p>Enter the six-digit code sent to <strong>{email}</strong>. It expires in 10 minutes.</p>
      </div>
      <div className="auth-fields">
        <div className="auth-field">
          <label htmlFor="verification-code">Verification code</label>
          <input id="verification-code" className="verification-code-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => onCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))} required placeholder="000000" />
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      <button className="primary-button auth-submit" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Checking code...' : 'Verify and continue'} <ArrowRight size={18} /></button>
      <div className="verification-actions">
        <button type="button" onClick={onBack} disabled={busy}><ArrowLeft size={15} /> Back</button>
        <button type="button" onClick={onResend} disabled={busy}>Resend code</button>
      </div>
    </form>
  );
}
