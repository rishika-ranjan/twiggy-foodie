'use client';

import { ArrowRight, ShoppingBag, Trash2 } from 'lucide-react';
import { money } from '@/lib/shared/format';
import type { CartData } from './types';

interface Props {
  cart: CartData | null;
  clearing: boolean;
  isStreaming: boolean;
  onClear: () => void;
  onReview: () => void;
}

export function CartCard({ cart, clearing, isStreaming, onClear, onReview }: Props) {
  const itemCount = cart?.items.reduce((count, item) => count + item.quantity, 0) || 0;

  return (
    <section className="side-card">
      <div className="side-heading">
        <span className="side-icon orange"><ShoppingBag size={18} /></span>
        <div><h2>Your cart</h2><p>{itemCount ? `${itemCount} ${itemCount === 1 ? 'item' : 'items'}${cart?.restaurant ? ` · ${cart.restaurant.name}` : ''}` : 'Ready when you are'}</p></div>
        {itemCount > 0 && <button type="button" className="icon-action" onClick={onClear} disabled={clearing} aria-label="Clear cart" title="Clear cart"><Trash2 size={17} /></button>}
      </div>
      {itemCount === 0 ? (
        <div className="side-empty"><ShoppingBag size={27} /><strong>Your cart is empty</strong><span>Ask Genie to add something tasty.</span></div>
      ) : (
        <>
          <div className="cart-items">{cart?.items.map((item) => <div key={item.dish_id} className="cart-item"><span className="cart-item-quantity">{item.quantity}×</span><span className="cart-item-name">{item.name}</span><strong>{money(item.subtotal)}</strong></div>)}</div>
          <div className="cart-total"><span>Total</span><strong>{money(cart?.total_amount || 0)}</strong></div>
          {cart && !cart.within_budget && <p className="budget-note">This is above your usual {money(cart.user_budget)} budget.</p>}
          <button type="button" className="text-action" disabled={isStreaming} onClick={onReview}>Review order with Genie <ArrowRight size={15} /></button>
        </>
      )}
    </section>
  );
}
