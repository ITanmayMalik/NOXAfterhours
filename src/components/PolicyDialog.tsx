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
      title: 'SHIPPING DIRECTIVES',
      subtitle: 'Express logistics across secure channels.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed">
          <p className="text-white font-semibold">1. LOGISTICS & RATES</p>
          <p>
            Standard shipping rates are calculated dynamically at checkout. We provide free Alberta priority express shipping for total orders exceeding $150.00 CAD.
          </p>
          <p className="text-white font-semibold">2. DISPATCH LATENCY</p>
          <p>
            Please allow 2 to 4 business days for order processing and secure packaging at our warehouse center. Once dispatched, a separate shipment notification containing tracking signatures is transmitted to your email.
          </p>
          <p className="text-white font-semibold">3. DOMAIN ACCESSIBILITY</p>
          <p>
            We ship standard to Canada, United States, United Kingdom, France, and Germany. Any potential entry customs tariffs are the sole responsibility of the ordering recipient.
          </p>
        </div>
      )
    },
    'return': {
      title: 'RETURN PROCEDURE',
      subtitle: 'Guidelines for product restoration.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed">
          <p className="text-white font-bold">1. 14-DAY LIMITATION</p>
          <p>
            All return requests must be initialized within fourteen (14) days from the documented date of carrier delivery. No returns will be processed after this latency window expires.
          </p>
          <p className="text-white font-semibold">2. TRANSPORTATION COST</p>
          <p>
            All shipments for item returns are rendered strictly at the customer’s expense. You must procure a trackable routing method, as NOX Afterhours assumes no liability for lost transit items.
          </p>
          <p className="text-white font-semibold">3. CONDITION CRITERIA</p>
          <p>
            Returned items must remain completely unworn, unused, unwashed, and in the exact pristine condition they were received, complete with all original designer tags and secure packaging elements intact.
          </p>
          <p className="text-white font-semibold">4. FINAL SALE EXCLUSIONS</p>
          <p className="text-red-400 font-bold">
            ANY PRODUCTS ACQUIRED IN OUTLET DESIGNS, PROMOTIONAL DISCOUNTS, OR EXPLODED DROPS MARKED AS "FINAL SALE" CANNOT BE RETURNED, EXCHANGED, OR REFUNDED UNDER ANY CIRCUMSTANCES.
          </p>
          <p className="text-white font-semibold">5. SHIPPING FEES</p>
          <p>
            Any initial shipping fees payed during raw checkout are entirely non-refundable except where mandated by local jurisdictions.
          </p>
          <p className="text-white font-semibold">6. INITIATION SIGNALS</p>
          <p>
            Prior to returning packages, customers MUST transmit a direct notification to <span className="text-white underline">support@noxafterhours.com</span> to receive validation authorization. Unapproved packages will be rejected.
          </p>
        </div>
      )
    },
    'refund': {
      title: 'REFUND SETTLEMENTS',
      subtitle: 'Financial disbursement regulations.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed">
          <p className="text-white font-semibold">1. AUDITING PHASE</p>
          <p>
            Once returned items arrive at our Calgary sorting facility, please allow 3 to 5 business days for systematic product physical examinations by our quality staff.
          </p>
          <p className="text-white font-semibold">2. DISBURSEMENT ROUTINE</p>
          <p>
            Upon approval, refunds are issued strictly to the original Stripe transaction credit card or payment asset utilized. Credits might require up to 10 standard merchant business days to process and display inside bank statements.
          </p>
        </div>
      )
    },
    'privacy': {
      title: 'PRIVACY COVENANT',
      subtitle: 'Secure handling of personal data aggregates.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed">
          <p className="text-white font-semibold">1. DATA HARVEST</p>
          <p>
            We collect standard contact profiles including full name, billing indicators, matching shipping directories, and verified credentials to validate Stripe transactions.
          </p>
          <p className="text-white font-semibold">2. ZERO SELLING CLAUSE</p>
          <p>
            NOX Afterhours operates on zero third-party commercial data-sharing aggregates. Your telemetry is completely secure and loaded purely within standard security channels.
          </p>
        </div>
      )
    },
    'terms': {
      title: 'TERMS OF SERVICE',
      subtitle: 'Governance of digital commerce agreements.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed">
          <p className="text-white font-semibold">1. INTELLECTUAL EMBLEMS</p>
          <p>
            All custom graphics, fabrics formulations, brand labels, text blocks, and imagery featured on this storefront are exclusive copyrights and properties of NOX Projects Inc. Calgary, Canada.
          </p>
          <p className="text-white font-semibold">2. SYSTEM SUSPENSIONS</p>
          <p>
            We reserve full authorization to cancel transaction sessions, adjust values, limit purchase limits, or terminate consumer subscriptions at our distinct operational discretion.
          </p>
        </div>
      )
    },
    'size-guide': {
      title: 'SIZE CALCULATOR',
      subtitle: 'Sizing specifications for optimal layout.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed">
          <p className="text-white font-semibold">STREETWEAR FIT INSTRUCTIONS</p>
          <p>
            Most garments feature custom heavy drop-shoulder silhouettes. We advise selecting your typical size for an intentional oversized aesthetic. Size down once for standard fitting.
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
      title: 'FREQUENCY RESOLUTIVE',
      subtitle: 'Operational quickanswers.',
      body: (
        <div className="space-y-4 font-mono text-[10px] uppercase tracking-wider text-white/50 leading-relaxed">
          <p className="text-white font-semibold">Q: ARE PIECES PRODUCED REPETITIVELY?</p>
          <p className="mb-3">
            A: No. All designs are strictly released in finite limited drops. Once collections are depleted, no restock operations are planned.
          </p>
          <p className="text-white font-semibold">Q: WHERE ARE THE APPARELS CONSTRUCTED?</p>
          <p className="mb-3">
            A: Each heavyweight fleece, custom jersey, and technical cargo pants series is knitted, dyed, cut, and assembled directly inside premium Canadian textile facilities.
          </p>
          <p className="text-white font-semibold">Q: HOW IS THE STRIPE SYSTEM VALIDATED?</p>
          <p>
            A: All checkout sessions connect directly via high-grade secure modern encrypted Stripe APIs, processing transactions instantly and private.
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
