import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { X, ArrowRight } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import { apiFetch, setSessionToken } from '../lib/api.ts';
import { EASE_SETTLE, SPRING_SNAPPY } from '../lib/motion.ts';
import { ALLERGEN_OPTIONS, CITIES, type DietType } from '../types.ts';
import { TwiggyGenieLogo } from './TwiggyGenieLogo.tsx';

interface AuthModalProps {
  initialMode?: 'login' | 'register' | 'eval';
  onClose: () => void;
  onAuthenticated: () => Promise<void>;
}

export function AuthModal({ initialMode = 'login', onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'eval'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState('400');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      setSessionToken(null);
      await signInWithGoogle();
      await onAuthenticated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string }>(
          '/api/auth/login',
          { method: 'POST', body: JSON.stringify({ email, password }) },
          false,
        );
        setSessionToken(res.token);
      } else if (mode === 'register') {
        const res = await apiFetch<{ token: string }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({
              name,
              email,
              password,
              city,
              diet,
              allergens,
              defaultBudget: budget ? Number(budget) : null,
            }),
          },
          false,
        );
        setSessionToken(res.token);
      } else {
        const res = await apiFetch<{ token: string }>(
          '/api/eval/token',
          {
            method: 'POST',
            body: JSON.stringify({
              diet,
              allergens,
              city,
              budget: budget ? Number(budget) : undefined,
            }),
          },
          false,
        );
        setSessionToken(res.token);
      }
      await onAuthenticated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2A1E]/55 px-4 backdrop-blur-[3px]"
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.96 }}
        transition={{ duration: 0.24, ease: EASE_SETTLE }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-[#E2DFD3] bg-[#F6F4ED] p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <TwiggyGenieLogo variant="compact" size="md" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded-full p-2 text-[#55615B] transition-colors hover:bg-[#EFECE2] hover:text-[#113C2B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#113C2B]">
              {mode === 'login'
                ? 'Welcome back'
                : mode === 'register'
                  ? 'Create your account'
                  : 'Evaluation profile'}
            </h2>
            <p className="mt-1 text-sm text-[#55615B]">
              {mode === 'eval'
                ? 'Launch an isolated session with custom diet and allergen rules.'
                : 'Your dietary preferences and allergens apply to every order.'}
            </p>
          </div>
        </div>

        {/* Animated segmented mode switch */}
        <div className="isolate relative mt-5 grid grid-cols-3 rounded-xl bg-[#EFECE2] p-1 text-xs font-medium">
          {(
            [
              ['login', 'Sign in'],
              ['register', 'Register'],
              ['eval', 'Eval profile'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                setError(null);
              }}
              className={`relative rounded-lg py-2 transition-colors ${
                mode === id ? 'text-[#113C2B]' : 'text-[#55615B] hover:text-[#113C2B]'
              }`}
            >
              {mode === id && (
                <motion.span
                  layoutId="auth-mode-tab"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 z-0 rounded-lg bg-white shadow-xs"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 rounded-xl border border-[#C2410C]/25 bg-[#FFF2EB] px-3.5 py-2.5 text-sm text-[#9A3412]"
          >
            {error}
          </motion.div>
        )}

        {mode !== 'eval' && (
          <div className="mt-4">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#E2DFD3] bg-white px-4 py-2.5 text-sm font-medium text-[#18201C] transition-colors hover:bg-[#EFECE2] disabled:opacity-50"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Continue with Google
            </button>
            <div className="my-4 flex items-center gap-3 text-xs text-[#55615B]">
              <span className="h-px flex-1 bg-[#E2DFD3]" />
              <span>or use email</span>
              <span className="h-px flex-1 bg-[#E2DFD3]" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#55615B]">Full name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ananya Rao"
                className="w-full rounded-xl border border-[#E2DFD3] bg-white px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-[#113C2B]"
              />
            </div>
          )}

          {mode !== 'eval' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#55615B]">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#E2DFD3] bg-white px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-[#113C2B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#55615B]">Password</label>
                <input
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Your password'}
                  className="w-full rounded-xl border border-[#E2DFD3] bg-white px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-[#113C2B]"
                />
              </div>
            </>
          )}

          {(mode === 'register' || mode === 'eval') && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#55615B]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DFD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#113C2B]"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#55615B]">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full rounded-xl border border-[#E2DFD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#113C2B]"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Vegetarian</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#55615B]">
                  Default budget (₹, optional)
                </label>
                <input
                  type="number"
                  min={100}
                  step={50}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="400"
                  className="w-full rounded-xl border border-[#E2DFD3] bg-white px-3.5 py-2 text-sm tabular-nums outline-none focus:border-[#113C2B]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#55615B]">
                  Allergens to strictly block
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGEN_OPTIONS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#C2410C] bg-[#FFF2EB] text-[#9A3412]'
                            : 'border-[#E2DFD3] bg-white text-[#55615B] hover:border-[#113C2B]/30'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <motion.button
            type="submit"
            disabled={loading}
            whileTap={{ scale: 0.98 }}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#113C2B] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-50"
          >
            <span>
              {loading
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Sign in'
                  : mode === 'register'
                    ? 'Create account'
                    : 'Launch isolated session'}
            </span>
            <ArrowRight className="h-4 w-4 text-[#84CC16]" />
          </motion.button>
        </form>
      </motion.div>
    </motion.div>
  );
}
