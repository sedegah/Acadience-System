import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";

type ButtonVariant = "primary" | "secondary" | "light" | "dark" | "ghost" | "danger";

export function Button({
  children,
  variant = "secondary",
  size,
  loading = false,
  icon,
  iconRight,
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "small" | "big";
  loading?: boolean;
  icon?: IconName;
  iconRight?: IconName;
}) {
  return (
    <button
      type={type}
      className={[
        "btn",
        variant !== "secondary" ? `btn--${variant}` : "",
        size ? `btn--${size}` : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <span className="spin" /> : icon ? <Icon name={icon} size={size === "small" ? 14 : 17} /> : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} size={size === "small" ? 14 : 17} /> : null}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...props}>
      <Icon name={icon} size={19} />
    </button>
  );
}

export type BadgeTone = "verified" | "flagged" | "rejected" | "live" | "neutral" | "quiet";

const badgeSymbol: Record<string, string> = {
  verified: "✓",
  flagged: "!",
  rejected: "✕",
};

export function Badge({
  children,
  tone = "neutral",
  symbol = true,
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  symbol?: boolean;
  className?: string;
}) {
  return (
    <span className={`badge badge--${tone} ${className}`}>
      {symbol && badgeSymbol[tone] ? <span aria-hidden="true">{badgeSymbol[tone]}</span> : null}
      {children}
    </span>
  );
}

export function statusTone(status: string): BadgeTone {
  if (["present", "verified", "on-track", "on_track", "approved", "success"].includes(status)) {
    return "verified";
  }
  if (["late", "flagged", "watch", "warning"].includes(status)) return "flagged";
  if (["rejected", "absent", "at-risk", "missed", "error"].includes(status)) return "rejected";
  if (["active", "live"].includes(status)) return "live";
  if (["paused", "info"].includes(status)) return "neutral";
  return "neutral";
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const tone = statusTone(status);
  const text =
    label ||
    ({
      present: "Present",
      late: "Late",
      flagged: "Flagged",
      rejected: "Rejected",
      absent: "Absent",
      missed: "Missed",
      open: "Open",
      active: "Live",
      paused: "Paused",
      ended: "Ended",
      verified: "Verified",
      "on-track": "On track",
      "at-risk": "At risk",
      watch: "Watch",
    }[status] ||
      status);
  return (
    <Badge tone={tone} className={tone === "live" ? "badge--live" : ""}>
      {text}
    </Badge>
  );
}

export function Avatar({
  name,
  color = "#0E8C7F",
  size = "md",
  className = "",
}: {
  name: string;
  color?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const lightBackground = (() => {
    const hex = String(color).replace("#", "");
    if (hex.length !== 6) return false;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 190;
  })();
  return (
    <span
      className={`avatar ${size !== "md" ? `avatar--${size}` : ""} ${className}`}
      style={{ "--avatar-bg": color, color: lightBackground ? "var(--dark)" : "#ffffff", display: "inline-grid", placeItems: "center", lineHeight: 1, textAlign: "center" } as CSSProperties}
      aria-hidden="true"
    >
      {letters}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  children,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head__text">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {subtitle && <p className="page-head__sub">{subtitle}</p>}
        {children}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function StatCard({
  label,
  value,
  meta,
  icon,
  hero = false,
}: {
  label: string;
  value: ReactNode;
  meta?: ReactNode;
  icon?: IconName;
  hero?: boolean;
}) {
  return (
    <div className={`stat ${hero ? "stat--hero" : ""}`}>
      <div className="stat__top">
        <span className="stat__label">{label}</span>
        {icon && (
          <span className="stat__icon">
            <Icon name={icon} size={14} />
          </span>
        )}
      </div>
      <div>
        <div className="stat__value">{value}</div>
        {meta && <div className="stat__meta">{meta}</div>}
      </div>
    </div>
  );
}

export function Empty({
  icon = "Search",
  title,
  children,
  action,
  compact = false,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className="empty" style={compact ? { padding: "26px 18px" } : undefined}>
      <span className="empty__icon">
        <Icon name={icon} size={22} />
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return (
    <div className="loader-block">
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <div className="loader" />
        <span className="eyebrow">{label}</span>
      </div>
    </div>
  );
}

export function PageLoader() {
  return (
    <div className="loading-screen" role="status" aria-live="polite" aria-label="Loading Acadience">
      <div className="loading-brand">
        <div className="loading-brand__orbit" aria-hidden="true">
          <span className="loading-brand__ring loading-brand__ring--a" />
          <span className="loading-brand__ring loading-brand__ring--b" />
          <div className="loading-brand__core">
            <img src="/brand/acadience-icon.png" alt="" className="loading-brand__mark" />
          </div>
        </div>
        <div className="loading-brand__word">
          <span className="loading-brand__name">Acadience</span>
          <span className="loading-brand__sub">Preparing workspace</span>
        </div>
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    const timer = window.setTimeout(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>(
        "input,select,textarea,button:not(.icon-btn)",
      );
      focusable?.focus();
    }, 30);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`modal ${wide ? "modal--wide" : ""}`} ref={panelRef} role="dialog" aria-modal="true">
        <div className="modal__head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <IconButton icon="Rejected" label="Close" onClick={onClose} />
        </div>
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

type Toast = { id: number; title: string; message?: string; tone?: "success" | "error" | "info" };
const ToastContext = createContext<{
  push: (toast: Omit<Toast, "id">) => void;
} | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((toast: Omit<Toast, "id">) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((current) => [...current, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
    }, 4800);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.tone === "error" ? "toast--error" : ""}`}>
            <b>{toast.title}</b>
            {toast.message && <p>{toast.message}</p>}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
}

export function ProgressBar({ value, quiet = false }: { value: number; quiet?: boolean }) {
  return (
    <div className={`progress ${quiet ? "progress--quiet" : ""}`}>
      <div className="progress__fill" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`switch ${checked ? "is-on" : ""}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      style={disabled ? { opacity: 0.45, cursor: "not-allowed" } : undefined}
      onClick={() => !disabled && onChange(!checked)}
    />
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="eyebrow">{children}</div>;
}

export function SignOutIcon({ size = 17 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5M21 12H9" />
    </svg>
  );
}


