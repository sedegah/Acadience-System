import { useEffect, useMemo, useRef, useState } from "react";

export interface DepartmentOption {
  id: number;
  name: string;
  code: string;
}

interface DepartmentPickerProps {
  id: string;
  departments: DepartmentOption[];
  value: string;
  onChange: (departmentId: string) => void;
  disabled?: boolean;
  placeholder?: string;
  required?: boolean;
}

export function DepartmentPicker({
  id,
  departments,
  value,
  onChange,
  disabled = false,
  placeholder = "Search department or code...",
  required = false,
}: DepartmentPickerProps) {
  const selected = useMemo(
    () => departments.find((item) => String(item.id) === String(value)) || null,
    [departments, value],
  );
  const [query, setQuery] = useState(selected ? selected.name : "");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery(selected ? selected.name : "");
    }
  }, [selected, open]);

  useEffect(() => {
    const onOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery(selected ? selected.name : "");
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [selected]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && q === selected.name.toLowerCase())) {
      return departments;
    }
    return departments
      .map((item) => {
        const name = item.name.toLowerCase();
        const code = (item.code || "").toLowerCase();
        let score = 0;
        if (code === q || name === q) score = 100;
        else if (code.startsWith(q) || name.startsWith(q)) score = 80;
        else if (name.includes(q) || code.includes(q)) score = 50;
        else {
          const words = q.split(/\s+/).filter(Boolean);
          if (words.length > 1 && words.every((w) => name.includes(w) || code.includes(w))) {
            score = 40;
          }
        }
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
      .map((entry) => entry.item);
  }, [departments, query, selected]);

  const pick = (item: DepartmentOption) => {
    onChange(String(item.id));
    setQuery(item.name);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="inst-picker">
      <div className="inst-picker__input-wrap">
        {selected && !open && (
          <span className="dept-picker__code">{selected.code}</span>
        )}
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled}
          className={`input ${selected && !open ? "has-dept-code" : ""}`}
          placeholder={disabled ? "Select an institution first..." : placeholder}
          value={disabled ? "" : query}
          required={required}
          onFocus={() => {
            if (disabled) return;
            setOpen(true);
            setHighlight(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onKeyDown={(event) => {
            if (disabled) return;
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
              setQuery(selected ? selected.name : "");
            }
          }}
        />
        {query && open && !disabled && (
          <button
            type="button"
            className="inst-picker__clear"
            aria-label="Clear department search"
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

      {open && !disabled && (
        <div className="inst-picker__list" role="listbox">
          {matches.length ? (
            matches.map((item, idx) => (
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
                <span className="dept-picker__pill">{item.code}</span>
                <span className="dept-picker__name">{item.name}</span>
              </button>
            ))
          ) : (
            <div className="inst-picker__empty">No matching department found at this institution.</div>
          )}
        </div>
      )}
    </div>
  );
}
