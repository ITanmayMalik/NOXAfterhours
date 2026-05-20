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
      subtitle: 'Flat rate shipping and tracking for all orders.',
      body: (
        <div className="space-y-4 text-[9.5px] uppercase tracking-wider text-white/50 leading-relaxed font-sans normal-case">
          <p className="text-white font-semibold uppercase">1. Order Processing</p>
          <p>
            All orders are processed within <strong>3 to 5 business days</strong> after payment is received, unless otherwise stated on the product page. Processing times may be longer during high-volume periods, product drops, holidays, promotional events, or unexpected delays. Business days do not include weekends or holidays.
          </p>
          <p className="text-white font-semibold uppercase">2. Shipping Times</p>
          <p>
            After your order has been processed, estimated shipping time is typically <strong>7 to 14 business days</strong> for most common delivery areas. Shipping may take longer for less common, remote, rural, or hard-to-reach areas. Delivery times are estimates only and are not guaranteed.
          </p>
          <p className="text-white font-semibold uppercase">3. Shipping Rates</p>
          <p>
            We charge a flat shipping cost of <strong>$25.00 CAD</strong> for all orders.
          </p>
          <p className="text-white font-semibold uppercase">4. Tracking Information</p>
          <p>
            Once your order has been processed and shipped, you will receive a confirmation email with tracking information, if tracking is available. Please allow time for tracking updates to appear after the carrier receives the package.
          </p>
          <p className="text-white font-semibold uppercase">5. Shipping Delays</p>
          <p>
            NOX. Afterhours is not responsible for delays caused by shipping carriers, customs, weather, incorrect addresses, high shipping volume, remote delivery locations, or other events outside of our control. Once your order has been handed over to the shipping carrier, delivery timing is managed by the carrier.
          </p>
          <p className="text-white font-semibold uppercase">6. Incorrect Shipping Information</p>
          <p>
            Customers are responsible for entering the correct shipping address at checkout. If an order is returned due to an incorrect or incomplete address, the customer will be responsible for any additional shipping costs required to resend the order. NOX. Afterhours is not responsible for lost orders caused by incorrect shipping information provided by the customer.
          </p>
          <p className="text-white font-semibold uppercase">7. Lost, Stolen, or Delayed Packages</p>
          <p>
            Once an order has been handed over to the shipping carrier, NOX. Afterhours is not responsible for lost, stolen, or delayed packages. If your package is marked as delivered but you have not received it, please contact the shipping carrier directly.
          </p>
          <p className="text-white font-semibold uppercase">8. International Shipping</p>
          <p>
            International customers are responsible for any customs fees, import duties, taxes, or additional charges required by their country. NOX. Afterhours is not responsible for delays caused by customs processing.
          </p>
        </div>
      )
    },
    'return': {
      title: 'RETURN POLICY',
      subtitle: 'Guidelines on return eligibility and approvals.',
      body: (
        <div className="space-y-4 text-[9.5px] uppercase tracking-wider text-white/50 leading-relaxed font-sans normal-case">
          <p className="text-white font-semibold uppercase">1. Return Window</p>
          <p>Return requests must be made within <strong>14 days of delivery</strong>. Requests made after 14 days will not be accepted.</p>
          <p className="text-white font-semibold uppercase">2. Return Eligibility</p>
          <p>Returns are only accepted if:</p>
          <ul className="list-disc pl-5 mt-1 space-y-1">
            <li>The item is defective.</li>
            <li>The wrong item was sent.</li>
            <li>The wrong size was sent by NOX. Afterhours.</li>
          </ul>
          <p className="text-red-400 font-bold uppercase mt-3">We do not accept returns for:</p>
          <ul className="list-disc pl-5 space-y-1 text-red-400/80">
            <li>Change of mind, Buyer’s remorse, or Personal preference</li>
            <li>Customer ordering the wrong size or wrong item</li>
            <li>Delayed shipping, Sale items, Discounted items, Gift cards</li>
            <li>Worn, washed, altered, or customer-damaged items</li>
          </ul>
          <p className="text-white font-semibold uppercase mt-3">3. Customer Responsibility for Return Shipping</p>
          <p>All approved returns must be shipped back at the <strong>customer’s expense</strong>. NOX. Afterhours does not cover return shipping costs unless otherwise agreed in writing. Original shipping fees are non-refundable.</p>
          <p className="text-white font-semibold uppercase">4. Item Condition</p>
          <p>To qualify for a return, the item must be unworn, unwashed, unaltered, free from stains, odors, deodorant marks, pet hair, or customer-caused damage, and returned in original condition and packaging where possible.</p>
          <p className="text-white font-semibold uppercase">5. Proof Required</p>
          <p>To request a return, customers must provide proof: Order number, full name, photos of the defective/wrong item or wrong size received, and packing slip if available.</p>
          <p className="text-white font-semibold uppercase">6. Return Approval</p>
          <p>All returns must be approved by NOX. Afterhours before being sent back. Items sent back without approval may not be accepted.</p>
        </div>
      )
    },
    'refund': {
      title: 'REFUND POLICY',
      subtitle: 'How refund transactions are handled and processed.',
      body: (
        <div className="space-y-4 text-[9.5px] uppercase tracking-wider text-white/50 leading-relaxed font-sans normal-case">
          <p className="text-white font-semibold uppercase">1. Refund Window</p>
          <p>Refund requests must be made within <strong>14 days of delivery</strong>. Requests made after 14 days will not be accepted.</p>
          <p className="text-white font-semibold uppercase">2. Refund Eligibility</p>
          <p>Refunds are only available if: the item is defective, the wrong item was sent, or the wrong size was sent by NOX. Afterhours.</p>
          <p className="text-white font-semibold uppercase">3. Return Shipping Cost</p>
          <p>Customers are responsible for the cost of shipping approved return items. Return shipping costs are non-refundable. We recommend using trackable services.</p>
          <p className="text-white font-semibold uppercase">4. Refund Process</p>
          <p>Once your returned item is received and inspected, we will notify you whether your refund has been approved or rejected. If approved, your refund will be issued to your original payment method within 5 to 10 business days.</p>
          <p className="text-white font-semibold uppercase">5. Original Shipping Fees</p>
          <p>Original shipping fees are non-refundable. Refunds apply only to the eligible item cost.</p>
          <p className="text-white font-semibold uppercase">6. Partial Refunds & Exchanges</p>
          <p>Partial refunds or exchanges of defective/incorrect items may be offered at our discretion subject to availability. If unavailable, refund or store credit will be issued.</p>
        </div>
      )
    },
    'privacy': {
      title: 'PRIVACY POLICY',
      subtitle: 'How we collect, protect, and use your personal information.',
      body: (
        <div className="space-y-4 text-[9.5px] uppercase tracking-wider text-white/50 leading-relaxed font-sans normal-case">
          <p className="text-white font-semibold uppercase">1. Information We Collect</p>
          <p>
            We collect personal details necessary to process secure e-commerce transactions, including: Full name, billing address, shipping address, email address, phone number, order configurations, transaction totals, and payment status safely processed by Stripe (NOX. Afterhours does not store or see credit card credentials), device specifications, browser types, IP addresses, cookie preferences, and interaction history.
          </p>
          <p className="text-white font-semibold uppercase">2. How We Use Your Information</p>
          <p>
            We utilize collected data to execute operations and enhance customer relations: to process, fulfill, ship, and trace completed orders; save transactional updates; secure transactions, detect anomalies, prevent fraudulent activities; and send voluntary brand newsletters if opted-in.
          </p>
          <p className="text-white font-semibold uppercase">3. Sharing Your Information</p>
          <p>
            We do not rent, sell, or trade personal data. Information is only shared with accredited operational associates to execute fulfillment, including payment processors (Stripe) and logistics carriers (Canada Post, UPS, DHL, FedEx) solely to execute their transactions.
          </p>
          <p className="text-white font-semibold uppercase">4. Cookies & Security</p>
          <p>
            We utilize cookies to optimize website performance and shopping experiences. We take reasonable efforts to guard your data, though no transmission is completely immune.
          </p>
          <p className="text-white font-semibold uppercase">5. Your Rights</p>
          <p>
            Depending on jurisdiction, customers maintain the right to inspect, correct, delete, or limit personal information stored in our databases. To exercise these privileges, submit a signed request to support@noxafterhours.com.
          </p>
        </div>
      )
    },
    'terms': {
      title: 'TERMS OF SERVICE',
      subtitle: 'The agreement governing your use of our platform.',
      body: (
        <div className="space-y-4 text-[9.5px] uppercase tracking-wider text-white/50 leading-relaxed font-sans normal-case">
          <p className="text-white font-semibold uppercase">1. General Overview</p>
          <p>By accessing our website or purchasing from us, you agree to these Terms of Service, our Privacy, Shipping, Return, and Refund Policies.</p>
          <p className="text-white font-semibold uppercase">2. Products & Orders</p>
          <p>We display product details as accurately as possible. We reserve the right to refuse, cancel, or limit any order for reason including suspected fraud, price anomalies, or stock limitations.</p>
          <p className="text-white font-semibold uppercase">3. Pricing & Payments</p>
          <p>All prices are listed in Canadian Dollars (CAD) unless specified otherwise. Payment must be completed at checkout prior to processing.</p>
          <p className="text-white font-semibold uppercase">4. Shipping & Returns</p>
          <p>Orders ship in 3-5 business days and deliver in 7-14 business days. Shipping flat rate is $25 CAD. Returns & refunds are available within 14 days of delivery only for defective, wrong item, or incorrect size cases. Customer covers return shipping.</p>
          <p className="text-white font-semibold uppercase">5. Intellectual Property & Prohibited Conduct</p>
          <p>All graphics, brands, logos, images, text, and layouts belong to NOX. Afterhours. Copying, stealing, or using assets without authorization, as well as fraudulent or malicious behavior, is strictly prohibited.</p>
          <p className="text-white font-semibold uppercase">6. Limitation of Liability</p>
          <p>NOX. Afterhours is not liable for any indirect, incidental, special, or consequential damages arising from your use of our website, products, or services.</p>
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
