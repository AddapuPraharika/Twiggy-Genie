import { useEffect, useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Save, Plus, Trash2, FileText, Download, MapPin } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { downloadInvoicePdf } from '../lib/invoicePdf.ts';
import {
  ALLERGEN_OPTIONS,
  CITIES,
  type AddressItem,
  type DietType,
  type InvoiceRecord,
  type UserAccount,
  type UserProfile,
} from '../types.ts';

interface ProfileViewProps {
  user: UserAccount;
  profile: UserProfile;
  addresses: AddressItem[];
  onUpdated: () => Promise<void>;
  onOpenInvoice: (orderId: string) => void;
  onOpenLocationPicker: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

export function ProfileView({
  user,
  profile,
  addresses,
  onUpdated,
  onOpenInvoice,
  onOpenLocationPicker,
  onNotify,
}: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(profile.city);
  const [diet, setDiet] = useState<DietType>(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [budget, setBudget] = useState(profile.defaultBudget ? String(profile.defaultBudget) : '');
  const [addressText, setAddressText] = useState(profile.defaultAddressText);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCity(profile.city);
    setAddressText(profile.defaultAddressText);
  }, [profile.city, profile.defaultAddressText]);

  const [newLabel, setNewLabel] = useState('');
  const [newLine, setNewLine] = useState('');
  const [newCity, setNewCity] = useState(profile.city);

  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);

  useEffect(() => {
    let active = true;
    apiFetch<{ invoices: InvoiceRecord[] }>('/api/invoices')
      .then((res) => {
        if (active) setInvoices(res.invoices);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          city,
          diet,
          allergens,
          defaultBudget: budget.trim() ? Number(budget) : null,
          defaultAddressText: addressText,
        }),
      });
      await onUpdated();
      onNotify('Profile and safety guardrails saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: newLabel,
          addressLine: newLine,
          city: newCity,
          isDefault: true,
        }),
      });
      setNewLabel('');
      setNewLine('');
      await onUpdated();
      onNotify('Delivery address saved and set as default.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add address.', 'error');
    }
  };

  const handleDeleteAddress = async (id: number) => {
    try {
      await apiFetch(`/api/addresses/${id}`, { method: 'DELETE' });
      await onUpdated();
      onNotify('Address removed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete address.', 'error');
    }
  };

  const handleSetDefaultAddress = async (id: number) => {
    try {
      await apiFetch(`/api/addresses/${id}/default`, { method: 'PATCH' });
      await onUpdated();
      onNotify('Default delivery address updated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to switch default address.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="font-display text-3xl font-semibold tracking-tight text-[#113C2B]">
        Profile &amp; billing history
      </h1>
      <p className="mt-1 text-sm text-[#55615B]">
        Dietary rules apply across the web app, Genie Assistant, and external MCP clients.
      </p>

      <form
        onSubmit={handleSaveProfile}
        className="mt-8 space-y-6 rounded-3xl border border-[#E2DFD3] bg-white p-7"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#55615B]">Full name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-[#113C2B] focus:bg-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#55615B]">Email</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full rounded-xl border border-[#E2DFD3] bg-[#EFECE2] px-3.5 py-2.5 text-sm text-[#55615B]"
            />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#55615B]">City</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-2.5 text-sm outline-none focus:border-[#113C2B]"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#55615B]">Dietary rule</label>
            <select
              value={diet}
              onChange={(e) => setDiet(e.target.value as DietType)}
              className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-2.5 text-sm outline-none focus:border-[#113C2B]"
            >
              <option value="veg">Vegetarian</option>
              <option value="jain">Jain (strict)</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">Non-Vegetarian</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#55615B]">
              Default budget (₹)
            </label>
            <input
              type="number"
              min={100}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="No limit"
              className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-[#113C2B]"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-[#55615B]">Active delivery address</label>
            <button
              type="button"
              onClick={onOpenLocationPicker}
              className="inline-flex items-center gap-1 rounded-full bg-[#E7F0EA] px-3 py-1 text-xs font-semibold text-[#113C2B] transition-colors hover:bg-[#D5E6DB]"
            >
              <MapPin className="h-3.5 w-3.5" />
              Pick on map / GPS
            </button>
          </div>
          <input
            type="text"
            value={addressText}
            onChange={(e) => setAddressText(e.target.value)}
            className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-[#113C2B] focus:bg-white"
          />
          <p className="mt-1 font-mono text-[11px] text-[#55615B] tabular-nums">
            Pin: {profile.defaultLat.toFixed(5)}, {profile.defaultLng.toFixed(5)} · Source:{' '}
            {profile.locationSource ?? 'manual'}
          </p>
        </div>

        <div>
          <label className="mb-2 block text-xs font-medium text-[#55615B]">
            Allergens strictly blocked by backend guardrails
          </label>
          <div className="flex flex-wrap gap-2">
            {ALLERGEN_OPTIONS.map((a) => {
              const active = allergens.includes(a);
              return (
                <motion.button
                  key={a}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => toggleAllergen(a)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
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
        </div>

        <motion.button
          type="submit"
          whileTap={{ scale: 0.98 }}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-full bg-[#113C2B] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-50"
        >
          <Save className="h-4 w-4 text-[#84CC16]" />
          {saving ? 'Saving...' : 'Save preferences'}
        </motion.button>
      </form>

      {/* Billing & Invoices Vault */}
      <div className="mt-8 rounded-3xl border border-[#E2DFD3] bg-white p-7">
        <h2 className="font-display text-xl font-semibold text-[#113C2B]">
          Billing &amp; tax invoices
        </h2>
        <p className="mt-1 text-xs text-[#55615B]">
          Every confirmed order produces a permanent GST invoice ready to view, print, or save as
          PDF.
        </p>

        {invoices.length === 0 ? (
          <p className="mt-5 text-xs text-[#55615B]">No invoices issued yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-[#E2DFD3]">
            {invoices.map((inv) => (
              <div
                key={inv.invoiceNumber}
                className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-sm"
              >
                <div>
                  <p className="font-mono text-xs font-semibold text-[#113C2B]">
                    {inv.invoiceNumber}
                  </p>
                  <p className="mt-0.5 text-xs text-[#55615B]">
                    {inv.restaurantName} ·{' '}
                    {new Date(inv.issuedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })} ·{' '}
                    <span
                      className={
                        inv.paymentStatus === 'REFUNDED' || inv.paymentStatus === 'FAILED'
                          ? 'text-[#C2410C]'
                          : inv.paymentStatus === 'COD_PENDING' || inv.paymentStatus === 'PENDING'
                            ? 'text-[#9A3412]'
                            : 'text-[#113C2B]'
                      }
                    >
                      {inv.paymentStatus === 'REFUNDED'
                        ? 'Refunded'
                        : inv.paymentStatus === 'COD_PENDING'
                          ? 'COD Pending'
                          : inv.paymentStatus === 'PENDING'
                            ? 'Pending'
                            : inv.paymentStatus === 'FAILED'
                              ? 'Failed'
                              : 'Paid'}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-sm font-semibold tabular-nums text-[#18201C]">
                    ₹{inv.finalTotal.toLocaleString('en-IN')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(inv.orderId)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#113C2B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B543D]"
                  >
                    <FileText className="h-3 w-3 text-[#84CC16]" />
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadInvoicePdf(inv);
                      onNotify(`Downloaded ${inv.invoiceNumber}.pdf`);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E2DFD3] px-3 py-1.5 text-xs font-medium text-[#113C2B] hover:bg-[#EFECE2]"
                  >
                    <Download className="h-3 w-3" />
                    PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Saved Addresses */}
      <div className="mt-8 rounded-3xl border border-[#E2DFD3] bg-white p-7">
        <h2 className="font-display text-xl font-semibold text-[#113C2B]">Saved addresses</h2>
        <div className="mt-4 divide-y divide-[#E2DFD3]">
          <AnimatePresence initial={false}>
            {addresses.map((addr) => (
              <motion.div
                key={addr.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center justify-between py-3.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-[#18201C]">
                    {addr.label}{' '}
                    {addr.isDefault && (
                      <span className="text-xs font-normal text-[#113C2B]">· Default</span>
                    )}
                  </p>
                  <p className="text-xs text-[#55615B]">
                    {addr.addressLine}, {addr.city}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!addr.isDefault && (
                    <button
                      type="button"
                      onClick={() => void handleSetDefaultAddress(addr.id)}
                      className="rounded-full border border-[#E2DFD3] px-3 py-1 text-xs font-medium text-[#113C2B] transition-colors hover:bg-[#EFECE2]"
                    >
                      Set default
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteAddress(addr.id)}
                    aria-label={`Delete ${addr.label}`}
                    className="rounded-full p-2 text-[#55615B] transition-colors hover:bg-[#FFF2EB] hover:text-[#C2410C]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <form onSubmit={handleAddAddress} className="mt-5 grid gap-3 sm:grid-cols-12">
          <input
            type="text"
            required
            placeholder="Label (Work)"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            className="rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none focus:border-[#113C2B] sm:col-span-3"
          />
          <input
            type="text"
            required
            placeholder="Street address"
            value={newLine}
            onChange={(e) => setNewLine(e.target.value)}
            className="rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none focus:border-[#113C2B] sm:col-span-5"
          />
          <select
            value={newCity}
            onChange={(e) => setNewCity(e.target.value)}
            className="rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-2.5 text-sm outline-none focus:border-[#113C2B] sm:col-span-2"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            className="inline-flex items-center justify-center gap-1 rounded-full bg-[#113C2B] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D] sm:col-span-2"
          >
            <Plus className="h-3.5 w-3.5 text-[#84CC16]" />
            Add
          </motion.button>
        </form>
      </div>
    </div>
  );
}
