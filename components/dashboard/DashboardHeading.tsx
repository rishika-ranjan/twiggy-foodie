import { Sparkles } from 'lucide-react';
import type { OrderData } from './types';

export function DashboardHeading({ orders }: { orders: OrderData[] }) {
  const activeOrder = orders.find((order) => !['DELIVERED', 'CANCELLED'].includes(order.status));

  return (
    <div className="dashboard-heading">
      <div><span className="eyebrow"><Sparkles size={14} /> YOUR FOOD DASHBOARD</span><h1>What sounds good today?</h1><p>Ask Genie for ideas, build your cart, and keep track of every bite.</p></div>
      {activeOrder && <div className="active-order-pill"><span className="live-dot" /> Order {activeOrder.status.replaceAll('_', ' ').toLowerCase()}</div>}
    </div>
  );
}
