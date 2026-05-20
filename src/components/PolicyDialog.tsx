import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ShieldAlert, ArrowRight } from 'lucide-react';

interface PolicyDialogProps {
  isOpen: boolean;
  policyKey: string | null;
  onClose: () => void;
}

export default function PolicyDialog({
  isOpen,
  policyKey,
  onClose
}: PolicyDialogProps) {
  
  if (!policyKey) return null;

  const POLICIES: { [key: string]: { title: string; subtitle: string; body: React.ReactNode } } = {
    'shipping': {
      title: 'SHIPPING POLICY',
      subtitle: 'Fast shipping and tracking for all orders.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed font-sans">
          <p className="text-white font-semibold">1. SHIPPING RATES</p>
          <p>
            Standard shipping rates are calculated at checkout. We provide free shipping for all orders exceeding $150.00 CAD.
          </p>
          <p className="text-white font-semibold">2. PROCESSING TIME</p>
          <p>
            Please allow 2 to 4 business days for your order to be processed. Once shipped, we will email you your tracking information.
          </p>
          <p className="text-white font-semibold">3. DESTINATIONS</p>
          <p>
            We ship to Canada, United States, United Kingdom, France, and Germany. Customs fees and import duties are the responsibility of the recipient.
          </p>
        </div>
      )
    },
    'return': {
      title: 'RETURN POLICY',
      subtitle: 'How to return or exchange your items.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed font-sans">
          <p className="text-white font-bold">1. 14-DAY RETURNS</p>
          <p>
            You can return your items within 14 days of delivery. Returns will not be processed or accepted after this 14-day window.
          </p>
          <p className="text-white font-semibold">2. RETURN SHIPPING</p>
          <p>
            Return shipping costs are the responsibility of the customer. We recommend using a trackable shipping service, as we cannot be responsible for lost items.
          </p>
          <p className="text-white font-semibold">3. ITEM CONDITION</p>
          <p>
            Items must be unworn, unwashed, and in their original condition with all tags and original packaging intact.
          </p>
          <p className="text-white font-semibold">4. FINAL SALE</p>
          <p className="text-red-400 font-bold">
            ITEMS BOUGHT DURING SALES, WITH DISCOUNTS, OR SPECIAL CODES AND MARKED AS "FINAL SALE" CANNOT BE RETURNED OR EXCHANGED.
          </p>
          <p className="text-white font-semibold">5. SHIPPING COSTS</p>
          <p>
            Original shipping costs are completely non-refundable.
          </p>
          <p className="text-white font-semibold">6. HOW TO INITIATE A RETURN</p>
          <p>
            Email support@noxafterhours.com before sending your items back to get return approval and instructions. Unapproved returns will not be accepted.
          </p>
        </div>
      )
    },
    'refund': {
      title: 'REFUND POLICY',
      subtitle: 'Processing your refunds.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed font-sans">
          <p className="text-white font-semibold">1. INSPECTION</p>
          <p>
            Once your return is received at our Calgary facility, we will inspect the items within 3 to 5 business days.
          </p>
          <p className="text-white font-semibold">2. REFUND METHOD</p>
          <p>
            Once approved, your refund will be processed back to your original payment method. Refunds usually take up to 10 business days to appear on your bank statement.
          </p>
        </div>
      )
    },
    'privacy': {
      title: 'PRIVACY POLICY',
      subtitle: 'How we handle your personal information.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed font-sans">
          <p className="text-white font-semibold">1. INFORMATION WE COLLECT</p>
          <p>
            We collect standard customer information such as your name, billing address, shipping address, and email to securely process your order via Stripe.
          </p>
          <p className="text-white font-semibold">2. WE DO NOT SELL YOUR DATA</p>
          <p>
            We do not share, sell, or trade your personal information with anyone. All data is processed securely through standard industry-safe systems.
          </p>
        </div>
      )
    },
    'terms': {
      title: 'TERMS OF SERVICE',
      subtitle: 'Terms of using our store.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed font-sans">
          <p className="text-white font-semibold">1. INTELLECTUAL PROPERTY</p>
          <p>
            All graphics, brand marks, designs, text, and imagery on this store are the property of NOX Projects Inc. Calgary, Canada.
          </p>
          <p className="text-white font-semibold">2. ORDER CANCELLATION</p>
          <p>
            We reserve the right to cancel orders, change prices, or limit order quantities at our discretion.
          </p>
        </div>
      )
    },
    'size-guide': {
      title: 'SIZE GUIDE',
      subtitle: 'Sizing specifications and fit chart.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed font-sans">
          <p className="text-white font-semibold">STREETWEAR FIT INSTRUCTIONS</p>
          <p>
            Our pieces feature a relaxed, slightly oversized drop-shoulder fit. We recommend ordering your true size for the intended fit, or sizing down once for a more tailored fit.
          </p>
          <div className="border border-white/10 rounded overflow-hidden mt-3">
            <table className="w-full text-left font-mono text-[9px] border-collapse bg-black/40">
              <thead>
                <tr className="border-b border-white/10 bg-white/5 text-white">
                  <th className="p-2">SIZE</th>
                  <th className="p-2">CHEST (IN)</th>
                  <th className="p-2">LENGTH (IN)</th>
                  <th className="p-2">FIT ESTIMATE</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-white/5">
                  <td className="p-2 font-bold text-white">S</td>
                  <td className="p-2">24.5</td>
                  <td className="p-2">26.0</td>
                  <td className="p-2">150 - 170LBS</td>
                </tr>
                <tr className="border-b border-white/5">
                  <td className="p-2 font-bold text-white">M</td>
                  <td className="p-2">25.5</td>
                  <td className="p-2">27.0</td>
                  <td className="p-2">170 - 190LBS</td>
                </tr>
                <tr className="border-b border-white/5">
                  <td className="p-2 font-bold text-white">L</td>
                  <td className="p-2">26.5</td>
                  <td className="p-2">28.0</td>
                  <td className="p-2">190 - 210LBS</td>
                </tr>
                <tr className="border-b border-white/5">
                  <td className="p-2 font-bold text-white">XL</td>
                  <td className="p-2">27.5</td>
                  <td className="p-2">29.0</td>
                  <td className="p-2">210LBS+</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )
    },
    'faq': {
      title: 'FAQ',
      subtitle: 'Frequently Asked Questions.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed font-sans">
          <p className="text-white font-semibold">Q: ARE PIECES PRODUCED REPETITIVELY?</p>
          <p className="mb-3">
            A: No. All designs are strictly released in finite limited drops. Once collections are depleted, no restock operations are planned.
          </p>
          <p className="text-white font-semibold">Q: WHERE ARE THE APPARELS CONSTRUCTED?</p>
          <p className="mb-3">
            A: Each heavyweight fleece, custom jersey, and technical cargo pants series is knitted, dyed, cut, and assembled directly inside premium Canadian textile facilities.
          </p>
          <p className="text-white font-semibold">Q: IS CHECKOUT SECURE?</p>
          <p>
            A: Yes. All checkout transactions are processed securely through Stripe with industry-standard encryption, keeping your financial details private.
          </p>
        </div>
      )
    }
  };

  const curr = POLICIES[policyKey] || POLICIES['shipping'];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.85 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-neutral-950/95 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            className="w-full max-w-lg bg-[#0c0c0c] border border-white/10 rounded shadow-2xl relative z-10 p-8 text-white max-h-[85vh] overflow-y-auto"
          >
            {/* Close */}
            <button
              onClick={onClose}
              className="absolute top-5 right-5 h-8 w-8 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center cursor-pointer text-white/70"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="space-y-6">
              <div className="border-b border-white/5 pb-4 text-left">
                <span className="text-[9px] font-mono tracking-[0.25em] text-white/30 uppercase block">NOX AFTERHOURS SYSTEM REFERENCE</span>
                <h3 className="font-display font-light text-xl tracking-wide uppercase text-white/95 mt-1">{curr.title}</h3>
                <p className="font-mono text-[9px] text-white/40 tracking-widest uppercase mt-0.5">{curr.subtitle}</p>
              </div>

              <div className="text-left">
                {curr.body}
              </div>

              <div className="pt-4 border-t border-white/5 flex items-center justify-end">
                <button
                  onClick={onClose}
                  className="px-5 py-2.5 bg-white hover:bg-zinc-200 text-black font-mono text-[9.5px] uppercase tracking-[0.2em] rounded flex items-center gap-1.5 cursor-pointer font-bold transition duration-150"
                >
                  Confirm Directives
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
