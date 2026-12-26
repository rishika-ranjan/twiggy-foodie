import type { ReplyLanguage } from '@/lib/shared/reply-language';

export interface ToolTrace { toolCallId: string; toolName: string; args: unknown; result?: unknown }
export interface ChatMessage { id: string; role: 'user' | 'assistant'; content: string; language?: ReplyLanguage; tools?: ToolTrace[] }
export interface CartData {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; subtotal: number }[];
  total_amount: number;
  user_budget: number;
  within_budget: boolean;
}
export interface OrderData { order_id: string; restaurant: string; status: string; total_amount: number }
export interface UserProfile { email: string; username?: string | null; apiToken: string; city: string; diet: string; allergens: string[]; defaultBudget: number }
export interface ChatEvent { type: string; text?: string; error?: string; toolCallId?: string; toolName?: string; args?: unknown; result?: unknown }
