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
