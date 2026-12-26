import { LogOut, MapPin } from 'lucide-react';
import { Brand } from '@/components/Brand';
import type { UserProfile } from './types';

export function DashboardHeader({ profile, onSignOut }: { profile: UserProfile | null; onSignOut: () => void }) {
  const name = profile?.username || profile?.email.split('@')[0] || 'there';

  return (
    <header className="dashboard-header">
      <div className="dashboard-container header-inner">
        <Brand />
        <div className="header-actions">
          <span className="header-location"><MapPin size={16} />{profile?.city || 'Your city'}</span>
          <span className="header-account"><span className="avatar">{name[0]?.toUpperCase()}</span><span className="account-name">{name}</span></span>
          <button type="button" className="signout-button" onClick={onSignOut} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
        </div>
      </div>
    </header>
  );
}
