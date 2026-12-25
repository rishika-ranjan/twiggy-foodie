import { Check, Clock3, Sparkles } from 'lucide-react';
import { money } from '@/lib/shared/format';
import type { ToolTrace } from './types';

const TOOL_TITLES: Record<string, string> = {
  search_restaurants: 'Search restaurants',
  get_menu: 'Check menu',
  add_to_cart: 'Add to cart',
  view_cart: 'View cart',
  preview_order: 'Preview order',
  place_order: 'Place order',
  track_order: 'Track order',
  cancel_order: 'Cancel order',
};

function toolSummary(trace: ToolTrace): string {
  if (trace.result === undefined) return 'Working...';
  if (Array.isArray(trace.result)) return `${trace.result.length} restaurants found`;
  const result = trace.result && typeof trace.result === 'object' ? trace.result as Record<string, unknown> : null;
  if (result?.error) return String(result.error);
  if (trace.toolName === 'get_menu' && Array.isArray(result?.dishes)) return `${result.dishes.length} dishes checked`;
  if ((trace.toolName === 'add_to_cart' || trace.toolName === 'view_cart') && Array.isArray(result?.items)) return `${result.items.length} ${result.items.length === 1 ? 'item' : 'items'} in cart`;
  if (trace.toolName === 'preview_order' && typeof result?.total_amount === 'number') return `Total ${money(result.total_amount)} · waiting for your confirmation`;
  if (trace.toolName === 'place_order') return 'Order placed';
  if (trace.toolName === 'track_order' && typeof result?.status === 'string') return `Status: ${result.status.replaceAll('_', ' ').toLowerCase()}`;
  if (trace.toolName === 'cancel_order') return 'Order cancelled';
  return 'Completed';
}

export function ToolActivity({ tools }: { tools: ToolTrace[] }) {
  if (tools.length === 0) return null;

  return (
    <div className="tool-activity" aria-label="MCP activity">
      <div className="tool-activity-heading"><Sparkles size={14} /><strong>MCP activity</strong><span>Used for this reply</span></div>
      <ol className="tool-list">
        {tools.map((trace) => {
          const failed = trace.result !== undefined && typeof trace.result === 'object' && trace.result !== null && 'error' in trace.result;
          return (
            <li key={trace.toolCallId} className="tool-step">
              <span className={`tool-step-icon ${failed ? 'failed' : trace.result === undefined ? 'running' : 'complete'}`}>
                {trace.result === undefined ? <Clock3 size={13} /> : failed ? '!' : <Check size={13} />}
              </span>
              <div className="tool-step-body">
                <strong>{TOOL_TITLES[trace.toolName] || trace.toolName.replaceAll('_', ' ')}</strong>
                <small>{toolSummary(trace)}</small>
                <details className="tool-detail">
                  <summary>View tool details</summary>
                  <pre>{JSON.stringify({ tool: trace.toolName, input: trace.args, output: trace.result }, null, 2)}</pre>
                </details>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
