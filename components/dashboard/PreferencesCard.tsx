'use client';

import { Check, ShieldCheck } from 'lucide-react';
import { ALLERGENS, CITIES } from '@/lib/shared/food-options';
import type { UserProfile } from './types';

interface Props {
  profile: UserProfile | null;
  saving: boolean;
  onUpdate: (patch: Partial<UserProfile>) => void;
}

export function PreferencesCard({ profile, saving, onUpdate }: Props) {
  return (
    <section className="side-card">
      <div className="side-heading"><span className="side-icon green"><ShieldCheck size={18} /></span><div><h2>Your preferences</h2><p>We&apos;ll keep these in mind</p></div>{saving && <span className="saving-label">Saving...</span>}</div>
      {profile ? (
        <>
          <div className="preference-fields">
            <label>Delivery city<select value={profile.city} disabled={saving} onChange={(event) => onUpdate({ city: event.target.value })}>{CITIES.map((city) => <option key={city}>{city}</option>)}</select></label>
            <label>Dietary choice<select value={profile.diet} disabled={saving} onChange={(event) => onUpdate({ diet: event.target.value })}><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></label>
          </div>
          <div className="allergen-heading"><span>Foods to avoid</span><small>Select any that apply</small></div>
          <div className="chip-list">
            {ALLERGENS.map((allergen) => {
              const selected = profile.allergens.includes(allergen);
              return <button key={allergen} type="button" aria-pressed={selected} disabled={saving} className={`filter-chip ${selected ? 'selected' : ''}`} onClick={() => onUpdate({ allergens: selected ? profile.allergens.filter((item) => item !== allergen) : [...profile.allergens, allergen] })}>{selected && <Check size={13} />}{allergen}</button>;
            })}
          </div>
        </>
      ) : <p className="muted">Loading your preferences...</p>}
    </section>
  );
}
