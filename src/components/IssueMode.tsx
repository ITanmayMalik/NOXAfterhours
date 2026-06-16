import React from 'react';
import { motion } from 'motion/react';
import { Instagram, Mail } from 'lucide-react';
import SEO from './SEO';

export default function IssueMode() {
  return (
    <main className="relative min-h-screen overflow-x-hidden bg-brand-black text-white selection:bg-white selection:text-black">
      <SEO
        title="Temporarily Unavailable | NOX AFTERHOURS"
        description="NOX AFTERHOURS is temporarily unavailable while we fix a site issue. We are working on it and will be back soon."
        canonical="https://www.noxafterhours.com/issue"
        image="https://www.noxafterhours.com/og-image.jpg"
        robots="noindex, nofollow"
        keywords="NOX Afterhours temporarily unavailable, NOX. Afterhours site maintenance"
      />

      <nav className="absolute left-0 top-0 z-20 flex w-full items-center justify-center px-4 py-10 sm:py-12">
        <motion.img
          src="/nox-logo-small.png"
          alt="NOX."
          className="h-10 w-auto object-contain nox-logo-on-dark sm:h-12 md:h-14"
          width="420"
          height="175"
          fetchPriority="high"
          decoding="async"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </nav>

      <section className="relative flex min-h-[100svh] w-full items-center justify-center overflow-hidden px-5 py-28">
        <div className="absolute inset-0 z-0 bg-black">
          <picture className="block h-full w-full">
            <source media="(min-width: 768px)" srcSet="/backgrounddesktop-optimized.jpg" />
            <img
              src="/backgroundmobile-optimized.jpg"
              alt=""
              className="h-full w-full object-cover opacity-55"
              fetchPriority="high"
              decoding="async"
            />
          </picture>
          <div className="absolute inset-0 bg-black/60" />
          <div className="absolute inset-0 bg-gradient-to-b from-black via-black/30 to-black" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 flex w-full max-w-3xl flex-col items-center text-center"
        >
          <p className="mb-5 font-mono text-[10px] uppercase tracking-[0.28em] text-white/45">
            Temporary Site Pause
          </p>

          <h1 className="max-w-3xl font-display text-3xl font-light uppercase leading-tight tracking-[0.12em] text-white sm:text-5xl md:text-6xl">
            Sorry, We Found An Issue
          </h1>

          <p className="mt-7 max-w-xl font-mono text-[11px] uppercase leading-7 tracking-[0.16em] text-white/50 sm:text-xs">
            We found an issue with our site and are working on fixing it right now. We paused the store temporarily so visitors do not get a bad experience.
          </p>

          <div className="mt-10 border-y border-white/10 px-6 py-4 font-mono text-[10px] uppercase tracking-[0.24em] text-white/60">
            Please check back soon
          </div>
        </motion.div>
      </section>

      <footer className="relative z-10 flex flex-col items-center gap-10 border-t border-white/5 bg-black px-8 py-16">
        <div className="flex gap-8">
          <a
            href="https://www.instagram.com/noxafterhour/"
            target="_blank"
            rel="noreferrer"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 text-white/60 transition hover:bg-white hover:text-black"
            aria-label="NOX Afterhours Instagram"
          >
            <Instagram className="h-5 w-5" />
          </a>
          <a
            href="mailto:info@noxafterhours.com"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 text-white/60 transition hover:bg-white hover:text-black"
            aria-label="Email NOX Afterhours"
          >
            <Mail className="h-5 w-5" />
          </a>
        </div>

        <nav className="flex flex-wrap justify-center gap-x-6 gap-y-3 font-mono text-[10px] uppercase tracking-[0.22em] text-white/60">
          <a href="/issue/privacy-policy" className="transition hover:text-white">Privacy Policy</a>
          <a href="/issue/terms-of-service" className="transition hover:text-white">Terms of Service</a>
          <a href="/issue/shipping-policy" className="transition hover:text-white">Shipping Policy</a>
          <a href="/issue/refund-policy" className="transition hover:text-white">Refund Policy</a>
          <a href="/issue/cookie-notice" className="transition hover:text-white">Cookie Notice</a>
          <a href="/issue/faq" className="transition hover:text-white">FAQ</a>
        </nav>

        <div className="max-w-3xl space-y-4 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-white/50">
            NOX. Afterhours by THE NOX PROJECTS © 2026
          </p>
          <p className="font-mono text-[9px] uppercase leading-relaxed tracking-[0.18em] text-white/45">
            NOX. Afterhours is operated by The NOX Projects. All billing, transactions, and corporate liabilities are processed directly under The NOX Projects.
          </p>
          <a
            href="https://www.noxstdio.com/"
            target="_blank"
            rel="noreferrer"
            className="inline-block font-mono text-[9px] uppercase tracking-[0.18em] text-white/45 transition hover:text-white/45"
          >
            Check out NOX. Studio
          </a>
        </div>
      </footer>
    </main>
  );
}
