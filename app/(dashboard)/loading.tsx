// Shown inside the app shell while the next page's code loads
export default function DashboardLoading() {
  return (
    <div className="p-4 sm:p-6 lg:p-8" role="status" aria-label="Loading">
      <div className="mb-8 space-y-2">
        <div className="h-7 w-48 animate-pulse rounded-lg bg-slate-200/70" />
        <div className="h-4 w-72 max-w-full animate-pulse rounded-lg bg-slate-100" />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-24 animate-pulse rounded-2xl border border-slate-100 bg-white" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="h-64 animate-pulse rounded-2xl border border-slate-100 bg-white lg:col-span-2" />
        <div className="h-64 animate-pulse rounded-2xl border border-slate-100 bg-white" />
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  )
}
