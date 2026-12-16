import React from 'react';

type SkeletonBlockProps = {
  className?: string;
  key?: React.Key;
};

export function SkeletonBlock({ className = '' }: SkeletonBlockProps) {
  return (
    <div
      className={`relative overflow-hidden rounded bg-white/[0.065] before:absolute before:inset-0 before:-translate-x-full before:animate-[nox-skeleton-shimmer_1.45s_ease-in-out_infinite] before:bg-gradient-to-r before:from-transparent before:via-white/[0.12] before:to-transparent ${className}`}
      aria-hidden="true"
    />
  );
}

export function ProductCardSkeleton({ className = '' }: SkeletonBlockProps) {
  return (
    <div className={`flex min-w-0 flex-col gap-3 sm:gap-5 ${className}`} aria-hidden="true">
      <SkeletonBlock className="aspect-[4/5] w-full border border-white/5" />
      <div className="space-y-2 px-0 sm:px-1">
        <SkeletonBlock className="h-3 w-24" />
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_4.75rem] lg:items-start">
          <div className="space-y-2">
            <SkeletonBlock className="h-5 w-4/5" />
            <SkeletonBlock className="h-4 w-1/2" />
          </div>
          <SkeletonBlock className="h-5 w-20 lg:ml-auto" />
        </div>
      </div>
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 sm:gap-x-6 xl:gap-x-8 2xl:gap-x-10 gap-y-10 sm:gap-y-12 2xl:gap-y-16">
      {Array.from({ length: count }).map((_, index) => (
        <ProductCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function ProductRailSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex gap-4 overflow-hidden sm:gap-6">
      {Array.from({ length: count }).map((_, index) => (
        <ProductCardSkeleton
          key={index}
          className="w-[calc((100%_-_1rem)/2)] shrink-0 sm:w-[38vw] md:w-[calc((100%_-_4.5rem)/4)]"
        />
      ))}
    </div>
  );
}

export function CatalogPageSkeleton() {
  return (
    <div className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 py-10 lg:py-12 2xl:py-14 text-left font-sans">
      <div className="mb-8 space-y-3 border-b border-white/5 pb-5">
        <SkeletonBlock className="h-3 w-36" />
        <SkeletonBlock className="h-8 w-56" />
      </div>
      <div className="mb-12 grid grid-cols-1 gap-4 rounded-lg border border-white/5 bg-[#080808] p-4 sm:p-6 md:grid-cols-4">
        <SkeletonBlock className="h-10 w-full" />
        <SkeletonBlock className="h-10 w-full" />
        <SkeletonBlock className="h-10 w-full" />
        <SkeletonBlock className="h-10 w-full" />
      </div>
      <ProductGridSkeleton />
    </div>
  );
}

function PageHeadingSkeleton({ wide = false }: { wide?: boolean }) {
  return (
    <div className="space-y-3 border-b border-white/5 pb-5" aria-hidden="true">
      <SkeletonBlock className="h-3 w-36" />
      <SkeletonBlock className={`h-8 ${wide ? 'w-80 max-w-full' : 'w-56'}`} />
    </div>
  );
}

export function HomePageSkeleton() {
  return (
    <div aria-hidden="true">
      <section className="relative flex min-h-[30rem] h-[calc(100svh-5.3rem)] items-center justify-center overflow-hidden border-b border-white/5 px-6">
        <SkeletonBlock className="absolute inset-0 rounded-none bg-white/[0.035]" />
        <div className="relative w-full max-w-3xl space-y-6 text-center">
          <SkeletonBlock className="mx-auto h-3 w-40" />
          <SkeletonBlock className="mx-auto h-14 w-full max-w-2xl sm:h-20" />
          <SkeletonBlock className="mx-auto h-4 w-full max-w-lg" />
          <SkeletonBlock className="mx-auto h-11 w-44" />
        </div>
      </section>
      <div className="mx-auto max-w-[1500px] space-y-8 px-4 py-14 sm:px-6 lg:px-8">
        <PageHeadingSkeleton />
        <ProductRailSkeleton />
      </div>
    </div>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div className="mx-auto max-w-[1650px] px-4 pb-16 pt-8 sm:px-6 lg:px-8 2xl:px-14" aria-hidden="true">
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,0.95fr)_minmax(360px,0.75fr)] xl:gap-10 2xl:gap-16">
        <div className="space-y-4">
          <SkeletonBlock className="mx-auto aspect-[4/5] w-full max-w-[520px] border border-white/5" />
          <div className="mx-auto flex max-w-[520px] gap-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <SkeletonBlock key={index} className="h-16 w-16 shrink-0" />
            ))}
          </div>
        </div>
        <div className="space-y-7 pt-2">
          <div className="space-y-3 border-b border-white/5 pb-6">
            <SkeletonBlock className="h-3 w-28" />
            <SkeletonBlock className="h-10 w-4/5" />
            <SkeletonBlock className="h-6 w-28" />
          </div>
          <div className="space-y-3">
            <SkeletonBlock className="h-3 w-20" />
            <div className="flex gap-3">
              <SkeletonBlock className="h-11 w-20" />
              <SkeletonBlock className="h-11 w-20" />
              <SkeletonBlock className="h-11 w-20" />
            </div>
          </div>
          <div className="space-y-3">
            <SkeletonBlock className="h-3 w-24" />
            <div className="flex gap-3">
              <SkeletonBlock className="h-10 w-24" />
              <SkeletonBlock className="h-10 w-24" />
            </div>
          </div>
          <SkeletonBlock className="h-14 w-full" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
          </div>
          <div className="space-y-3 border-t border-white/5 pt-5">
            <SkeletonBlock className="h-3 w-full" />
            <SkeletonBlock className="h-3 w-5/6" />
            <SkeletonBlock className="h-3 w-2/3" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function WishlistPageSkeleton() {
  return (
    <div className="mx-auto max-w-[1500px] space-y-10 px-4 py-10 sm:px-6 lg:px-8 2xl:px-12" aria-hidden="true">
      <PageHeadingSkeleton />
      <ProductGridSkeleton />
    </div>
  );
}

export function CartPageSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8" aria-hidden="true">
      <PageHeadingSkeleton />
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-4 rounded border border-white/5 bg-[#080808]/60 p-4 sm:grid-cols-[7rem_minmax(0,1fr)_6rem]">
              <SkeletonBlock className="h-28 w-full" />
              <div className="space-y-3 py-1">
                <SkeletonBlock className="h-4 w-3/4" />
                <SkeletonBlock className="h-3 w-1/2" />
                <SkeletonBlock className="h-4 w-24" />
              </div>
              <div className="hidden space-y-8 sm:block">
                <SkeletonBlock className="ml-auto h-4 w-4" />
                <SkeletonBlock className="h-8 w-full" />
              </div>
            </div>
          ))}
        </div>
        <div className="h-fit space-y-6 rounded border border-white/5 bg-[#070707]/90 p-6">
          <SkeletonBlock className="h-4 w-32" />
          <div className="space-y-4 border-y border-white/5 py-5">
            <SkeletonBlock className="h-3 w-full" />
            <SkeletonBlock className="h-3 w-full" />
            <SkeletonBlock className="h-3 w-4/5" />
          </div>
          <SkeletonBlock className="h-12 w-full" />
        </div>
      </div>
    </div>
  );
}

export function CheckoutPageSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8" aria-hidden="true">
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
        <div className="space-y-8 xl:col-span-7">
          <PageHeadingSkeleton />
          <div className="space-y-5">
            <SkeletonBlock className="h-3 w-36" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SkeletonBlock className="h-11 w-full" />
              <SkeletonBlock className="h-11 w-full" />
            </div>
          </div>
          <div className="space-y-5">
            <SkeletonBlock className="h-3 w-44" />
            <SkeletonBlock className="h-11 w-full" />
            <SkeletonBlock className="h-11 w-full" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <SkeletonBlock className="h-11 w-full" />
              <SkeletonBlock className="h-11 w-full" />
              <SkeletonBlock className="h-11 w-full" />
            </div>
            <SkeletonBlock className="h-11 w-full" />
          </div>
        </div>
        <div className="space-y-6 rounded border border-white/5 bg-[#080808] p-6 xl:col-span-5">
          <SkeletonBlock className="h-5 w-40" />
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="flex gap-4 border-b border-white/5 pb-4">
              <SkeletonBlock className="h-20 w-16 shrink-0" />
              <div className="flex-1 space-y-3 py-1">
                <SkeletonBlock className="h-4 w-3/4" />
                <SkeletonBlock className="h-3 w-1/2" />
              </div>
            </div>
          ))}
          <SkeletonBlock className="h-12 w-full" />
        </div>
      </div>
    </div>
  );
}

export function AccountPageSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-16" aria-hidden="true">
      <div className="space-y-8 rounded border border-white/10 bg-brand-black/60 p-8">
        <PageHeadingSkeleton wide />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <SkeletonBlock className="h-24 w-full" />
          <SkeletonBlock className="h-24 w-full" />
          <SkeletonBlock className="h-24 w-full" />
        </div>
        <SkeletonBlock className="h-44 w-full" />
      </div>
    </div>
  );
}

export function PolicyPageSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 lg:px-8 2xl:px-12" aria-hidden="true">
      <PageHeadingSkeleton wide />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-4">
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <SkeletonBlock key={index} className="h-14 w-full" />
          ))}
        </div>
        <div className="space-y-6 rounded border border-white/5 bg-[#0a0a0a] p-6 lg:p-8 xl:col-span-3">
          <SkeletonBlock className="h-3 w-40" />
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-3 border-b border-white/5 pb-6">
              <SkeletonBlock className="h-5 w-48" />
              <SkeletonBlock className="h-3 w-full" />
              <SkeletonBlock className="h-3 w-11/12" />
              <SkeletonBlock className="h-3 w-4/5" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CollectionsPageSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 2xl:px-12" aria-hidden="true">
      <PageHeadingSkeleton />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <SkeletonBlock key={index} className="h-[320px] w-full" />
        ))}
      </div>
    </div>
  );
}

export function FormPageSkeleton({ twoColumn = false }: { twoColumn?: boolean }) {
  return (
    <div className={`${twoColumn ? 'max-w-[1320px] py-20' : 'max-w-2xl py-10'} mx-auto space-y-8 px-5 sm:px-10`} aria-hidden="true">
      <PageHeadingSkeleton wide />
      <div className={twoColumn ? 'grid grid-cols-1 gap-8 lg:grid-cols-2' : 'space-y-5'}>
        {twoColumn && (
          <div className="space-y-4">
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
          </div>
        )}
        <div className="space-y-4 rounded border border-white/5 bg-[#090909] p-6">
          <SkeletonBlock className="h-11 w-full" />
          <SkeletonBlock className="h-11 w-full" />
          <SkeletonBlock className="h-28 w-full" />
          <SkeletonBlock className="h-12 w-full" />
        </div>
      </div>
    </div>
  );
}

export function OrderConfirmationSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-7 px-6 py-14 text-center" aria-hidden="true">
      <SkeletonBlock className="mx-auto h-16 w-16 rounded-full" />
      <SkeletonBlock className="mx-auto h-3 w-36" />
      <SkeletonBlock className="mx-auto h-9 w-72 max-w-full" />
      <SkeletonBlock className="mx-auto h-4 w-48" />
      <SkeletonBlock className="h-48 w-full" />
      <SkeletonBlock className="h-12 w-full" />
    </div>
  );
}

export function AdminDashboardSkeleton() {
  return (
    <div className="flex min-h-screen bg-brand-black" aria-hidden="true">
      <aside className="hidden w-72 shrink-0 space-y-5 border-r border-white/5 bg-brand-gray p-5 md:block">
        <SkeletonBlock className="h-8 w-28" />
        <div className="space-y-2 pt-5">
          {Array.from({ length: 10 }).map((_, index) => (
            <SkeletonBlock key={index} className="h-11 w-full" />
          ))}
        </div>
      </aside>
      <main className="flex-1 space-y-8 p-4 sm:p-8 lg:p-12">
        <PageHeadingSkeleton wide />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <SkeletonBlock key={index} className="h-32 w-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <SkeletonBlock className="h-80 w-full" />
          <SkeletonBlock className="h-80 w-full" />
        </div>
      </main>
    </div>
  );
}

export function ModeLandingSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-black px-6" aria-hidden="true">
      <div className="w-full max-w-2xl space-y-6 text-center">
        <SkeletonBlock className="mx-auto h-12 w-28" />
        <SkeletonBlock className="mx-auto h-4 w-40" />
        <SkeletonBlock className="mx-auto h-12 w-full max-w-xl" />
        <SkeletonBlock className="mx-auto h-4 w-full max-w-md" />
        <SkeletonBlock className="mx-auto h-12 w-full max-w-sm" />
      </div>
    </div>
  );
}

export function StorefrontPageSkeleton({ view }: { view: string }) {
  if (view === 'home') return <HomePageSkeleton />;
  if (view === 'product-detail') return <ProductDetailSkeleton />;
  if (view === 'cart') return <CartPageSkeleton />;
  if (view === 'checkout') return <CheckoutPageSkeleton />;
  if (view === 'account') return <AccountPageSkeleton />;
  if (view === 'wishlist') return <WishlistPageSkeleton />;
  if (view === 'collections') return <CollectionsPageSkeleton />;
  if (view === 'gift-cards') return <FormPageSkeleton twoColumn />;
  if (view === 'gift-card-balance' || view === 'contact') return <FormPageSkeleton />;
  if (view === 'order-confirmation') return <OrderConfirmationSkeleton />;
  if (['shipping-policy', 'refund-policy', 'privacy-policy', 'terms-of-service', 'cookie-notice', 'faq'].includes(view)) {
    return <PolicyPageSkeleton />;
  }
  return <CatalogPageSkeleton />;
}

export function StorefrontRouteSkeleton({ pathname = window.location.pathname }: { pathname?: string }) {
  let view = 'shop';
  if (pathname === '/') view = 'home';
  else if (pathname.startsWith('/product/')) view = 'product-detail';
  else if (pathname === '/checkout') view = 'checkout';
  else if (pathname === '/account' || pathname.startsWith('/account/')) view = 'account';
  else if (pathname === '/cart') view = 'cart';
  else if (pathname === '/wishlist') view = 'wishlist';
  else if (pathname === '/collections') view = 'collections';
  else if (pathname === '/gift-cards') view = 'gift-cards';
  else if (pathname === '/gift-card-balance') view = 'gift-card-balance';
  else if (pathname === '/contact') view = 'contact';
  else if (pathname === '/order-confirmation') view = 'order-confirmation';
  else if (['/shipping-policy', '/refund-policy', '/privacy-policy', '/terms-of-service', '/cookie-notice', '/faq'].includes(pathname)) {
    view = pathname.slice(1);
  }
  return <StorefrontPageSkeleton view={view} />;
}
