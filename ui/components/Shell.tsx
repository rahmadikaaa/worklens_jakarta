"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { BANNER } from "@/lib/labels";
import { SIDEBAR, findBySlug, hrefFor, slugFromPath } from "@/lib/nav";
import { Icon } from "./Icon";
import { ConfirmDialog, Modal } from "./overlays";
import { KindBadge } from "./ui";

type Panel = "search" | "notifications" | "help" | "profile" | null;

const PANEL_TEXT: Record<Exclude<Panel, null | "profile">, { title: string; body: string }> = {
  search: { title: "Global search", body: "Global search is simulated. It does not search anything yet." },
  notifications: { title: "Notifications", body: "Notifications are simulated. There is no notification service." },
  help: { title: "Help", body: "Help is simulated. There is no help content yet." },
};

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // A sub-page such as /assessment/detail/ keeps its parent page (the first path segment) active.
  const active = slugFromPath(pathname).split("/")[0] ?? "";
  const banner = BANNER[findBySlug(active)?.dataMode ?? "mock"];
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [confirmOut, setConfirmOut] = useState(false);

  // Manual open/close choices. Without one, a section is open only when it holds the active page.
  // Choices reset on navigation so the new page's section opens.
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const toggleSection = (title: string, isOpen: boolean) => setManual((prev) => ({ ...prev, [title]: !isOpen }));

  useEffect(() => {
    setMobileOpen(false);
    setManual({});
  }, [pathname]);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    setPanel("search");
  };

  const toggleMenu = () => {
    if (window.matchMedia("(max-width: 899px)").matches) setMobileOpen((v) => !v);
    else setCollapsed((v) => !v);
  };

  return (
    <div className={`shell ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      <header className="topbar">
        <button
          type="button"
          className="icon-btn"
          aria-label="Toggle navigation"
          aria-expanded={mobileOpen || !collapsed}
          aria-controls="sidebar"
          onClick={toggleMenu}
        >
          <Icon name="menu" />
        </button>
        <Link href="/" className="brand" aria-label="WorkLens home">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
            <rect width="28" height="28" rx="7" fill="#142B4A" />
            <circle cx="13" cy="13" r="6" fill="none" stroke="#14B8A6" strokeWidth="2.4" />
            <path d="M17.5 17.5l5 5" stroke="#14B8A6" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <span>WorkLens</span>
        </Link>
        <form className="search" role="search" onSubmit={onSearch}>
          <Icon name="search" size={18} />
          <input type="search" aria-label="Global search (simulated)" placeholder="Search WorkLens" />
          <KindBadge kind="simulated" />
        </form>
        <div className="top-actions">
          <button type="button" className="icon-btn" aria-label="Notifications (simulated)" onClick={() => setPanel("notifications")}>
            <Icon name="bell" />
          </button>
          <button type="button" className="icon-btn" aria-label="Help (simulated)" onClick={() => setPanel("help")}>
            <Icon name="help" />
          </button>
          <button type="button" className="icon-btn" aria-label="User profile (simulated)" onClick={() => setPanel("profile")}>
            <Icon name="user" />
          </button>
        </div>
      </header>

      <nav id="sidebar" className="sidebar" aria-label="Main navigation">
        {SIDEBAR.map((section) => {
          const hasActive = section.items.some((i) => i.slug === active);
          const isOpen = section.fixed || (manual[section.title] ?? hasActive);
          const listId = `nav-section-${section.title.toLowerCase()}`;
          return (
            <div key={section.title} className={`nav-group ${section.bottom ? "nav-group-bottom" : ""} ${isOpen ? "is-open" : ""}`}>
              {section.fixed ? (
                <p className={`nav-group-title ${hasActive ? "is-active-parent" : ""}`}>{section.title}</p>
              ) : (
                <button
                  type="button"
                  className={`nav-parent ${hasActive ? "is-active-parent" : ""}`}
                  aria-expanded={isOpen}
                  aria-controls={listId}
                  title={section.title}
                  onClick={() => toggleSection(section.title, isOpen)}
                >
                  <Icon name={section.icon} />
                  <span className="nav-label">{section.title}</span>
                  <span className="nav-chevron" aria-hidden="true">
                    <Icon name="chevronLeft" size={16} />
                  </span>
                </button>
              )}
              <ul id={listId} className="nav-children" hidden={!isOpen}>
                {section.items.map((i) => {
                  const n = findBySlug(i.slug);
                  if (!n) return null;
                  const label = i.label ?? n.label;
                  const isActive = n.slug === active;
                  return (
                    <li key={n.slug || "home"}>
                      <Link
                        href={hrefFor(n)}
                        className={`nav-link ${section.fixed ? "" : "nav-child"} ${isActive ? "is-active" : ""}`}
                        aria-current={isActive ? "page" : undefined}
                        title={label}
                      >
                        <Icon name={n.icon} />
                        <span className="nav-label">{label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />

      <main id="main" className="main" tabIndex={-1}>
        <div className={`mock-banner ${banner === BANNER.local_real || banner === BANNER.live_read || banner === BANNER.live_derived ? "mock-banner-real" : banner === BANNER.live || banner === BANNER.live_write || banner === BANNER.live_assessment ? "mock-banner-live" : ""}`} role="note">
          <strong>{banner.title}</strong> {banner.text}
        </div>
        {children}
      </main>

      {panel && panel !== "profile" ? (
        <Modal open title={PANEL_TEXT[panel].title} onClose={() => setPanel(null)}>
          <p>{PANEL_TEXT[panel].body}</p>
          <p>
            <KindBadge kind="simulated" />
          </p>
        </Modal>
      ) : null}

      <Modal open={panel === "profile"} title="User profile" onClose={() => setPanel(null)}>
        <p>Mock user. Authentication and roles are not implemented.</p>
        <p>
          <KindBadge kind="not_implemented" />
        </p>
        <div className="actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPanel(null);
              setConfirmOut(true);
            }}
          >
            Sign out (simulated)
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOut}
        title="Sign out"
        message="This is a simulated sign out. Nothing changes."
        confirmLabel="Sign out"
        onConfirm={() => setConfirmOut(false)}
        onCancel={() => setConfirmOut(false)}
      />
    </div>
  );
}
