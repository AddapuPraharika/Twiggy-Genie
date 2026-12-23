import { motion } from 'framer-motion';
import { X, Download, Printer, CheckCircle2, RotateCcw } from 'lucide-react';
import { downloadInvoicePdf } from '../lib/invoicePdf.ts';
import { TwiggyGenieLogo } from './TwiggyGenieLogo.tsx';
import { EASE_SETTLE } from '../lib/motion.ts';
import type { InvoiceRecord } from '../types.ts';

interface InvoiceModalProps {
  invoice: InvoiceRecord;
  onClose: () => void;
  onDownloaded?: (invoiceNumber: string) => void;
}

export function InvoiceModal({ invoice, onClose, onDownloaded }: InvoiceModalProps) {
  const handleDownload = () => {
    downloadInvoicePdf(invoice);
    onDownloaded?.(invoice.invoiceNumber);
  };

  const handlePrint = () => {
    window.print();
  };

  const issuedFormatted = new Date(invoice.issuedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0B2A1E]/55 px-4 py-8 backdrop-blur-[3px]"
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.97 }}
        transition={{ duration: 0.25, ease: EASE_SETTLE }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl"
      >
        {/* Top action toolbar (hidden when printing) */}
        <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-[#0B2A1E]/90 px-4 py-2.5 text-white backdrop-blur-md">
          <span className="font-mono text-xs text-[#84CC16]">{invoice.invoiceNumber}</span>
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/10"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Bill
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#84CC16] px-4 py-1.5 text-xs font-semibold text-[#0B2A1E] transition-colors hover:bg-[#9BE22B]"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </motion.button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Document */}
        <div
          id="printable-invoice"
          className="overflow-hidden rounded-3xl border border-[#E2DFD3] bg-white shadow-2xl"
        >
          {/* Forest-green masthead */}
          <div className="bg-[#113C2B] px-7 py-7 text-[#F6F4ED]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <TwiggyGenieLogo variant="compact" size="md" theme="dark" showTagline={true} />
                <p className="mt-1.5 text-xs text-[#C7DDD2]">
                  Official Tax Invoice · Computer-Generated Receipt
                </p>
              </div>
              <div className="text-left sm:text-right">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#84CC16]">
                  {invoice.paymentStatus === 'REFUNDED' ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5 text-[#FDBA74]" />
                      <span className="text-[#FDBA74]">Refunded</span>
                    </>
                  ) : invoice.paymentStatus === 'COD_PENDING' ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#FDE68A]" />
                      <span className="text-[#FDE68A]">COD Pending</span>
                    </>
                  ) : invoice.paymentStatus === 'FAILED' ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5 text-[#FDBA74]" />
                      <span className="text-[#FDBA74]">Failed</span>
                    </>
                  ) : invoice.paymentStatus === 'PENDING' ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#FDE68A]" />
                      <span className="text-[#FDE68A]">Pending</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Paid</span>
                    </>
                  )}
                </div>
                <p className="mt-1 font-mono text-sm font-semibold text-white">
                  {invoice.invoiceNumber}
                </p>
                <p className="mt-0.5 text-[11px] text-[#C7DDD2]">{issuedFormatted}</p>
              </div>
            </div>
          </div>

          <div className="p-7">
            {/* Billed To / Fulfilled By */}
            <div className="grid gap-6 rounded-2xl border border-[#E2DFD3] bg-[#F6F4ED] p-5 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-[#113C2B] uppercase">
                  Billed to
                </p>
                <p className="font-display mt-1.5 text-base font-semibold text-[#18201C]">
                  {invoice.customerName}
                </p>
                {invoice.customerEmail && (
                  <p className="mt-0.5 text-xs text-[#55615B]">{invoice.customerEmail}</p>
                )}
                <p className="mt-1 text-xs leading-relaxed text-[#55615B]">
                  {invoice.deliveryAddress}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-[#113C2B] uppercase">
                  Fulfilled by
                </p>
                <p className="font-display mt-1.5 text-base font-semibold text-[#18201C]">
                  {invoice.restaurantName}
                </p>
                <p className="mt-0.5 font-mono text-xs text-[#55615B]">
                  {invoice.restaurantId} · {invoice.restaurantCity}
                </p>
                <p className="mt-1 font-mono text-xs text-[#55615B] tabular-nums">
                  Order {invoice.orderId} · {invoice.distanceKm} km
                </p>
              </div>
            </div>

            {/* Itemized Table */}
            <div className="mt-6 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-[#113C2B] text-xs font-semibold text-[#113C2B]">
                    <th className="py-2.5 pr-3 w-10">#</th>
                    <th className="py-2.5 pr-3">Dish Description</th>
                    <th className="py-2.5 px-3 text-center w-16">Qty</th>
                    <th className="py-2.5 px-3 text-right w-28">Unit Price</th>
                    <th className="py-2.5 pl-3 text-right w-28">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DFD3]">
                  {invoice.items.map((item, idx) => (
                    <tr key={`${item.dishId}-${idx}`}>
                      <td className="py-3 pr-3 font-mono text-xs text-[#55615B] tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 pr-3">
                        <span className="font-medium text-[#18201C]">{item.name}</span>
                        {item.jainFriendly && (
                          <span className="ml-2 text-xs text-[#113C2B]">· Jain</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-xs text-[#18201C] tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-[#55615B] tabular-nums">
                        ₹{item.unitPrice.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono text-sm font-semibold text-[#18201C] tabular-nums">
                        ₹{item.lineTotal.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals breakdown */}
            <div className="mt-6 grid gap-6 border-t border-[#E2DFD3] pt-6 sm:grid-cols-12">
              <div className="text-xs leading-relaxed text-[#55615B] sm:col-span-6">
                <p className="font-semibold text-[#18201C]">Payment &amp; safety summary</p>
                <p className="mt-1.5">
                  Method: <span className="text-[#18201C]">{invoice.paymentMethod}</span>
                </p>
                {invoice.paymentRef && (
                  <p className="mt-1 font-mono text-[11px] text-[#55615B]">
                    Ref: <span className="text-[#18201C]">{invoice.paymentRef}</span>
                  </p>
                )}
                <p className="mt-1">
                  {invoice.paymentStatus === 'REFUNDED'
                    ? 'Order cancelled — invoice is marked refunded with no balance due.'
                    : invoice.paymentStatus === 'COD_PENDING'
                      ? 'Pay upon delivery. Status automatically switches to Paid once delivered.'
                      : 'Every line item passed server-side dietary, allergen, and confirmation verification prior to billing.'}
                </p>
              </div>

              <div className="space-y-2 text-sm sm:col-span-6">
                <div className="flex justify-between text-[#55615B]">
                  <span>Item Subtotal</span>
                  <span className="font-mono tabular-nums text-[#18201C]">
                    ₹{invoice.subtotal.toLocaleString('en-IN')}
                  </span>
                </div>

                {invoice.discountAmount > 0 && (
                  <div className="flex justify-between font-medium text-[#113C2B]">
                    <span>
                      Discount{invoice.discountLabel ? ` (${invoice.discountLabel})` : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      − ₹{invoice.discountAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}

                {(invoice.rewardDiscount ?? 0) > 0 && (
                  <div className="flex justify-between font-medium text-[#113C2B]">
                    <span>
                      Genie Reward{invoice.rewardCode ? ` (${invoice.rewardCode})` : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      − ₹{(invoice.rewardDiscount ?? 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                )}

                {(invoice.coinsDiscount ?? 0) > 0 && (
                  <div className="flex justify-between font-medium text-[#113C2B]">
                    <span>Genie Coins ({invoice.coinsRedeemed ?? 0} coins)</span>
                    <span className="font-mono tabular-nums">
                      − ₹{(invoice.coinsDiscount ?? 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                )}

                {(invoice.discountAmount > 0 ||
                  (invoice.rewardDiscount ?? 0) > 0 ||
                  (invoice.coinsDiscount ?? 0) > 0) && (
                  <div className="flex justify-between text-xs text-[#55615B]">
                    <span>Taxable Amount</span>
                    <span className="font-mono tabular-nums text-[#18201C]">
                      ₹{invoice.taxableAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-[#55615B]">
                  <span>CGST (2.5%)</span>
                  <span className="font-mono tabular-nums text-[#18201C]">
                    ₹{invoice.cgst.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-[#55615B]">
                  <span>SGST (2.5%)</span>
                  <span className="font-mono tabular-nums text-[#18201C]">
                    ₹{invoice.sgst.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-[#55615B]">
                  <span>Delivery Charges ({invoice.distanceKm} km)</span>
                  <span className="font-mono tabular-nums text-[#18201C]">
                    ₹{invoice.deliveryFee.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between rounded-xl bg-[#113C2B] px-4 py-3 text-white">
                  <span className="font-semibold">Final Payable</span>
                  <span className="font-mono text-lg font-bold tabular-nums text-[#84CC16]">
                    ₹{invoice.finalTotal.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            <p className="mt-7 border-t border-[#E2DFD3] pt-4 text-center text-[11px] text-[#55615B]">
              This is an automatically generated tax invoice from Twiggy Genie and requires no physical signature.
            </p>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
