export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] leading-5 text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, tone = 'neutral', icon: Icon, featured = false }) {
  const toneClasses = {
    neutral: 'border-slate-200 bg-white',
    success: 'border-slate-200 bg-white',
    warning: 'border-slate-200 bg-white',
    danger: 'border-slate-200 bg-white',
  };

  const iconBg = {
    neutral: 'bg-slate-100 text-slate-600',
    success: 'bg-emerald-50 text-emerald-700',
    warning: 'bg-amber-50 text-amber-700',
    danger: 'bg-rose-50 text-rose-700',
  };

  return (
    <div className={`stat-card rounded-xl border p-4 ${featured ? 'dashboard-featured-stat' : toneClasses[tone] || toneClasses.neutral}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={`text-xs font-medium ${featured ? 'text-white/80' : 'text-slate-500'}`}>{label}</p>
          <p className={`mt-2 text-[26px] font-semibold leading-8 tracking-tight tabular-nums ${featured ? 'text-white' : 'text-slate-900'}`}>{value}</p>
          {hint && <p className={`mt-1 text-xs ${featured ? 'text-white/75' : 'text-slate-500'}`}>{hint}</p>}
        </div>
        {Icon && (
          <div className={`rounded-lg p-2.5 ${featured ? 'featured-stat-icon' : iconBg[tone] || iconBg.neutral}`}>
            <Icon className="h-[18px] w-[18px]" />
          </div>
        )}
      </div>
    </div>
  );
}

export function StatusBadge({ status, label }) {
  const s = String(status || '').toUpperCase();
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';

  if (
    ['ACTIVE', 'PAID', 'COMPLETED', 'CONFIRMED', 'IN_STOCK', 'HIGH', 'SUCCESS'].includes(s)
  ) {
    cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (
    ['LOW_STOCK', 'EXPIRING_SOON', 'PARTIAL', 'PARTIAL_RETURN', 'WARNING', 'MEDIUM', 'DRAFT', 'PENDING'].includes(s)
  ) {
    cls = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (
    ['EXPIRED', 'OUT_OF_STOCK', 'DAMAGED', 'BLOCKED', 'UNPAID', 'CANCELLED', 'CRITICAL', 'FAILED', 'LOW', 'FAILURE'].includes(s)
  ) {
    cls = 'bg-rose-50 text-rose-700 border-rose-200';
  }

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}
    >
      {label || status}
    </span>
  );
}

export function Card({ title, subtitle, actions, children, className = '' }) {
  return (
    <div className={`app-card rounded-xl border border-slate-200 bg-white ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            {title && <h2 className="text-[14px] font-semibold text-slate-900">{title}</h2>}
            {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}
