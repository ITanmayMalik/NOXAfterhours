import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getApiUrl } from './api';

export const SUPPORTED_CURRENCIES = ['CAD', 'USD', 'EUR', 'GBP', 'AUD', 'JPY', 'INR', 'MXN', 'BRL'] as const;
export type DisplayCurrency = typeof SUPPORTED_CURRENCIES[number];

const CAD_RATES: Record<DisplayCurrency, number> = { CAD: 1 } as Record<DisplayCurrency, number>;

interface CurrencyContextValue {
  currency: DisplayCurrency;
  setCurrency: (currency: DisplayCurrency) => void;
  rates: Record<DisplayCurrency, number>;
  ratesUpdatedAt: string | null;
  ratesLoading: boolean;
  ratesError: string | null;
  formatCurrency: (cadAmount: number, options?: { showCadNote?: boolean; maximumFractionDigits?: number }) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrencyState] = useState<DisplayCurrency>(() => {
    const saved = localStorage.getItem('nox_display_currency') as DisplayCurrency | null;
    return saved && SUPPORTED_CURRENCIES.includes(saved) ? saved : 'CAD';
  });
  const [rates, setRates] = useState<Record<DisplayCurrency, number>>(CAD_RATES);
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState<string | null>(null);
  const [ratesLoading, setRatesLoading] = useState(true);
  const [ratesError, setRatesError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadLiveRates = async () => {
      try {
        setRatesLoading(true);
        const res = await fetch(getApiUrl('/api/currency/rates'), { headers: { Accept: 'application/json' } });
        if (!res.ok) {
          throw new Error('Live currency rates are unavailable.');
        }

        const data = await res.json();
        if (cancelled) return;

        const nextRates: Record<DisplayCurrency, number> = { CAD: 1 } as Record<DisplayCurrency, number>;
        for (const code of SUPPORTED_CURRENCIES) {
          if (code === 'CAD') continue;
          const rate = Number(data?.rates?.[code]);
          if (!Number.isFinite(rate) || rate <= 0) {
            throw new Error(`Missing live ${code} rate.`);
          }
          nextRates[code] = rate;
        }

        setRates(nextRates);
        setRatesUpdatedAt(data?.date || new Date().toISOString());
        setRatesError(null);
      } catch (err: any) {
        if (cancelled) return;
        setRates(CAD_RATES);
        setRatesUpdatedAt(null);
        setRatesError(err?.message || 'Live currency rates are unavailable.');
      } finally {
        if (!cancelled) setRatesLoading(false);
      }
    };

    const startupTimeout = window.setTimeout(loadLiveRates, 2200);
    const refreshInterval = window.setInterval(loadLiveRates, 10 * 60 * 1000);
    const handleFocus = () => loadLiveRates();
    window.addEventListener('focus', handleFocus);

    return () => {
      cancelled = true;
      window.clearTimeout(startupTimeout);
      window.clearInterval(refreshInterval);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  useEffect(() => {
    if (currency === 'CAD') return;
    const hasLiveRate = Number.isFinite(rates[currency]) && rates[currency] > 0;
    if (!hasLiveRate && !ratesLoading) {
      setCurrencyState('CAD');
      localStorage.setItem('nox_display_currency', 'CAD');
    }
  }, [currency, rates, ratesLoading]);

  const setCurrency = (nextCurrency: DisplayCurrency) => {
    const hasLiveRate = nextCurrency === 'CAD' || (Number.isFinite(rates[nextCurrency]) && rates[nextCurrency] > 0);
    const safeCurrency = hasLiveRate ? nextCurrency : 'CAD';
    setCurrencyState(safeCurrency);
    localStorage.setItem('nox_display_currency', safeCurrency);
  };

  const value = useMemo<CurrencyContextValue>(() => ({
    currency,
    setCurrency,
    rates,
    ratesUpdatedAt,
    ratesLoading,
    ratesError,
    formatCurrency: (cadAmount, options) => {
      const hasLiveRate = currency === 'CAD' || (Number.isFinite(rates[currency]) && rates[currency] > 0);
      const activeCurrency = hasLiveRate ? currency : 'CAD';
      const amount = Number(cadAmount || 0) * (rates[activeCurrency] || 1);
      const minimumFractionDigits = activeCurrency === 'JPY' ? 0 : 2;
      let maximumFractionDigits = options?.maximumFractionDigits ?? (activeCurrency === 'JPY' ? 0 : 2);
      // Clamp to valid range [0, 20] and ensure >= minimumFractionDigits
      maximumFractionDigits = Math.max(minimumFractionDigits, Math.min(20, Math.max(0, maximumFractionDigits)));
      const formatted = new Intl.NumberFormat('en', {
        style: 'currency',
        currency: activeCurrency,
        minimumFractionDigits,
        maximumFractionDigits
      }).format(amount);
      return options?.showCadNote && activeCurrency !== 'CAD' ? `${formatted} est.` : formatted;
    }
  }), [currency, rates, ratesUpdatedAt, ratesLoading, ratesError]);

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    throw new Error('useCurrency must be used inside CurrencyProvider');
  }
  return ctx;
}
