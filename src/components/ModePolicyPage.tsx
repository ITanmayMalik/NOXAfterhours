import React from 'react';
import SEO from './SEO';

type ModeName = 'waitlist' | 'restock' | 'issue';
export type PolicyKey = 'privacy-policy' | 'terms-of-service' | 'shipping-policy' | 'refund-policy' | 'cookie-notice' | 'faq';

interface ModePolicyPageProps {
  mode: ModeName;
  policy: PolicyKey;
}

const POLICY_META: Record<PolicyKey, { title: string; subtitle: string }> = {
  'privacy-policy': {
    title: 'Privacy Policy',
    subtitle: 'How we handle the information you share when you join a drop list or restock alert.'
  },
  'terms-of-service': {
    title: 'Terms of Service',
    subtitle: 'The basic rules for using NOX. Afterhours launch pages, restock lists, and customer signups.'
  },
  'shipping-policy': {
    title: 'Shipping Policy',
    subtitle: 'What to expect once clothing is available to order, ship, return, or exchange.'
  },
  'refund-policy': {
    title: 'Refund Policy',
    subtitle: 'How standard refund eligibility, discretionary store-credit exceptions, return shipping, and exchanges work.'
  },
  'cookie-notice': {
    title: 'Cookie Notice',
    subtitle: 'How cookies help our forms, checkout, analytics, and launch ads work properly.'
  },
  faq: {
    title: 'FAQ',
    subtitle: 'Common answers about accounts, shipping, taxes, returns, restocks, and customer support.'
  }
};

const MODE_COPY: Record<ModeName, { label: string; basePath: string; backHref: string; backLabel: string }> = {
  waitlist: {
    label: 'Waitlist',
    basePath: '/waitlist',
    backHref: '/waitlist',
    backLabel: 'Back to Waitlist'
  },
  restock: {
    label: 'Restock',
    basePath: '/restock',
    backHref: '/restock',
    backLabel: 'Back to Restock Alerts'
  },
  issue: {
    label: 'Issue',
    basePath: '/issue',
    backHref: '/issue',
    backLabel: 'Back to Site Status'
  }
};

export default function ModePolicyPage({ mode, policy }: ModePolicyPageProps) {
  const modeCopy = MODE_COPY[mode];
  const meta = POLICY_META[policy];

  return (
    <main className="min-h-screen bg-black text-white px-6 py-10 sm:px-10 lg:px-16 font-sans">
      <SEO
        title={`${modeCopy.label} ${meta.title} | NOX AFTERHOURS`}
        description={`${meta.subtitle} Read the NOX AFTERHOURS ${modeCopy.label.toLowerCase()} mode ${meta.title.toLowerCase()} for customer notices and legal disclosures from NOX. Afterhours, the clothing branch of The NOX Projects connected to NOX. Studio.`}
        canonical={`https://www.noxafterhours.com${modeCopy.basePath}/${policy}`}
        robots="noindex, follow"
        image="https://www.noxafterhours.com/og-image.jpg"
        keywords={`NOX Afterhours ${modeCopy.label.toLowerCase()} ${meta.title.toLowerCase()}, NOX. Afterhours, The NOX Projects, NOX Studio, Calgary streetwear, Edmonton clothing brand, Alberta clothing brand`}
      />
      <div className="mx-auto max-w-5xl space-y-10">
        <header className="border-b border-white/10 pb-8">
          <a href={modeCopy.backHref} className="font-mono text-[10px] uppercase tracking-[0.24em] text-white/65 hover:text-white">
            {modeCopy.backLabel}
          </a>
          <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.32em] text-white/60">
            NOX. Afterhours / {modeCopy.label}
          </p>
          <h1 className="mt-3 font-display text-3xl sm:text-5xl uppercase tracking-wider text-white">
            {meta.title}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/50">
            {meta.subtitle}
          </p>
        </header>

        <section className="rounded border border-white/10 bg-white/[0.025] p-6 sm:p-8 text-sm leading-7 text-white/65 space-y-7">
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-white/60">Last updated: June 2026</p>

          {policy === 'privacy-policy' && (
            <>
              <PolicyBlock title="Information We Collect">
                The NOX Projects collects personal information submitted through the NOX. Afterhours {modeCopy.label.toLowerCase()} experience, including email address, name if provided, message content, restock or launch preferences, device data, IP address, browser data, cookie identifiers, and interaction history.
              </PolicyBlock>
              <PolicyBlock title="How We Use Information">
                We use this information to manage waitlist and restock alerts, send transactional messages, prevent fraud or abuse, measure site performance, improve launch planning, and send marketing messages only where permitted or requested.
              </PolicyBlock>
              <PolicyBlock title="Service Providers">
                Information may be shared with operational providers such as Firebase, hosting providers, email delivery tools, analytics tools, advertising platforms, and security providers. Payment processors and shipping carriers are only involved when ecommerce checkout is active and a purchase is made.
              </PolicyBlock>
              <PolicyBlock title="Your Rights">
                You may request access, correction, deletion, or withdrawal of consent by emailing info@noxafterhours.com. The NOX Projects may verify your identity before completing a privacy request.
              </PolicyBlock>
            </>
          )}

          {policy === 'terms-of-service' && (
            <>
              <PolicyBlock title="Operator">
                NOX. Afterhours is operated by The NOX Projects. By using this {modeCopy.label.toLowerCase()} page, joining a waitlist, or requesting a restock alert, you agree to these terms and the linked Privacy Policy.
              </PolicyBlock>
              <PolicyBlock title="No Guaranteed Availability">
                Waitlist and restock submissions do not guarantee product availability, launch access, reserved inventory, discount entitlement, or purchase priority. Product details, availability, timing, pricing, and release plans may change without notice.
              </PolicyBlock>
              <PolicyBlock title="Communications">
                By submitting your email, you authorize The NOX Projects to send messages related to NOX. Afterhours launches, restocks, account activity, and operational updates. You may unsubscribe from marketing messages where an unsubscribe option is provided.
              </PolicyBlock>
              <PolicyBlock title="Governing Law">
                These terms are governed by the laws of Alberta and the federal laws of Canada applicable in Alberta, unless non-waivable consumer law requires otherwise.
              </PolicyBlock>
            </>
          )}

          {policy === 'shipping-policy' && (
            <>
              <PolicyBlock title="Temporary Mode Disclosure">
                The {modeCopy.label.toLowerCase()} page does not process clothing orders. Shipping, taxes, returns, and payment terms apply only when ecommerce checkout is active and a customer completes a purchase.
              </PolicyBlock>
              <PolicyBlock title="Shipping Rate">
                When ecommerce checkout is active, NOX. Afterhours shipping is $15.00 CAD for each new product plus $5.00 CAD for each duplicate item for Canada and US orders. Orders outside Canada and the US are $20.00 CAD for each new product plus $7.50 CAD for each duplicate item.
              </PolicyBlock>
              <PolicyBlock title="Processing and Delivery">
                Clothing orders are generally processed within 3 to 5 business days after payment. Estimated delivery is generally 7 to 14 business days for common delivery areas, with remote, customs, carrier, or high-volume delays possible.
              </PolicyBlock>
              <PolicyBlock title="Returns">
                Return requests for clothing must be submitted within 14 days of delivery. Standard refunds are reviewed only for confirmed defective items, incorrect items, or the wrong size sent by NOX. Afterhours. Customer-choice returns are not standard eligible unless required by law. Customers are responsible for return shipping for discretionary returns, exception returns, size preference issues, customer-selected wrong items, change of mind, or any return not caused by a confirmed NOX. Afterhours error. If an item is confirmed defective on arrival, damaged before delivery, incorrect, or the wrong size due to a NOX. Afterhours error, NOX. Afterhours may provide a prepaid return label or reimburse reasonable standard tracked return shipping after review. Exceptions may be made at our discretion. Any discretionary exception outside the standard eligibility rules will be credited as a NOX. Afterhours store gift card or store credit, not refunded to the original payment method, unless required by law.
              </PolicyBlock>
            </>
          )}

          {policy === 'refund-policy' && (
            <>
              <PolicyBlock title="Refund Window">
                Return or refund requests for clothing must be submitted within 14 days of delivery. Requests submitted after 14 days are not accepted unless required by law.
              </PolicyBlock>
              <PolicyBlock title="Standard Refund Eligibility">
                Standard refunds are reviewed only for confirmed defective items, incorrect items, or the wrong size sent by NOX. Afterhours. Customer-choice returns, buyer's remorse, wrong size selected by the customer, wrong item selected by the customer, sale items, promotional purchases, final-sale items, worn items, washed items, altered items, and customer-damaged items are not standard eligible unless required by law.
              </PolicyBlock>
              <PolicyBlock title="Discretionary Exceptions">
                Exceptions may be made at the discretion of NOX. Afterhours. Any discretionary exception outside the standard eligibility rules will be credited as a NOX. Afterhours store gift card or store credit, not refunded to the original payment method, unless required by law.
              </PolicyBlock>
              <PolicyBlock title="Return Shipping">
                Customers are responsible for return shipping for discretionary returns, exception returns, size preference issues, customer-selected wrong items, change of mind, or any return not caused by a confirmed NOX. Afterhours error. If an item is confirmed defective on arrival, damaged before delivery, incorrect, or the wrong size due to a NOX. Afterhours error, NOX. Afterhours may provide a prepaid return label or reimburse reasonable standard tracked return shipping after review.
              </PolicyBlock>
              <PolicyBlock title="Original Shipping and Exchanges">
                Original shipping fees are non-refundable unless required by law or the shipping issue was caused by a confirmed NOX. Afterhours error. Exchanges may be offered only if the item received was confirmed defective, incorrect, or the wrong size was sent by NOX. Afterhours, and exchanges depend on product availability.
              </PolicyBlock>
            </>
          )}

          {policy === 'cookie-notice' && (
            <>
              <PolicyBlock title="Functional Cookies">
                NOX. Afterhours may use functional cookies or similar technologies to keep forms, session state, security protections, and site preferences working correctly.
              </PolicyBlock>
              <PolicyBlock title="Analytics and Advertising">
                We may use analytics tools and advertising pixels to measure waitlist signups, restock interest, launch campaigns, traffic sources, and streetwear advertising performance.
              </PolicyBlock>
              <PolicyBlock title="Your Choices">
                You can block or delete cookies through your browser settings. Some functionality may not work correctly if functional cookies are disabled.
              </PolicyBlock>
            </>
          )}

          {policy === 'faq' && (
            <>
              <PolicyBlock title="When will my order ship?">
                Orders usually process within 3 to 5 business days after payment is received. Delivery timing depends on the carrier, destination, customs, weather, and high-volume periods. Tracking is emailed when it is available.
              </PolicyBlock>
              <PolicyBlock title="How much is shipping?">
                Canada and US orders ship at $15.00 CAD for each new product, plus $5.00 CAD for each duplicate item of that product. Orders outside Canada and the US ship at $20.00 CAD for each new product, plus $7.50 CAD for each duplicate item.
              </PolicyBlock>
              <PolicyBlock title="Can I return or exchange an item?">
                Return requests must be submitted within 14 days of delivery. Standard refunds are reviewed only for confirmed defective items, incorrect items, or the wrong size sent by NOX. Afterhours. Customer-choice returns are not standard eligible unless required by law. Discretionary exceptions may be credited as a NOX. Afterhours store gift card or store credit, not refunded to the original payment method unless required by law.
              </PolicyBlock>
              <PolicyBlock title="How are taxes and duties calculated?">
                Canadian sales tax is calculated from the shipping address when it is provided. International orders may be zero-rated for Canadian sales tax, but customs duties, import fees, or local taxes may be charged by the destination country.
              </PolicyBlock>
              <PolicyBlock title="Who do I contact for order help?">
                Email info@noxafterhours.com with your order number, account email, and a short description of the issue so support can review it faster.
              </PolicyBlock>
            </>
          )}
        </section>

        <footer className="border-t border-white/10 pt-8 space-y-5">
          <nav className="flex flex-wrap gap-x-6 gap-y-3 font-mono text-[10px] uppercase tracking-[0.22em] text-white/65">
            <a href={`${modeCopy.basePath}/privacy-policy`} className="hover:text-white">Privacy Policy</a>
            <a href={`${modeCopy.basePath}/terms-of-service`} className="hover:text-white">Terms of Service</a>
            <a href={`${modeCopy.basePath}/shipping-policy`} className="hover:text-white">Shipping Policy</a>
            <a href={`${modeCopy.basePath}/refund-policy`} className="hover:text-white">Refund Policy</a>
            <a href={`${modeCopy.basePath}/cookie-notice`} className="hover:text-white">Cookie Notice</a>
            <a href={`${modeCopy.basePath}/faq`} className="hover:text-white">FAQ</a>
          </nav>
          <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-white/50">
            NOX. Afterhours by THE NOX PROJECTS © 2026
          </p>
          <p className="max-w-3xl font-mono text-[9px] uppercase tracking-[0.18em] leading-relaxed text-white/45">
            NOX. Afterhours is operated by The NOX Projects. All billing, transactions, and corporate liabilities are processed directly under The NOX Projects.
          </p>
          <a
            href="https://www.noxstdio.com/"
            target="_blank"
            rel="noreferrer"
            className="inline-block font-mono text-[9px] uppercase tracking-[0.18em] text-white/45 hover:text-white/45"
          >
            Check out NOX. Studio
          </a>
        </footer>
      </div>
    </main>
  );
}

function PolicyBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.24em] text-white">{title}</h2>
      <p>{children}</p>
    </div>
  );
}
