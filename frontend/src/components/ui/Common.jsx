export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, tone = 'neutral', icon: Icon }) {
  const toneClasses = {
    neutral: 'border-slate-200 bg-white',
    success: 'border-emerald-200 bg-white',
    warning: 'border-amber-200 bg-white',
    danger: 'border-rose-200 bg-white',
  };

  const iconBg = {
    neutral: 'bg-slate-100 text-slate-600',
    success: 'bg-emerald-50 text-emerald-700',
    warning: 'bg-amber-50 text-amber-700',
    danger: 'bg-rose-50 text-rose-700',
  };

  return (
    <div className={`rounded-lg border p-4 ${toneClasses[tone] || toneClasses.neutral}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>
          <p className="text-2xl font-semibold text-slate-900 mt-1.5">{value}</p>
          {hint && <p className="text-xs text-slate-500 mt-1">{hint}</p>}
        </div>
        {Icon && (
          <div className={`rounded-md p-2 ${iconBg[tone] || iconBg.neutral}`}>
            <Icon className="h-4 w-4" />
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
    <div className={`rounded-lg border border-slate-200 bg-white ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  );
}
