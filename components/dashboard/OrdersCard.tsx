'use client';

import { Clock3, RefreshCw, Truck } from 'lucide-react';
import { money } from '@/lib/shared/format';
import { ORDER_STEPS } from '@/lib/shared/food-options';
import type { OrderData } from './types';

export function OrdersCard({ orders, onRefresh }: { orders: OrderData[]; onRefresh: () => void }) {
  return (
    <section className="side-card">
      <div className="side-heading"><span className="side-icon cream"><Truck size={19} /></span><div><h2>Your orders</h2><p>Updates as they happen</p></div><button type="button" className="icon-action" aria-label="Refresh orders" title="Refresh orders" onClick={onRefresh}><RefreshCw size={17} /></button></div>
      {orders.length === 0 ? (
        <div className="side-empty"><Clock3 size={27} /><strong>No orders yet</strong><span>Placed orders will appear here.</span></div>
      ) : (
        <div className="order-list">
          {orders.slice(0, 3).map((order) => {
            const step = ORDER_STEPS.indexOf(order.status);
            return <div key={order.order_id} className="order-card"><div className="order-top"><strong>{order.restaurant}</strong><span>{money(order.total_amount)}</span></div><div className="order-meta"><span className={`order-status ${order.status === 'CANCELLED' ? 'cancelled' : ''}`}>{order.status.replaceAll('_', ' ')}</span><span>#{order.order_id.slice(0, 8)}</span></div><div className="order-progress" aria-label={`Order status: ${order.status.replaceAll('_', ' ')}`}>{ORDER_STEPS.map((status, index) => <span key={status} className={index <= step ? 'complete' : ''} />)}</div></div>;
          })}
        </div>
      )}
    </section>
  );
}
