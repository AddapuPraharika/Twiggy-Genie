import { useState } from 'react';
import { motion } from 'framer-motion';
import { Copy, Check, KeyRound } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { EASE_SETTLE } from '../lib/motion.ts';
import { ALLERGEN_OPTIONS, CITIES, type DietType } from '../types.ts';

const MCP_TOOLS = [
  {
    name: 'search_restaurants',
    desc: 'Filter kitchens by city, cuisine, ETA, rating, open status, and find safe dishes under a total budget.',
  },
  {
    name: 'get_menu',
    desc: 'Fetch a restaurant menu evaluated against the authenticated user diet and allergens.',
  },
  {
    name: 'add_to_cart',
    desc: 'Add a dish to the cart; server blocks closed kitchens, diet violations, and allergen conflicts.',
  },
  {
    name: 'view_cart',
    desc: 'Inspect itemized cart, 5% feast discount, CGST/SGST, distance-based delivery fee, total, ETA, and budget warnings.',
  },
  {
    name: 'preview_order',
    desc: 'Lock an order preview and issue an expiring, single-use confirmation_id bound to the cart.',
  },
  {
    name: 'place_order',
    desc: 'Place the order using confirmation_id and automatically generate a GST tax invoice; orders above ₹2,000 require high_value_approved=true.',
  },
  {
    name: 'track_order',
    desc: 'Inspect live lifecycle status, invoice reference, and event history for an order owned by the user.',
  },
  {
    name: 'cancel_order',
    desc: 'Cancel an eligible order (PLACED or ACCEPTED) owned by the authenticated user and mark its invoice refunded.',
  },
];

export function McpGuideView({
  onNotify,
}: {
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [evalDiet, setEvalDiet] = useState<DietType>('veg');
  const [evalCity, setEvalCity] = useState('Bengaluru');
  const [evalAllergens, setEvalAllergens] = useState<string[]>(['peanut']);
  const [evalBudget, setEvalBudget] = useState('350');
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const mcpUrl = `${origin}/mcp`;

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${generatedToken ?? '<USER_BEARER_TOKEN>'}`,
          },
        },
      },
    },
    null,
    2,
  );

  const curlExample = `curl -X POST ${origin}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify({ diet: evalDiet, allergens: evalAllergens, city: evalCity, budget: Number(evalBudget) || 350 })}'`;

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      onNotify('Copied to clipboard.');
      setTimeout(() => setCopiedKey(null), 1800);
    });
  };

  const handleGenerateToken = async () => {
    setGenerating(true);
    try {
      const res = await apiFetch<{ token: string }>(
        '/api/eval/token',
        {
          method: 'POST',
          body: JSON.stringify({
            diet: evalDiet,
            allergens: evalAllergens,
            city: evalCity,
            budget: evalBudget ? Number(evalBudget) : undefined,
          }),
        },
        false,
      );
      setGeneratedToken(res.token);
      onNotify('Fresh isolated MCP Bearer token generated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to generate token.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <h1 className="font-display text-3xl font-semibold tracking-tight text-[#113C2B]">
        Connect external AI assistants
      </h1>
      <p className="mt-1.5 text-sm text-[#55615B]">
        Remote Streamable HTTP MCP endpoint at{' '}
        <code className="rounded bg-[#EFECE2] px-2 py-0.5 font-mono text-xs text-[#113C2B]">
          POST {mcpUrl}
        </code>{' '}
        with Bearer token authentication.
      </p>

      {/* Evaluation token generator */}
      <div className="mt-8 rounded-3xl border border-[#E2DFD3] bg-white p-7">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#113C2B]" />
          <h2 className="font-display text-xl font-semibold text-[#113C2B]">
            Generate isolated evaluation token
          </h2>
        </div>
        <p className="mt-1 text-xs text-[#55615B]">
          Calls <span className="font-mono text-[#113C2B]">POST /api/eval/token</span> to create a
          fresh user with saved dietary preferences and return a valid MCP Bearer token.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <select
            value={evalCity}
            onChange={(e) => setEvalCity(e.target.value)}
            className="rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none focus:border-[#113C2B]"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={evalDiet}
            onChange={(e) => setEvalDiet(e.target.value as DietType)}
            className="rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none focus:border-[#113C2B]"
          >
            <option value="veg">veg</option>
            <option value="jain">jain</option>
            <option value="eggetarian">eggetarian</option>
            <option value="nonveg">nonveg</option>
          </select>
          <input
            type="number"
            min={100}
            value={evalBudget}
            onChange={(e) => setEvalBudget(e.target.value)}
            placeholder="Budget (INR)"
            className="rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-[#113C2B]"
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {ALLERGEN_OPTIONS.map((a) => {
            const active = evalAllergens.includes(a);
            return (
              <motion.button
                key={a}
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() =>
                  setEvalAllergens((prev) =>
                    prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a],
                  )
                }
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#C2410C] bg-[#FFF2EB] text-[#9A3412]'
                    : 'border-[#E2DFD3] bg-white text-[#55615B] hover:border-[#113C2B]/35'
                }`}
              >
                {a.replace('_', ' ')}
              </motion.button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={generating}
            onClick={() => void handleGenerateToken()}
            className="rounded-full bg-[#113C2B] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-50"
          >
            {generating ? 'Creating user & token...' : 'Create fresh Bearer token'}
          </motion.button>
          {generatedToken && (
            <button
              type="button"
              onClick={() => copyText('token', generatedToken)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD3] px-4 py-2 text-xs font-medium text-[#113C2B] transition-colors hover:bg-[#EFECE2]"
            >
              {copiedKey === 'token' ? (
                <Check className="h-3.5 w-3.5 text-[#113C2B]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'token' ? 'Copied' : 'Copy token'}
            </button>
          )}
        </div>
      </div>

      {/* Client config snippets */}
      <div className="mt-7 grid gap-6 md:grid-cols-2">
        <div className="rounded-3xl border border-[#E2DFD3] bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#113C2B]">
              Claude Desktop / MCP Config
            </h3>
            <button
              type="button"
              onClick={() => copyText('claude', claudeConfig)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#113C2B] hover:text-[#1B543D]"
            >
              {copiedKey === 'claude' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'claude' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#0B2A1E] p-4 font-mono text-[11px] leading-relaxed text-[#E7F0EA]">
            {claudeConfig}
          </pre>
        </div>

        <div className="rounded-3xl border border-[#E2DFD3] bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#113C2B]">
              Provision Eval User via cURL
            </h3>
            <button
              type="button"
              onClick={() => copyText('curl', curlExample)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#113C2B] hover:text-[#1B543D]"
            >
              {copiedKey === 'curl' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'curl' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#0B2A1E] p-4 font-mono text-[11px] leading-relaxed text-[#E7F0EA]">
            {curlExample}
          </pre>
        </div>
      </div>

      {/* 8 MCP tools table */}
      <div className="mt-7 rounded-3xl border border-[#E2DFD3] bg-white p-7">
        <h2 className="font-display text-xl font-semibold text-[#113C2B]">
          Exposed MCP tool contracts (8)
        </h2>
        <div className="mt-4 divide-y divide-[#E2DFD3]">
          {MCP_TOOLS.map((tool, idx) => (
            <motion.div
              key={tool.name}
              initial={{ opacity: 0, y: 6 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.25, delay: idx * 0.03, ease: EASE_SETTLE }}
              className="grid gap-2 py-3.5 sm:grid-cols-12"
            >
              <code className="font-mono text-xs font-semibold text-[#113C2B] sm:col-span-4">
                {tool.name}
              </code>
              <p className="text-xs leading-relaxed text-[#55615B] sm:col-span-8">{tool.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
