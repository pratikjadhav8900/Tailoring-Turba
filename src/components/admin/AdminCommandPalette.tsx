"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, ExternalLink, Plus, Search } from "lucide-react";
import { ADMIN_NAV_ITEMS, type AdminNavItem } from "./adminNav";
import styles from "./AdminCommandPalette.module.css";

const OPEN_EVENT = "tt-admin:open-palette";

/** Opens the palette from anywhere (sidebar button, mobile header, etc.). */
export function openAdminCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

interface Command {
  id: string;
  label: string;
  desc: string;
  href: string;
  icon: AdminNavItem["icon"];
  section: "Go to" | "Actions";
}

const COMMANDS: Command[] = [
  ...ADMIN_NAV_ITEMS.map((item) => ({
    id: item.href,
    label: item.label,
    desc: item.desc,
    href: item.href,
    icon: item.icon,
    section: "Go to" as const,
  })),
  { id: "new-product", label: "Add product", desc: "Create a new catalogue item", href: "/admin/products", icon: Plus, section: "Actions" },
  { id: "store", label: "View store", desc: "Open the storefront", href: "/", icon: ExternalLink, section: "Actions" },
];

export default function AdminCommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setIndex(0);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMANDS;
    return COMMANDS.filter((c) => `${c.label} ${c.desc}`.toLowerCase().includes(q));
  }, [query]);

  useEffect(() => setIndex(0), [query]);

  const run = (cmd: Command | undefined) => {
    if (!cmd) return;
    close();
    router.push(cmd.href);
  };

  if (!open) return null;

  let lastSection: string | null = null;

  return (
    <div className={styles.backdrop} onMouseDown={close}>
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label="Search admin"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={styles.inputRow}>
          <Search size={17} className={styles.inputIcon} aria-hidden="true" />
          <input
            ref={inputRef}
            className={styles.input}
            placeholder="Jump to a page or action…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(results[index]);
              } else if (e.key === "Escape") {
                close();
              }
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="admin-palette-list"
            aria-activedescendant={results[index] ? `cmd-${results[index].id}` : undefined}
          />
          <kbd className={styles.esc}>Esc</kbd>
        </div>

        <ul className={styles.list} id="admin-palette-list" role="listbox">
          {results.length === 0 && <li className={styles.empty}>No matches for “{query}”</li>}
          {results.map((cmd, i) => {
            const showSection = cmd.section !== lastSection;
            lastSection = cmd.section;
            const Icon = cmd.icon;
            return (
              <li key={cmd.id} role="presentation">
                {showSection && <div className={styles.section}>{cmd.section}</div>}
                <div
                  id={`cmd-${cmd.id}`}
                  role="option"
                  aria-selected={i === index}
                  className={`${styles.option} ${i === index ? styles.optionActive : ""}`}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => run(cmd)}
                >
                  <span className={styles.optionIcon}>
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span className={styles.optionText}>
                    <span className={styles.optionLabel}>{cmd.label}</span>
                    <span className={styles.optionDesc}>{cmd.desc}</span>
                  </span>
                  {i === index && <CornerDownLeft size={14} className={styles.enter} aria-hidden="true" />}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
