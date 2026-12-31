export function AcadienceMarkSvg({ size = 44, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle
        cx="32"
        cy="32"
        r="26"
        stroke="#FFFFFF"
        strokeOpacity="0.9"
        strokeWidth="2.4"
        strokeDasharray="2.6 4.4"
        strokeLinecap="round"
      />
      <path
        d="M21 44L32 19L43 44"
        stroke="#FFFFFF"
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M26.5 34.5L31 39L39 28.5"
        stroke="#23E2A0"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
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
            <AcadienceMarkSvg size={44} className="loading-brand__mark" />
          </div>
        </div>
        <div className="loading-brand__word">
          <span className="loading-brand__name">Acadience</span>
          <div className="loading-brand__bar" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
