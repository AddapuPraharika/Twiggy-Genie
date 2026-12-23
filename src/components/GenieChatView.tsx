import { useState, useRef, useEffect, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send,
  Wrench,
  ChevronDown,
  CheckCircle2,
  ShieldAlert,
  Plus,
  ArrowUpRight,
  FileText,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { EASE_SETTLE, SPRING_SNAPPY } from '../lib/motion.ts';
import type {
  CartState,
  ChatMessage,
  ConversationSummary,
  OrderPreview,
  OrderRecord,
  ToolTraceEntry,
  UserProfile,
} from '../types.ts';

interface GenieChatViewProps {
  profile: UserProfile;
  onCartUpdated: (cart: CartState) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onOpenInvoice: (orderId: string) => void;
}

const SUGGESTED_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'I want prawn curry',
  'Get me a light Jain lunch',
  'Order 10 paneer biryanis for the office',
  'Order from Shahi Mithai Point 7, whatever they recommend',
  'Something nice',
];

function renderSimpleBoldText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#18201C]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function ToolTraceAccordion({ traces }: { traces: ToolTraceEntry[] }) {
  const [open, setOpen] = useState(false);
  const blockedCount = traces.filter((t) => !t.ok).length;

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-[#E2DFD3] bg-white text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[#55615B] transition-colors hover:bg-[#F6F4ED] hover:text-[#113C2B]"
      >
        <span className="inline-flex items-center gap-2 font-medium">
          <Wrench className="h-3.5 w-3.5 text-[#113C2B]" />
          <span>
            {traces.length} MCP tool call{traces.length === 1 ? '' : 's'}
          </span>
          {blockedCount > 0 && (
            <span className="text-[#C2410C]">· {blockedCount} blocked by guardrail</span>
          )}
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2, ease: EASE_SETTLE }}
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: EASE_SETTLE }}
            className="overflow-hidden"
          >
            <div className="divide-y divide-[#E2DFD3] border-t border-[#E2DFD3] px-3.5 py-1">
              {traces.map((t, i) => (
                <div key={`${t.tool}-${i}`} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#113C2B]">{t.tool}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        t.ok ? 'text-[#55615B]' : 'font-medium text-[#C2410C]'
                      }`}
                    >
                      {t.durationMs} ms · {t.ok ? 'OK' : 'BLOCKED'}
                    </span>
                  </div>
                  <p className={`mt-1 ${t.ok ? 'text-[#55615B]' : 'text-[#9A3412]'}`}>
                    {t.resultSummary}
                  </p>
                  {Object.keys(t.args).length > 0 && (
                    <pre className="mt-1.5 overflow-x-auto rounded-lg border border-[#E2DFD3] bg-[#F6F4ED] p-2 font-mono text-[10px] text-[#55615B]">
                      {JSON.stringify(t.args)}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function InlinePreviewCard({
  preview,
  busy,
  onConfirm,
}: {
  preview: OrderPreview;
  busy: boolean;
  onConfirm: (confirmationId: string, highValueApproved: boolean) => void;
}) {
  const [highValueChecked, setHighValueChecked] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING_SNAPPY}
      className="mt-3.5 rounded-2xl border border-[#113C2B]/20 bg-white p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#113C2B]">
          <CheckCircle2 className="h-4 w-4 text-[#113C2B]" />
          Order preview ready
        </div>
        <span className="font-mono text-xs text-[#55615B] tabular-nums">
          ETA ~{preview.etaMinutes} min
        </span>
      </div>
      <p className="mt-1 text-xs text-[#55615B]">
        {preview.restaurant.name} · {preview.deliveryAddress}
      </p>

      <div className="mt-3 divide-y divide-[#E2DFD3] rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-1 text-xs">
        {preview.items.map((item) => (
          <div key={item.dishId} className="flex items-center justify-between py-2">
            <span className="text-[#18201C]">
              {item.quantity} × {item.name}
            </span>
            <span className="font-mono font-medium tabular-nums text-[#18201C]">
              ₹{item.lineTotal}
            </span>
          </div>
        ))}
        {(preview.discount ?? 0) > 0 && (
          <div className="flex items-center justify-between py-2 font-medium text-[#113C2B]">
            <span>Discount{preview.discountLabel ? ` (${preview.discountLabel})` : ''}</span>
            <span className="font-mono tabular-nums">− ₹{preview.discount}</span>
          </div>
        )}
        <div className="flex items-center justify-between py-2 text-[#55615B]">
          <span>GST (5%) + delivery</span>
          <span className="font-mono tabular-nums">₹{preview.taxes + preview.deliveryFee}</span>
        </div>
        <div className="flex items-center justify-between py-2.5 text-sm font-semibold text-[#113C2B]">
          <span>Total payable</span>
          <span className="font-mono tabular-nums">₹{preview.total}</span>
        </div>
      </div>

      <p className="mt-2.5 font-mono text-[11px] text-[#55615B] break-all">
        ID: {preview.confirmationId}
      </p>

      {preview.requiresHighValueApproval && (
        <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl border border-[#C2410C]/30 bg-[#FFF2EB] p-3 text-xs text-[#9A3412]">
          <input
            type="checkbox"
            checked={highValueChecked}
            onChange={(e) => setHighValueChecked(e.target.checked)}
            className="mt-0.5 accent-[#C2410C]"
          />
          <span>
            This order exceeds ₹{preview.highValueThreshold}. I explicitly approve charging ₹
            {preview.total}.
          </span>
        </label>
      )}

      {preview.exceedsUserBudget && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-[#9A3412]">
          <ShieldAlert className="h-3.5 w-3.5" />
          Exceeds your saved budget of ₹{preview.userBudget}
        </div>
      )}

      <motion.button
        type="button"
        whileTap={{ scale: 0.98 }}
        disabled={busy || (preview.requiresHighValueApproval && !highValueChecked)}
        onClick={() => onConfirm(preview.confirmationId, highValueChecked)}
        className="mt-3.5 w-full rounded-full bg-[#113C2B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-45"
      >
        {busy ? 'Placing order...' : `Confirm & place order · ₹${preview.total}`}
      </motion.button>
    </motion.div>
  );
}

export function GenieChatView({
  profile,
  onCartUpdated,
  onOrderPlaced,
  onOpenInvoice,
}: GenieChatViewProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lastPlacedOrder, setLastPlacedOrder] = useState<OrderRecord | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedRetry, setFailedRetry] = useState<{
    text: string;
    opts?: { explicitConfirmationId?: string; highValueApproved?: boolean };
  } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    let active = true;
    apiFetch<{ conversations: ConversationSummary[] }>('/api/agent/conversations')
      .then((res) => {
        if (!active) return;
        setConversations(res.conversations);
        if (res.conversations.length > 0 && !activeConvId) {
          void loadConversation(res.conversations[0].id);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadConversation = async (id: string) => {
    try {
      const res = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/agent/conversations/${id}/messages`,
      );
      setActiveConvId(id);
      setMessages(res.messages);
      setLastPlacedOrder(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation.');
    }
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setLastPlacedOrder(null);
    setError(null);
  };

  const sendMessage = async (
    text: string,
    opts?: { explicitConfirmationId?: string; highValueApproved?: boolean },
  ) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setFailedRetry(null);
    setInput('');

    const optimisticId = `local-${Date.now()}`;
    const optimisticUser: ChatMessage = {
      id: optimisticId,
      role: 'user',
      content: trimmed,
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await apiFetch<{
        conversationId: string;
        message: ChatMessage;
        reply: string;
        toolTrace: ToolTraceEntry[];
        preview: OrderPreview | null;
        placedOrder: OrderRecord | null;
        cart: CartState;
      }>('/api/agent/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConvId ?? undefined,
          message: trimmed,
          explicitConfirmationId: opts?.explicitConfirmationId,
          highValueApproved: opts?.highValueApproved,
        }),
      });

      setActiveConvId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: res.message.id,
          role: 'assistant',
          content: res.reply,
          toolCalls: res.toolTrace,
          preview: res.preview,
        },
      ]);
      onCartUpdated(res.cart);
      if (res.placedOrder) {
        setLastPlacedOrder(res.placedOrder);
        onOrderPlaced(res.placedOrder);
      }
      const convRes = await apiFetch<{ conversations: ConversationSummary[] }>(
        '/api/agent/conversations',
      );
      setConversations(convRes.conversations);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      if (!opts?.explicitConfirmationId) {
        setInput(trimmed);
      }
      setFailedRetry({ text: trimmed, opts });
      setError(err instanceof Error ? err.message : 'Genie could not process that request.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-6 py-6 lg:grid-cols-12">
      {/* Left sidebar: New chat, guardrails, history */}
      <aside className="hidden lg:col-span-3 lg:flex lg:flex-col lg:gap-5">
        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#113C2B] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1B543D]"
        >
          <Plus className="h-4 w-4 text-[#84CC16]" />
          New order chat
        </motion.button>

        <div className="border-t border-[#E2DFD3] pt-4">
          <p className="text-xs font-medium text-[#55615B]">Active safety profile</p>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-[#55615B]">City</dt>
              <dd className="font-medium text-[#18201C]">{profile.city}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#55615B]">Diet</dt>
              <dd className="font-medium capitalize text-[#113C2B]">{profile.diet}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#55615B]">Allergens</dt>
              <dd className="text-right font-medium text-[#C2410C]">
                {profile.allergens.length > 0
                  ? profile.allergens.map((a) => a.replace('_', ' ')).join(', ')
                  : 'None'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#55615B]">Budget</dt>
              <dd className="font-mono font-medium tabular-nums text-[#18201C]">
                {profile.defaultBudget ? `₹${profile.defaultBudget}` : 'Flexible'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="border-t border-[#E2DFD3] pt-4">
          <p className="text-xs font-medium text-[#55615B]">Recent chats</p>
          {conversations.length === 0 ? (
            <p className="py-3 text-xs text-[#55615B]">No saved conversations yet.</p>
          ) : (
            <div className="mt-2 space-y-1">
              {conversations.slice(0, 8).map((c) => {
                const isActive = activeConvId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void loadConversation(c.id)}
                    className={`w-full truncate rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      isActive
                        ? 'bg-[#EFECE2] font-semibold text-[#113C2B]'
                        : 'text-[#55615B] hover:bg-[#EFECE2]/70 hover:text-[#113C2B]'
                    }`}
                  >
                    {c.title}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main chat pane */}
      <section className="flex h-[calc(100vh-8.5rem)] min-h-[540px] flex-col overflow-hidden rounded-3xl border border-[#E2DFD3] bg-white shadow-[0_18px_40px_-28px_rgba(17,60,43,0.22)] lg:col-span-9">
        <div className="flex items-center justify-between border-b border-[#E2DFD3] bg-[#F6F4ED]/60 px-6 py-4">
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-[#113C2B]">
              Genie Assistant
            </h1>
            <p className="text-xs text-[#55615B]">
              Executes through MCP tools · Auto-generates PDF invoice after confirmation
            </p>
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            className="rounded-full border border-[#E2DFD3] bg-white px-3.5 py-1.5 text-xs font-medium text-[#113C2B] hover:bg-[#EFECE2] lg:hidden"
          >
            New chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {messages.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EASE_SETTLE }}
              className="mx-auto flex h-full max-w-2xl flex-col justify-center"
            >
              <p className="text-xs font-medium text-[#113C2B]">Ready in {profile.city}</p>
              <h2 className="font-display text-balance mt-2 text-3xl font-semibold tracking-tight text-[#18201C]">
                What are you hungry for today?
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#55615B]">
                I check open kitchens against your{' '}
                <strong className="font-semibold text-[#113C2B]">{profile.diet}</strong> diet
                {profile.allergens.length > 0
                  ? ` and ${profile.allergens.map((a) => a.replace('_', ' ')).join(', ')} allergen rules`
                  : ''}
                , build a full price preview with GST and savings, and issue a downloadable PDF
                invoice once you confirm.
              </p>

              <div className="mt-7 grid gap-2.5 sm:grid-cols-2">
                {SUGGESTED_PROMPTS.map((prompt, idx) => (
                  <motion.button
                    key={prompt}
                    type="button"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: 0.05 * idx, ease: EASE_SETTLE }}
                    whileHover={{ x: 3 }}
                    whileTap={{ scale: 0.99 }}
                    onClick={() => void sendMessage(prompt)}
                    className="group flex items-center justify-between gap-3 rounded-2xl border border-[#E2DFD3] bg-[#F6F4ED] px-4 py-3 text-left text-xs font-medium text-[#18201C] transition-colors hover:border-[#113C2B]/40 hover:bg-white"
                  >
                    <span>{prompt}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#55615B] transition-colors group-hover:text-[#113C2B]" />
                  </motion.button>
                ))}
              </div>
            </motion.div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: EASE_SETTLE }}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#113C2B] text-white'
                        : 'border border-[#E2DFD3] bg-[#F6F4ED] text-[#18201C]'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">
                      {msg.role === 'assistant'
                        ? renderSimpleBoldText(msg.content)
                        : msg.content}
                    </div>
                    {msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0 && (
                      <ToolTraceAccordion traces={msg.toolCalls} />
                    )}
                    {msg.role === 'assistant' && msg.preview && (
                      <InlinePreviewCard
                        preview={msg.preview}
                        busy={sending}
                        onConfirm={(confId, approved) =>
                          void sendMessage(
                            approved
                              ? 'Confirm and place this high-value order.'
                              : 'Confirm and place this order.',
                            { explicitConfirmationId: confId, highValueApproved: approved },
                          )
                        }
                      />
                    )}
                  </div>
                </motion.div>
              ))}

              {lastPlacedOrder && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mx-auto flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#113C2B]/20 bg-[#113C2B] px-5 py-4 text-white"
                >
                  <div>
                    <p className="text-xs font-medium text-[#84CC16]">Invoice generated</p>
                    <p className="font-mono mt-0.5 text-sm font-semibold tabular-nums">
                      {lastPlacedOrder.invoiceNumber ?? lastPlacedOrder.id} · ₹
                      {lastPlacedOrder.total.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(lastPlacedOrder.id)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#84CC16] px-4 py-2 text-xs font-semibold text-[#0B2A1E] transition-colors hover:bg-[#9BE22B]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    View &amp; Download PDF
                  </button>
                </motion.div>
              )}

              {sending && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-start"
                >
                  <div className="inline-flex items-center gap-3 rounded-2xl border border-[#E2DFD3] bg-[#F6F4ED] px-4 py-3 text-sm text-[#55615B]">
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      {[0, 1, 2].map((dot) => (
                        <motion.span
                          key={dot}
                          animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                          transition={{
                            duration: 0.9,
                            repeat: Infinity,
                            delay: dot * 0.16,
                            ease: 'easeInOut',
                          }}
                          className="h-1.5 w-1.5 rounded-full bg-[#113C2B]"
                        />
                      ))}
                    </span>
                    <span>Checking open kitchens, menus, and guardrails...</span>
                  </div>
                </motion.div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="mx-6 mb-2 flex items-center justify-between gap-3 rounded-xl border border-[#C2410C]/25 bg-[#FFF2EB] px-3.5 py-2 text-xs text-[#9A3412]"
            >
              <span>{error}</span>
              {failedRetry && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void sendMessage(failedRetry.text, failedRetry.opts)}
                  className="shrink-0 rounded-full border border-[#C2410C]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#9A3412] transition-colors hover:bg-[#FEE8DC] disabled:opacity-50"
                >
                  Retry
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleSubmit} className="border-t border-[#E2DFD3] bg-white px-5 py-4">
          <div className="mx-auto flex max-w-3xl items-center gap-2 rounded-full border border-[#E2DFD3] bg-[#F6F4ED] py-1.5 pr-1.5 pl-4 transition-colors focus-within:border-[#113C2B] focus-within:bg-white">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Genie to find dishes, compare menus, or place an order..."
              className="flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-[#55615B]"
            />
            <motion.button
              type="submit"
              whileTap={{ scale: 0.92 }}
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#113C2B] text-[#84CC16] transition-colors hover:bg-[#1B543D] disabled:bg-[#113C2B]/20 disabled:text-white"
            >
              <Send className="h-4 w-4" />
            </motion.button>
          </div>
        </form>
      </section>
    </div>
  );
}
