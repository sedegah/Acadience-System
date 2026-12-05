import type { CSSProperties } from "react";

type MapMode = "venue" | "inside" | "weak" | "outside" | "none";

function Pin({
  color = "var(--orange)",
  size = 34,
  label,
  className,
  style,
}: {
  color?: string;
  size?: number;
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={className} style={{ position: "absolute", ...style }}>
      <svg width={size} height={size} viewBox="0 0 32 40" style={{ filter: "drop-shadow(0 4px 6px rgba(0,0,0,.28))" }}>
        <path d="M16 39S2 26.5 2 15.5a14 14 0 0 1 28 0C30 26.5 16 39 16 39z" fill={color} />
        <circle cx="16" cy="15.5" r="5.2" fill="var(--dark)" />
        <circle cx="16" cy="15.5" r="2" fill={color} />
      </svg>
      {label && <span className="pin-label">{label}</span>}
    </div>
  );
}

export function GeofenceMap({
  venueName,
  building,
  radiusM = 50,
  distanceM,
  mode = "venue",
  studentName = "You",
  className = "",
  showMeta = true,
}: {
  venueName: string;
  building?: string;
  radiusM?: number;
  distanceM?: number | null;
  mode?: MapMode;
  studentName?: string;
  className?: string;
  showMeta?: boolean;
}) {
  const positions: Record<MapMode, { left: string; top: string }> = {
    venue: { left: "50%", top: "50%" },
    inside: { left: "56%", top: "56%" },
    weak: { left: "63%", top: "42%" },
    outside: { left: "82%", top: "19%" },
    none: { left: "50%", top: "50%" },
  };
  const position = positions[mode];
  const studentColor = mode === "outside" ? "var(--danger)" : mode === "weak" ? "var(--flag)" : "var(--ink)";
  return (
    <div className={`map-frame ${className}`}>
      {showMeta && (
        <div className="map-meta">
          <b>{venueName}</b>
          {building && <span>{building}</span>}
          <span style={{ display: "block", marginTop: 2 }}>{radiusM} m geofence</span>
        </div>
      )}
      <div className="geo-map">
        <div className="geo-map__grid" />
        <div className="geo-map__road geo-map__road--a" />
        <div className="geo-map__road geo-map__road--b" />
        <div className="geo-map__road geo-map__road--c" />
        <div className="geo-map__block geo-map__block--a" />
        <div className="geo-map__block geo-map__block--b" />
        <div className="geo-map__block geo-map__block--c" />
        <div className="geo-map__fence">
          <span className="geo-map__fence-label">{radiusM} m</span>
        </div>
        <Pin color="var(--orange)" size={34} style={{ left: "50%", top: "50%", transform: "translate(-50%, -72%)", zIndex: 3 }} label="Venue" />
        {mode !== "venue" && mode !== "none" && (
          <Pin
            color={studentColor}
            size={28}
            style={{
              left: position.left,
              top: position.top,
              transform: "translate(-50%, -70%)",
              zIndex: 4,
            }}
            label={studentName.split(" ")[0]}
          />
        )}
        <div className="geo-map__compass">N</div>
        <div className="geo-map__scale">{distanceM == null ? "20 m" : `${distanceM} m from centre`}</div>
      </div>
    </div>
  );
}

export function MiniMap({
  mode = "venue",
  radiusM = 50,
}: {
  mode?: MapMode;
  radiusM?: number;
}) {
  return (
    <div className="geo-map" style={{ minHeight: 175 }}>
      <div className="geo-map__grid" />
      <div className="geo-map__road geo-map__road--a" />
      <div className="geo-map__road geo-map__road--b" />
      <div className="geo-map__fence" style={{ width: 120, height: 120 }}>
        <span className="geo-map__fence-label">{radiusM} m</span>
      </div>
      <Pin color="var(--orange)" size={28} style={{ left: "50%", top: "50%", transform: "translate(-50%, -70%)", zIndex: 3 }} />
      {mode !== "venue" && (
        <Pin
          color={mode === "outside" ? "var(--danger)" : "var(--ink)"}
          size={22}
          style={{
            left: mode === "outside" ? "79%" : "57%",
            top: mode === "outside" ? "22%" : "58%",
            transform: "translate(-50%, -70%)",
            zIndex: 4,
          }}
        />
      )}
      <div className="geo-map__compass">N</div>
    </div>
  );
}

