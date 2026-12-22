import React from 'react';
import { Loader2, X } from 'lucide-react';
import { statusLabel } from '../utils/format';
import AnimatedNumber from './AnimatedNumber';

/** Surface container with crisp 1px border and subtle radius. */
export function Card({ children, className = '' }) {
  return (
    <div className={`rounded-lg border border-[#E5E5E7] bg-white ${className}`}>
      {children}
    </div>
  );
}

/** KPI metric block with tabular numerals and optional Lucide icon. */
export function StatCard({ icon: Icon, label, value, sub, animated = false }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#6E6E73]">
            {label}
          </p>
          <p className="mt-2 text-[28px] font-semibold tabular-nums tracking-[-0.02em] text-[#111111] leading-none">
            {animated && typeof value === 'number' ? <AnimatedNumber value={value} /> : value ?? '—'}
          </p>
          {sub && <p className="mt-2 text-[12px] text-[#6E6E73]">{sub}</p>}
        </div>
        {Icon && (
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#E5E5E7] bg-[#F5F5F7] text-[#111111]">
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </span>
        )}
      </div>
    </Card>
  );
}

const STATUS_STYLES = {
  approved: 'bg-[#111111] text-white border-[#111111]',
  active: 'bg-[#111111] text-white border-[#111111]',
  checked_in: 'bg-[#111111] text-white border-[#111111]',
  pending_approval: 'bg-[#F5F5F7] text-[#111111] border-[#E5E5E7]',
  pending_verification: 'bg-[#F5F5F7] text-[#111111] border-[#E5E5E7]',
  trial: 'bg-[#F5F5F7] text-[#111111] border-[#E5E5E7]',
  invited: 'bg-[#F5F5F7] text-[#111111] border-[#E5E5E7]',
  rejected: 'bg-white text-[#111111] border-[#111111]',
  cancelled: 'bg-white text-[#111111] border-[#111111]',
  suspended: 'bg-white text-[#111111] border-[#111111]',
  expired: 'bg-white text-[#6E6E73] border-[#E5E5E7]',
  checked_out: 'bg-white text-[#6E6E73] border-[#E5E5E7]',
  inactive: 'bg-white text-[#6E6E73] border-[#E5E5E7]',
};

/** Monochrome status badge. */
export function Badge({ status, children }) {
  const cls = STATUS_STYLES[status] || 'bg-[#F5F5F7] text-[#111111] border-[#E5E5E7]';
  return (
      <span data-status={status} className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium leading-tight ${cls}`}>
      {children || statusLabel(status)}
    </span>
  );
}

/** Primary (black) and secondary (white/bordered) action button. */
export function Button({ children, variant = 'primary', className = '', loading = false, ...props }) {
  const variants = {
    primary: 'bg-[#111111] hover:bg-[#2C2C2E] text-white border border-[#111111] disabled:bg-[#E5E5E7] disabled:border-[#E5E5E7] disabled:text-[#86868B]',
    secondary: 'bg-white hover:bg-[#F5F5F7] text-[#111111] border border-[#E5E5E7] disabled:opacity-50',
    danger: 'bg-[#991B1B] hover:bg-[#7F1D1D] text-white border border-[#991B1B] disabled:opacity-50',
    ghost: 'bg-transparent text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#111111] border border-transparent',
    dark: 'bg-[#111111] hover:bg-[#2C2C2E] text-white border border-[#111111] disabled:opacity-50',
    accent: 'bg-[#111111] hover:bg-[#2C2C2E] text-white border border-[#111111]',
  };
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-[13px] font-medium transition-colors duration-150 disabled:cursor-not-allowed ${variants[variant] || variants.primary} ${className}`}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function Field({ label, hint, children, required }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-medium text-[#111111]">
        {label} {required && <span className="text-[#6E6E73]">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-[#6E6E73]">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-md border border-[#E5E5E7] bg-white px-3 py-2 text-[13px] text-[#111111] placeholder:text-[#86868B] outline-none focus:border-[#111111] transition-colors duration-150';

export function Input(props) {
  return <input {...props} className={`${inputCls} ${props.className || ''}`} />;
}

export function Select(props) {
  return (
    <select {...props} className={`${inputCls} ${props.className || ''}`}>
      {props.children}
    </select>
  );
}

export function Textarea(props) {
  return <textarea {...props} rows={props.rows || 3} className={`${inputCls} ${props.className || ''}`} />;
}

export function Modal({ open, onClose, title, children, wide }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-[#111111]/40" onClick={onClose} />
      <div
        className={`relative w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto rounded-t-lg sm:rounded-lg bg-white border border-[#E5E5E7] animate-fade-up`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E5E5E7] bg-white px-5 sm:px-6 py-4">
          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#111111]">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#111111] transition-colors"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 sm:px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, message, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
      {Icon && (
        <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#E5E5E7] bg-[#F5F5F7] text-[#6E6E73]">
          <Icon className="h-5 w-5" strokeWidth={1.75} />
        </span>
      )}
      <p className="text-[14px] font-semibold text-[#111111]">{title}</p>
      {message && <p className="mt-1 max-w-sm text-[13px] text-[#6E6E73]">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E7] pb-5">
      <div>
        <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] text-[#111111]">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-[13px] text-[#6E6E73] max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-14 text-[13px] text-[#6E6E73]">
      <Loader2 className="h-4 w-4 animate-spin text-[#111111]" /> {label}
    </div>
  );
}

export function Toast({ toast }) {
  if (!toast) return null;
  return (
    <div
      className={`fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 sm:left-auto sm:right-5 sm:translate-x-0 max-w-[calc(100vw-2rem)] rounded-md border px-4 py-2.5 text-[13px] font-medium animate-fade-up ${
        toast.type === 'success'
          ? 'border-[#111111] bg-[#111111] text-white'
          : 'border-[#991B1B] bg-[#991B1B] text-white'
      }`}
    >
      {toast.message}
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = React.useState(null);
  const timer = React.useRef(null);
  const show = React.useCallback((message, type = 'success') => {
    setToast({ message, type });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4200);
  }, []);
  return { toast, show, setToast };
}

export function ConfirmModal({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger, loading }) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-[13px] leading-relaxed text-[#6E6E73]">{message}</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function TableWrap({ children }) {
  return <div className="overflow-x-auto">{children}</div>;
}

export const thCls = 'px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[#6E6E73] whitespace-nowrap';
export const tdCls = 'px-4 py-3 text-[13px] text-[#111111] whitespace-nowrap';
