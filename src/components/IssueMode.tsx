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

      <nav className="absolute left-0 top-0 z-20 flex w-full items-center justify-center px-4 py-[clamp(1.75rem,5svh,3rem)]">
        <motion.img
          src="/nox-logo-small.png"
          alt="NOX."
          className="h-[clamp(2rem,7svh,3.5rem)] w-auto object-contain nox-logo-on-dark"
          width="420"
          height="175"
          fetchPriority="high"
          decoding="async"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </nav>

      <section className="relative flex h-[100svh] w-full items-center justify-center overflow-hidden px-4 py-[clamp(4.75rem,13svh,7rem)] sm:px-5">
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
          className="relative z-10 flex h-full max-h-full w-full max-w-3xl flex-col items-center justify-center text-center"
        >
          <p className="mb-[clamp(0.75rem,2.8svh,1.25rem)] font-mono text-[clamp(0.55rem,2vw,0.625rem)] uppercase tracking-[0.16em] text-white/45 sm:tracking-[0.28em]">
            Temporary Site Pause
          </p>

          <h1 className="max-w-[min(44rem,92vw)] font-display text-[clamp(1.65rem,8vw,4.25rem)] font-light uppercase leading-[1.12] tracking-[0.07em] text-white sm:tracking-[0.12em]">
            Sorry, We Found An Issue
          </h1>

          <p className="mt-[clamp(1rem,3.8svh,1.75rem)] max-w-[min(36rem,88vw)] font-mono text-[clamp(0.6rem,2.2vw,0.75rem)] uppercase leading-[1.85] tracking-[0.08em] text-white/55 sm:tracking-[0.16em]">
            We found an issue with our site and are working on fixing it right now. We paused the store temporarily so visitors do not get a bad experience.
          </p>

          <div className="mt-[clamp(1.5rem,5svh,2.5rem)] border-y border-white/10 px-[clamp(1rem,4vw,1.5rem)] py-[clamp(0.75rem,2.4svh,1rem)] font-mono text-[clamp(0.55rem,2vw,0.625rem)] uppercase tracking-[0.14em] text-white/60 sm:tracking-[0.24em]">
            Please check back soon
          </div>
        </motion.div>
      </section>

      <footer className="relative z-10 flex flex-col items-center gap-8 border-t border-white/5 bg-black px-5 py-12 sm:gap-10 sm:px-8 sm:py-16">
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

        <nav className="flex flex-wrap justify-center gap-x-4 gap-y-3 font-mono text-[9px] uppercase tracking-[0.14em] text-white/60 sm:gap-x-6 sm:text-[10px] sm:tracking-[0.22em]">
          <a href="/issue/privacy-policy" className="transition hover:text-white">Privacy Policy</a>
          <a href="/issue/terms-of-service" className="transition hover:text-white">Terms of Service</a>
          <a href="/issue/shipping-policy" className="transition hover:text-white">Shipping Policy</a>
          <a href="/issue/refund-policy" className="transition hover:text-white">Refund Policy</a>
          <a href="/issue/cookie-notice" className="transition hover:text-white">Cookie Notice</a>
          <a href="/issue/faq" className="transition hover:text-white">FAQ</a>
        </nav>

        <div className="max-w-3xl space-y-4 text-center">
          <p className="font-mono text-[9px] tracking-[0.14em] text-white/50 sm:text-[10px] sm:uppercase sm:tracking-[0.24em]">
            NOX. Afterhours by THE NOX PROJECTS © 2026
          </p>
          <p className="mx-auto max-w-[21rem] font-mono text-[9px] leading-6 tracking-[0.04em] text-white/45 sm:max-w-3xl sm:uppercase sm:leading-relaxed sm:tracking-[0.18em]">
            NOX. Afterhours is operated by The NOX Projects. All billing, transactions, and corporate liabilities are processed directly under The NOX Projects.
          </p>
          <a
            href="https://www.noxstdio.com/"
            target="_blank"
            rel="noreferrer"
            className="inline-block font-mono text-[9px] tracking-[0.08em] text-white/45 transition hover:text-white/45 sm:uppercase sm:tracking-[0.18em]"
          >
            Check out NOX. Studio
          </a>
        </div>
      </footer>
    </main>
  );
}
