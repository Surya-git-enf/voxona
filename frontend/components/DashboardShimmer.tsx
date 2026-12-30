export function DashboardShimmer() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading dashboard results"
      className="max-w-4xl mx-auto px-4 py-8 sm:py-10 space-y-8"
    >
      <span className="sr-only">Loading results…</span>

      {/* Top 2-model selector skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2">
          <div className="vox-shimmer h-7 w-28 rounded-full" />
          <div className="vox-shimmer h-3 w-4 rounded" />
          <div className="vox-shimmer h-8 w-40 rounded-xl" />
        </div>
        <div className="vox-shimmer h-8 w-20 rounded-lg" />
      </div>

      {/* Logo lockup + heading skeleton */}
      <div className="space-y-4">
        <div className="vox-shimmer h-14 w-36 rounded-2xl border border-[var(--border)]" />
        <div className="space-y-2">
          <div className="vox-shimmer h-9 w-56 rounded-xl" />
          <div className="vox-shimmer h-4 w-full max-w-md rounded-lg" />
        </div>
      </div>

      {/* Verdict / leader card skeleton */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2.5 flex-1 min-w-[200px]">
            <div className="vox-shimmer h-3.5 w-36 rounded" />
            <div className="vox-shimmer h-8 w-52 rounded-lg" />
            <div className="vox-shimmer h-3.5 w-full max-w-sm rounded" />
            <div className="vox-shimmer h-3 w-3/4 max-w-xs rounded" />
          </div>
          <div className="vox-shimmer h-20 w-40 rounded-xl shrink-0" />
        </div>
      </div>

      {/* 4 KPI cards skeleton */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5"
          >
            <div className="vox-shimmer h-3 w-20 rounded" />
            <div className="vox-shimmer h-7 w-14 rounded-lg" />
            <div className="vox-shimmer h-2.5 w-16 rounded" />
          </div>
        ))}
      </div>

      {/* Insight banner skeleton */}
      <div className="vox-shimmer h-14 w-full rounded-2xl border border-[var(--border)]" />

      {/* Pronunciation match card skeleton */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2 flex-1 min-w-[180px]">
            <div className="vox-shimmer h-5 w-44 rounded-lg" />
            <div className="vox-shimmer h-3 w-full max-w-sm rounded" />
          </div>
          <div className="vox-shimmer h-9 w-40 rounded-xl shrink-0" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="vox-shimmer h-3.5 w-28 rounded" />
                <div className="vox-shimmer h-4 w-14 rounded" />
              </div>
              <div className="vox-shimmer h-2 w-full rounded-full" />
              <div className="vox-shimmer h-2.5 w-32 rounded" />
            </div>
          ))}
        </div>
      </div>

      {/* Chart placeholders skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
          >
            <div className="vox-shimmer h-4 w-36 rounded" />
            <div className="vox-shimmer h-52 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
