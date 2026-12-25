import { UtensilsCrossed } from 'lucide-react';

export function Brand({ iconSize = 22 }: { iconSize?: number }) {
  return (
    <div className="brand">
      <span className="brand-mark"><UtensilsCrossed size={iconSize} /></span>
      <span>Twiggy <strong>Genie</strong></span>
    </div>
  );
}
