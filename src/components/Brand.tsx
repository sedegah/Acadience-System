type BrandVariant = "light" | "dark" | "orange" | "mono";

const palette: Record<
  BrandVariant,
  { pin: string; frame: string; inner: string; hole: string; ring: string; text: string; sub: string }
> = {
  light: {
    pin: "#8FB0D9",
    frame: "#0E1B2E",
    inner: "#F7FAFF",
    hole: "#0E1B2E",
    ring: "#8FB0D9",
    text: "#F7FAFF",
    sub: "#B8C2DD",
  },
  dark: {
    pin: "#1C3358",
    frame: "#0E1B2E",
    inner: "#8FB0D9",
    hole: "#0E1B2E",
    ring: "#1C3358",
    text: "#101A28",
    sub: "#586577",
  },
  orange: {
    pin: "#05081F",
    frame: "#1C3358",
    inner: "#05081F",
    hole: "#1C3358",
    ring: "#05081F",
    text: "#05081F",
    sub: "#070C2C",
  },
  mono: {
    pin: "#F7FAFF",
    frame: "#070C2C",
    inner: "#F7FAFF",
    hole: "#070C2C",
    ring: "#F7FAFF",
    text: "#F7FAFF",
    sub: "#B8C2DD",
  },
};

export function BrandMark({
  size = 42,
  variant = "light",
  className,
}: {
  size?: number;
  variant?: BrandVariant;
  className?: string;
}) {
  const c = palette[variant];
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label="Acadience logo mark"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <ellipse
        cx="32"
        cy="58.5"
        rx="18"
        ry="4"
        fill="none"
        stroke={c.ring}
        strokeWidth="2.5"
        strokeDasharray="4 3"
      />
      <path d="M32 56C32 56 10 40 10 26a22 22 0 0 1 44 0c0 14-22 30-22 30z" fill={c.pin} />
      <rect x="21" y="15" width="22" height="22" rx="3" fill={c.frame} />
      <rect x="26" y="20" width="12" height="12" rx="1.5" fill={c.inner} />
      <rect x="29.5" y="23.5" width="5" height="5" fill={c.hole} />
    </svg>
  );
}

export function Logo({
  variant = "light",
  size = 34,
  showTagline = false,
  stacked = false,
  className,
}: {
  variant?: BrandVariant;
  size?: number;
  showTagline?: boolean;
  stacked?: boolean;
  className?: string;
}) {
  const c = palette[variant];
  return (
    <div
      className={className}
      style={{
        display: "flex",
        flexDirection: stacked ? "column" : "row",
        alignItems: stacked ? "flex-start" : "center",
        gap: stacked ? 8 : Math.max(8, size * 0.36),
      }}
    >
      <BrandMark size={size} variant={variant} />
      <div>
        <div
          style={{
            color: c.text,
            fontFamily: "var(--font-sans)",
            fontWeight: 750,
            fontSize: Math.max(14, size * 0.44),
            letterSpacing: "0.14em",
            lineHeight: 1,
          }}
        >
          ACADIENCE
        </div>
        {showTagline && (
          <div
            style={{
              color: c.sub,
              fontFamily: "var(--font-sans)",
              fontSize: Math.max(8, size * 0.22),
              letterSpacing: "0.015em",
              marginTop: 5,
            }}
          >
            Attendance, intelligently verified.
          </div>
        )}
      </div>
    </div>
  );
}

export function BrandGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 21s-7-5.9-7-11a7 7 0 0 1 14 0c0 5.1-7 11-7 11z" fill="#1C3358" />
      <rect x="8.5" y="6.5" width="7" height="7" rx="1.2" fill="#070C2C" />
      <rect x="10.3" y="8.3" width="3.4" height="3.4" rx=".4" fill="#1C3358" />
    </svg>
  );
}
