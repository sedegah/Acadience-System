type BrandVariant = "light" | "dark" | "orange" | "mono";

export function BrandMark({
  size = 42,
  variant = "light",
  className,
}: {
  size?: number;
  variant?: BrandVariant;
  className?: string;
}) {
  const src = variant === "dark" ? "/brand/acadience-mark-navy.png" : "/brand/acadience-mark-white.png";
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      className={className}
      style={{ display: "block", objectFit: "contain", flexShrink: 0 }}
    />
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
  const onDark = variant !== "dark";
  const wordColor = onDark ? "#F5F8FF" : "#0E1B2E";
  const tagColor = onDark ? "#A9B8CB" : "#5B6B7C";
  return (
    <div
      className={className}
      style={{
        display: "flex",
        flexDirection: stacked ? "column" : "row",
        alignItems: stacked ? "flex-start" : "center",
        gap: stacked ? 8 : Math.max(8, size * 0.34),
      }}
    >
      <BrandMark size={size} variant={variant} />
      <div>
        <div
          className="brand-wordmark"
          style={{
            color: wordColor,
            fontFamily: "var(--font-sans)",
            fontWeight: 750,
            fontSize: Math.max(16, size * 0.5),
            letterSpacing: "-0.025em",
            lineHeight: 1,
          }}
        >
          Acadience
        </div>
        {showTagline && (
          <div
            className="brand-tagline"
            style={{
              color: tagColor,
              fontFamily: "var(--font-sans)",
              fontSize: Math.max(8, size * 0.2),
              letterSpacing: "0.01em",
              marginTop: 5,
              whiteSpace: "nowrap",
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
  return <BrandMark size={size} variant="dark" />;
}

