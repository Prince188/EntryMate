import React from 'react';
import { Link } from 'react-router-dom';
import { Loader2, X } from 'lucide-react';
import { statusLabel } from '../utils/format';
import AnimatedNumber from './AnimatedNumber';

/** Surface container with crisp 1px border and subtle radius. */
export function Card({ children, className = '' }) {
  return (
    <div className={`rounded-lg border border-[#DCE5EE] bg-white ${className}`}>
      {children}
    </div>
  );
}

/** KPI metric block with tabular numerals and optional Lucide icon. */
export function StatCard({ icon: Icon, label, value, sub, animated = false, className = '', to, linkLabel }) {
  return (
    <Card className={`relative p-4 sm:p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#52647A]">
            {label}
          </p>
          <p className="mt-2 text-[28px] font-semibold tabular-nums tracking-[-0.02em] text-[#243B5A] leading-none">
            {animated && typeof value === 'number' ? <AnimatedNumber value={value} /> : value ?? '—'}
          </p>
          {sub && <p className="mt-2 text-[12px] text-[#52647A]">{sub}</p>}
        </div>
        {Icon && (
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#DCE5EE] bg-[#F3F6F9] text-[#243B5A]">
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </span>
        )}
      </div>
      {to && (
        <Link
          to={to}
          aria-label={linkLabel || label}
          className="absolute inset-0 rounded-[12px]"
        />
      )}
    </Card>
  );
}

const STATUS_STYLES = {
  approved: 'bg-[#243B5A] text-white border-[#243B5A]',
  active: 'bg-[#243B5A] text-white border-[#243B5A]',
  checked_in: 'bg-[#243B5A] text-white border-[#243B5A]',
  pending_approval: 'bg-[#F3F6F9] text-[#243B5A] border-[#DCE5EE]',
  pending_verification: 'bg-[#F3F6F9] text-[#243B5A] border-[#DCE5EE]',
  trial: 'bg-[#F3F6F9] text-[#243B5A] border-[#DCE5EE]',
  invited: 'bg-[#F3F6F9] text-[#243B5A] border-[#DCE5EE]',
  rejected: 'bg-white text-[#243B5A] border-[#243B5A]',
  cancelled: 'bg-white text-[#243B5A] border-[#243B5A]',
  suspended: 'bg-white text-[#243B5A] border-[#243B5A]',
  expired: 'bg-white text-[#52647A] border-[#DCE5EE]',
  checked_out: 'bg-white text-[#52647A] border-[#DCE5EE]',
  inactive: 'bg-white text-[#52647A] border-[#DCE5EE]',
};

/** Monochrome status badge. */
export function Badge({ status, children }) {
  const cls = STATUS_STYLES[status] || 'bg-[#F3F6F9] text-[#243B5A] border-[#DCE5EE]';
  return (
      <span data-status={status} className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium leading-tight ${cls}`}>
      {children || statusLabel(status)}
    </span>
  );
}

/** Primary and secondary action buttons. */
export function Button({ children, variant = 'primary', className = '', loading = false, ...props }) {
  const variants = {
    primary: 'bg-[#416B95] hover:bg-[#243B5A] text-white border border-[#416B95] disabled:bg-[#DCE5EE] disabled:border-[#DCE5EE] disabled:text-[#61758A]',
    secondary: 'bg-white hover:bg-[#F3F6F9] text-[#243B5A] border border-[#DCE5EE] disabled:opacity-50',
    danger: 'bg-[#991B1B] hover:bg-[#7F1D1D] text-white border border-[#991B1B] disabled:opacity-50',
    ghost: 'bg-transparent text-[#52647A] hover:bg-[#F3F6F9] hover:text-[#243B5A] border border-transparent',
    dark: 'bg-[#243B5A] hover:bg-[#304B69] text-white border border-[#243B5A] disabled:opacity-50',
    accent: 'bg-[#416B95] hover:bg-[#243B5A] text-white border border-[#416B95]',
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
      <span className="mb-1.5 block text-[12px] font-medium text-[#243B5A]">
        {label} {required && <span className="text-[#52647A]">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-[#52647A]">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-md border border-[#DCE5EE] bg-white px-3 py-2 text-[13px] text-[#243B5A] placeholder:text-[#61758A] outline-none focus:border-[#243B5A] transition-colors duration-150';

export function Input(props) {
  return <input {...props} className={`${inputCls} ${props.className || ''}`} />;
}

/** Extract the clean 10-digit local part from any Indian phone-ish value. */
export function phoneDigits(value) {
  let d = String(value ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 10);
}
export function isValidIndianPhone(value) {
  return phoneDigits(value).length === 10;
}
export function toIndianPhone(value) {
  const d = phoneDigits(value);
  return d.length === 10 ? `+91${d}` : d;
}
export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

export const PHONE_ERROR = 'Enter a valid 10-digit mobile number';

/**
 * Indian mobile input: locked +91 badge, digits only (typing/pasting), capped at
 * 10 digits via phoneDigits().slice(0, 10); maxLength=20 so pasting "+91 …" is
 * not truncated by the browser before the prefix is stripped.
 * Form state holds the clean 10 digits; submit `+91${digits}` (or let the backend
 * normalize). `error` (string) forces the inline message; otherwise it shows on
 * blur when the entered value is non-empty but not exactly 10 digits.
 */
export function PhoneInput({ value, onChange, onPhoneChange, error, required, className = '', id, name, disabled, autoComplete = 'tel' }) {
  const [touched, setTouched] = React.useState(false);
  const digits = phoneDigits(value ?? '');
  const invalid = digits.length > 0 && digits.length !== 10;
  const showError = error || (touched && (invalid || (required && digits.length === 0)));
  const handleChange = (e) => {
    const clean = phoneDigits(e.target.value);
    const event = { target: { value: clean, name: name || e.target.name, type: 'tel' } };
    if (onPhoneChange) onPhoneChange(clean);
    onChange?.(event);
  };
  return (
    <div>
      <div className="flex">
        <span aria-hidden="true" className="inline-flex select-none items-center rounded-l-md border border-r-0 border-[#DCE5EE] bg-[#F3F6F9] px-3 text-[13px] font-medium text-[#243B5A]">+91</span>
        <input
          id={id}
          name={name}
          type="tel"
          inputMode="numeric"
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          maxLength={20}
          placeholder="9876543210"
          value={digits}
          onChange={handleChange}
          onBlur={(e) => { setTouched(true); e.target.setCustomValidity(''); }}
          onInvalid={(e) => { e.preventDefault(); setTouched(true); }}
          className={`${inputCls} rounded-l-none ${className}`}
        />
      </div>
      {showError && (
        <span role="alert" className="mt-1 block text-[11px] font-medium text-[#991B1B]">
          {typeof error === 'string' && error ? error : PHONE_ERROR}
        </span>
      )}
    </div>
  );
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
  const titleId = React.useId();
  React.useEffect(() => {
    if (!open) return;
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-[#243B5A]/40" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto rounded-t-lg sm:rounded-lg bg-white border border-[#DCE5EE] animate-fade-up`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#DCE5EE] bg-white px-5 sm:px-6 py-4">
          <h3 id={titleId} className="text-[15px] font-semibold tracking-[-0.01em] text-[#243B5A]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#52647A] hover:bg-[#F3F6F9] hover:text-[#243B5A] transition-colors"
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
        <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#DCE5EE] bg-[#F3F6F9] text-[#52647A]">
          <Icon className="h-5 w-5" strokeWidth={1.75} />
        </span>
      )}
      <p className="text-[14px] font-semibold text-[#243B5A]">{title}</p>
      {message && <p className="mt-1 max-w-sm text-[13px] text-[#52647A]">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#DCE5EE] pb-5">
      <div>
        <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] text-[#243B5A]">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-[13px] text-[#52647A] max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-14 text-[13px] text-[#52647A]">
      <Loader2 className="h-4 w-4 animate-spin text-[#243B5A]" /> {label}
    </div>
  );
}

/** Fixed-geometry skeleton primitives to prevent layout shift (CLS) while loading. */
export function Skeleton({ className = 'h-4 w-full' }) {
  return <div aria-hidden="true" className={`animate-pulse rounded bg-[#E7EDF3] ${className}`} />;
}

export function StatCardSkeleton() {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-16" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="h-9 w-9 shrink-0 rounded-md" />
      </div>
    </Card>
  );
}

export function TableSkeleton({ rows = 5, cols = 5 }) {
  return (
    <div className="divide-y divide-[#DCE5EE]" aria-busy="true" aria-label="Loading rows">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-3.5">
          {Array.from({ length: cols }).map((__, c) => (
            <Skeleton key={c} className={`h-4 ${c === 0 ? 'w-32' : 'flex-1'}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6" aria-busy="true">
      <div className="space-y-2 border-b border-[#DCE5EE] pb-5">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <Card>
        <TableSkeleton rows={6} cols={5} />
      </Card>
    </div>
  );
}

/** Lazy-loaded image with explicit dimensions/decoding to eliminate CLS. */
export function LazyImage({ src, alt = '', width, height, className = '', ...props }) {
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      className={className}
      {...props}
    />
  );
}

/** Lightweight windowing list for long feeds so only visible rows mount in the DOM. */
export function VirtualList({ items = [], itemHeight = 76, height = 520, overscan = 4, renderItem, className = '' }) {
  const [scrollTop, setScrollTop] = React.useState(0);
  if (!items.length) return null;
  if (items.length <= 35) {
    return (
      <div className={className}>
        {items.map((item, idx) => renderItem(item, idx))}
      </div>
    );
  }
  const totalHeight = items.length * itemHeight;
  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const visibleCount = Math.ceil(height / itemHeight) + overscan * 2;
  const endIndex = Math.min(items.length, startIndex + visibleCount);
  const slice = items.slice(startIndex, endIndex);
  return (
    <div
      className={`overflow-y-auto ${className}`}
      style={{ maxHeight: height }}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div style={{ transform: `translateY(${startIndex * itemHeight}px)` }}>
          {slice.map((item, idx) => renderItem(item, startIndex + idx))}
        </div>
      </div>
    </div>
  );
}

export function Toast({ toast }) {
  if (!toast) return null;
  return (
    <div
      className={`fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 sm:left-auto sm:right-5 sm:translate-x-0 max-w-[calc(100vw-2rem)] rounded-md border px-4 py-2.5 text-[13px] font-medium animate-fade-up ${
        toast.type === 'success'
          ? 'border-[#243B5A] bg-[#243B5A] text-white'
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
      <p className="text-[13px] leading-relaxed text-[#52647A]">{message}</p>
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

export const thCls = 'px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[#52647A] whitespace-nowrap';
export const tdCls = 'px-4 py-3 text-[13px] text-[#243B5A] whitespace-nowrap';
