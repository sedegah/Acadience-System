import { useEffect, useMemo, useRef, useState } from "react";

export interface InstitutionOption {
  id: number;
  name: string;
  shortName: string;
  domain?: string;
  logoUrl?: string | null;
}

interface InstitutionPickerProps {
  id: string;
  institutions: InstitutionOption[];
  value: string;
  onChange: (universityId: string) => void;
  placeholder?: string;
  required?: boolean;
}

export function InstitutionPicker({
  id,
  institutions,
  value,
  onChange,
  placeholder = "Type your university name or acronym...",
  required = false,
}: InstitutionPickerProps) {
  const selected = useMemo(
    () => institutions.find((item) => String(item.id) === String(value)) || null,
    [institutions, value],
  );
  const [query, setQuery] = useState(selected?.name || "");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery(selected?.name || "");
    }
  }, [selected?.name, open]);

  useEffect(() => {
    const onOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery(selected?.name || "");
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [selected?.name]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && q === selected.name.toLowerCase())) {
      return institutions;
    }
    return institutions
      .map((item) => {
        const name = item.name.toLowerCase();
        const short = (item.shortName || "").toLowerCase();
        const domain = (item.domain || "").toLowerCase();
        let score = 0;
        if (short === q || name === q) score = 100;
        else if (short.startsWith(q) || name.startsWith(q)) score = 80;
        else if (name.includes(q) || short.includes(q) || domain.includes(q)) score = 50;
        else {
          // Match initials or fuzzy word starts (e.g. "env" -> "University of Environment...")
          const words = q.split(/\s+/).filter(Boolean);
          if (words.length > 1 && words.every((w) => name.includes(w) || short.includes(w))) {
            score = 40;
          }
        }
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
      .map((entry) => entry.item);
  }, [institutions, query, selected]);

  const pick = (item: InstitutionOption) => {
    onChange(String(item.id));
    setQuery(item.name);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="inst-picker">
      <div className="inst-picker__input-wrap">
        {selected && (
          <span className="inst-picker__logo">
            {selected.logoUrl ? <img src={selected.logoUrl} alt="" /> : selected.shortName}
          </span>
        )}
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          className={`input ${selected ? "has-logo" : ""}`}
          placeholder={placeholder}
          value={query}
          required={required}
          onFocus={() => {
            setOpen(true);
            setHighlight(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onKeyDown={(event) => {
            if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              setOpen(true);
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setHighlight((h) => Math.min(Math.max(0, matches.length - 1), h + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlight((h) => Math.max(0, h - 1));
            } else if (event.key === "Enter" && open && matches[highlight]) {
              event.preventDefault();
              pick(matches[highlight]);
            } else if (event.key === "Escape") {
              setOpen(false);
              setQuery(selected?.name || "");
            }
          }}
        />
        {query && open && (
          <button
            type="button"
            className="inst-picker__clear"
            aria-label="Clear search"
            onMouseDown={(event) => {
              event.preventDefault();
              setQuery("");
              setHighlight(0);
            }}
          >
            ×
          </button>
        )}
      </div>

      {open && (
        <div className="inst-picker__list" role="listbox">
          {matches.length ? (
            matches.slice(0, 12).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={String(item.id) === String(value)}
                className={`inst-picker__opt ${idx === highlight ? "is-hl" : ""} ${String(item.id) === String(value) ? "is-selected" : ""}`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(item);
                }}
                onMouseEnter={() => setHighlight(idx)}
              >
                <span className="inst-picker__opt-logo">
                  {item.logoUrl ? <img src={item.logoUrl} alt="" /> : item.shortName}
                </span>
                <span className="inst-picker__opt-text">
                  <b>{item.name}</b>
                  <small>{item.shortName}{item.domain ? ` · ${item.domain}` : ""}</small>
                </span>
              </button>
            ))
          ) : (
            <div className="inst-picker__empty">No matching university found. Try another spelling or acronym.</div>
          )}
        </div>
      )}
    </div>
  );
}
