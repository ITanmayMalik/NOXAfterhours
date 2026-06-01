import React from 'react';
import SEO from './SEO';

type ModeName = 'waitlist' | 'restock';
export type PolicyKey = 'privacy-policy' | 'terms-of-service' | 'shipping-policy' | 'cookie-notice';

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
  'cookie-notice': {
    title: 'Cookie Notice',
    subtitle: 'How cookies help our forms, checkout, analytics, and launch ads work properly.'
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
        image="https://www.noxafterhours.com/og-image.jpg"
        keywords={`NOX Afterhours ${modeCopy.label.toLowerCase()} ${meta.title.toLowerCase()}, NOX. Afterhours, The NOX Projects, NOX Studio, Calgary streetwear, Edmonton clothing brand, Alberta clothing brand`}
      />
      <div className="mx-auto max-w-5xl space-y-10">
        <header className="border-b border-white/10 pb-8">
          <a href={modeCopy.backHref} className="font-mono text-[10px] uppercase tracking-[0.24em] text-white/40 hover:text-white">
            {modeCopy.backLabel}
          </a>
          <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.32em] text-white/35">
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
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-white/35">Last updated: May 2026</p>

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
                Return requests for clothing must be submitted within 14 days of delivery. Standard refunds are limited to confirmed defective items, incorrect items, or an incorrect size sent by NOX. Afterhours unless applicable law requires otherwise. Customers are responsible for return shipping for discretionary or customer-choice returns. If an item is confirmed defective, damaged before delivery, or incorrect due to our error, NOX. Afterhours may provide a prepaid return label or reimburse reasonable standard tracked return shipping after review. Exceptions may be made at our discretion, but discretionary exception refunds are credited as NOX. Afterhours store gift cards or store credit.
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
        </section>

        <footer className="border-t border-white/10 pt-8 space-y-5">
          <nav className="flex flex-wrap gap-x-6 gap-y-3 font-mono text-[10px] uppercase tracking-[0.22em] text-white/40">
            <a href={`${modeCopy.basePath}/privacy-policy`} className="hover:text-white">Privacy Policy</a>
            <a href={`${modeCopy.basePath}/terms-of-service`} className="hover:text-white">Terms of Service</a>
            <a href={`${modeCopy.basePath}/shipping-policy`} className="hover:text-white">Shipping Policy</a>
            <a href={`${modeCopy.basePath}/cookie-notice`} className="hover:text-white">Cookie Notice</a>
          </nav>
          <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-white/25">
            NOX. Afterhours by THE NOX PROJECTS © 2026
          </p>
          <p className="max-w-3xl font-mono text-[9px] uppercase tracking-[0.18em] leading-relaxed text-white/20">
            NOX. Afterhours is operated by The NOX Projects. All billing, transactions, and corporate liabilities are processed directly under The NOX Projects.
          </p>
          <a
            href="https://www.noxstdio.com/"
            target="_blank"
            rel="noreferrer"
            className="inline-block font-mono text-[9px] uppercase tracking-[0.18em] text-white/20 hover:text-white/45"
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
