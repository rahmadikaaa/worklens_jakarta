// Navigation registry: the single source for sidebar, routes and placeholder pages.
// Content follows docs/design/UI_UX_BLUEPRINT.md sections 3 and 4.

export type Kind = "demo" | "simulated" | "not_implemented" | "concept_preview" | "prototype" | "functional";
/** mock = synthetic placeholder data. local_real = original source values served from this machine only. */
/** live = a working page that talks to the local WorkLens import service. live_write = a live page whose actions save to the database at once. */
export type DataMode = "mock" | "local_real" | "live" | "live_read" | "live_derived" | "live_write" | "live_assessment";
export type IconName =
  | "grid" | "table" | "briefcase" | "flow" | "clipboard" | "target" | "trend" | "shield"
  | "alert" | "filetime" | "database" | "check" | "layers" | "diff" | "clock" | "sliders"
  | "user" | "bell" | "help" | "search" | "menu" | "chevronLeft" | "close" | "info";

export type NavGroup =
  | "Workspace"
  | "Assessment & Intelligence"
  | "Governance"
  | "Data Management"
  | "Administration";

export interface NavItem {
  slug: string; // "" is the home route
  label: string;
  group: NavGroup;
  icon: IconName;
  kind: Kind;
  /** UI iteration that builds the full page. 1 = built in U1. null = no plan. */
  iteration: 1 | 2 | 3 | 4 | null;
  /** True when the page has its own implementation. Pages without it render a labeled placeholder. */
  built?: boolean;
  /** Defaults to "mock". Selects the banner text. */
  dataMode?: DataMode;
  summary: string;
  planned: string[];
}

export const NAV_GROUPS: NavGroup[] = [
  "Workspace",
  "Assessment & Intelligence",
  "Governance",
  "Data Management",
  "Administration",
];

export const NAV: NavItem[] = [
  {
    slug: "", label: "Overview", group: "Workspace", icon: "grid", kind: "functional", iteration: 1, built: true, dataMode: "live_derived",
    summary: "Workload and automation intelligence, calculated from the records in the WorkLens database.",
    planned: ["Global filters", "KPI cards", "Estimated vs realized savings", "Improvement category and notes", "Workload by division, department and application", "Activity type, tools, phase and Team QC", "High-impact activities", "Data quality summary"],
  },
  {
    slug: "activity-explorer", label: "Activity Explorer", group: "Workspace", icon: "table", kind: "functional", iteration: 2, built: true, dataMode: "live_read",
    summary: "Browse the stored Activities, read-only. Search, filter and sort the list, open an Activity to see its stored values and where it came from in the source workbook. No eligibility, assessment or recommendation is shown.",
    planned: ["Read-only Activity list with paging", "Search over five fields", "Filters with counts", "Activity detail with every stored value", "Source provenance (workbook, sheet, row)"],
  },
  {
    slug: "automation-portfolio", label: "Automation Portfolio", group: "Workspace", icon: "briefcase", kind: "concept_preview", iteration: 2,
    summary: "View and manage the set of automation candidates.",
    planned: ["Portfolio totals", "Candidate and priority distribution", "Portfolio by department", "Portfolio table", "Duplicate candidates", "Item detail"],
  },
  {
    slug: "lifecycle-pipeline", label: "To Be Automated", group: "Workspace", icon: "flow", kind: "functional", iteration: 2, built: true, dataMode: "live_read",
    summary: "Browse the stored Activities marked To Be Automated, read-only. Switch between a List and a Board grouped by Type Activity. No calculation and no write action.",
    planned: ["Read-only List of To Be Automated Activities", "Board grouped by Type Activity", "Count per column with show more", "Workflow marker on Activities that have one"],
  },
  {
    slug: "workflows", label: "Workflows", group: "Workspace", icon: "clipboard", kind: "functional", iteration: null, built: true, dataMode: "live_write",
    summary: "Create a Workflow for an eligible Activity, follow its Stage and Status, and see its History.",
    planned: ["Workflow registry with search and filters", "Workflow detail", "Create from an eligible Activity", "Change Stage and Status", "Append-only History"],
  },
  {
    slug: "assessment", label: "Assessment", group: "Assessment & Intelligence", icon: "clipboard", kind: "functional", iteration: null, built: true, dataMode: "live_assessment",
    summary: "Activities that require an automation assessment. Start, continue or review each one. No score or formula is used.",
    planned: ["Assessment List with search, filters, sorting and paging", "Start, continue and review an assessment", "Assessment Detail with notes"],
  },
  {
    slug: "prioritization", label: "Prioritization", group: "Assessment & Intelligence", icon: "target", kind: "concept_preview", iteration: 3,
    summary: "Support decisions on what to prioritize. No scoring criteria are approved.",
    planned: ["Priority overview", "Candidate ranking", "Value vs Complexity scatter", "Department filter", "Priority explanation", "Decision history"],
  },
  {
    slug: "benefits-performance", label: "Benefits & Performance", group: "Assessment & Intelligence", icon: "trend", kind: "concept_preview", iteration: 3,
    summary: "Measure benefit. Estimated, measured and finance-validated values stay separate.",
    planned: ["Estimated vs actual", "Workload reduction", "Time saved", "Cost benefit", "ROI", "By department", "Trend"],
  },
  {
    slug: "governance-controls", label: "Governance & Controls", group: "Governance", icon: "shield", kind: "concept_preview", iteration: 4,
    summary: "Monitor application of CoE controls.",
    planned: ["Control overview", "Policy registry", "Approval status", "Compliance indicators", "Control evidence", "Exceptions", "Review schedule"],
  },
  {
    slug: "risk-register", label: "Risk Register", group: "Governance", icon: "alert", kind: "concept_preview", iteration: 4,
    summary: "Monitor portfolio and automation risk.",
    planned: ["Risk overview", "Risk matrix", "Risk register", "Risk owner", "Mitigation plan", "Review status"],
  },
  {
    slug: "audit-trail", label: "Audit Trail", group: "Governance", icon: "filetime", kind: "concept_preview", iteration: 4,
    summary: "Read-only trail of changes and decisions.",
    planned: ["Actor", "Action", "Entity", "Timestamp", "Before / After", "Related decision", "Evidence reference"],
  },
  {
    slug: "data-sources", label: "Data Sources", group: "Data Management", icon: "database", kind: "functional", iteration: null, built: true, dataMode: "live",
    summary: "Upload an Excel workbook, validate it, preview the impact and import it into the WorkLens database.",
    planned: ["Excel upload", "Worksheet selection", "Pre-import validation", "Import preview", "Explicit confirmation", "Import result"],
  },
  {
    slug: "source-data", label: "Source Data", group: "Data Management", icon: "table", kind: "functional", iteration: null, built: true, dataMode: "live_read",
    summary: "Read-only view of the records stored in the WorkLens database.",
    planned: ["Total records from the database", "All stored columns", "Search and column filters", "Sorting", "Pagination", "Record detail"],
  },
  {
    slug: "data-quality", label: "Data Quality", group: "Data Management", icon: "check", kind: "concept_preview", iteration: 4,
    summary: "Quality and consistency of data. Mock values, not verified counts.",
    planned: ["Record totals", "Valid and invalid", "Missing values", "Duplicates", "Validation findings", "Issue table", "Source-to-normalized reconciliation"],
  },
  {
    slug: "enrichment", label: "Enrichment", group: "Data Management", icon: "layers", kind: "concept_preview", iteration: 4,
    summary: "Enrichment results and derived attributes. Source, normalized and derived data stay apart.",
    planned: ["Enrichment coverage", "Enriched records", "Attribute coverage", "Derived fields", "Enrichment status", "Record detail"],
  },
  {
    slug: "change-detection", label: "Change Detection", group: "Data Management", icon: "diff", kind: "concept_preview", iteration: 4,
    summary: "Changes between imports or datasets. Cross-version comparison is a deferred capability.",
    planned: ["Added records", "Updated records", "Removed records", "Change summary", "Field-level comparison", "Record detail"],
  },
  {
    slug: "processing-history", label: "Processing History", group: "Data Management", icon: "clock", kind: "concept_preview", iteration: 4,
    summary: "Data processing runs.",
    planned: ["Run ID", "Process type", "Source", "Records processed", "Started at", "Duration", "Status", "Error details", "Processing logs"],
  },
  {
    slug: "settings", label: "Settings", group: "Administration", icon: "sliders", kind: "not_implemented", iteration: null,
    summary: "Application settings. Not implemented.",
    planned: ["No design approved yet"],
  },
  {
    slug: "user-access", label: "User & Access Management", group: "Administration", icon: "user", kind: "not_implemented", iteration: null,
    summary: "Users and roles. Roles are an unresolved decision (Q-R12). Not implemented.",
    planned: ["No design approved yet"],
  },
];

/** Sidebar presentation. Pages, routes and NAV stay unchanged; this only groups them for the sidebar. */
export interface SidebarSection {
  title: string;
  icon: IconName;
  /** Always open and not collapsible (Dashboard). */
  fixed?: boolean;
  /** Rendered after a spacer so it sits at the bottom of the sidebar. */
  bottom?: boolean;
  items: { slug: string; /** Overrides the NAV label in the sidebar only. */ label?: string }[];
}

export const SIDEBAR: SidebarSection[] = [
  { title: "Dashboard", icon: "grid", fixed: true, items: [{ slug: "" }] },
  { title: "Automation", icon: "briefcase", items: [{ slug: "activity-explorer" }, { slug: "automation-portfolio" }, { slug: "lifecycle-pipeline" }] },
  { title: "Insights", icon: "trend", items: [{ slug: "assessment" }, { slug: "prioritization" }, { slug: "benefits-performance" }] },
  { title: "Governance", icon: "shield", items: [{ slug: "governance-controls" }, { slug: "risk-register" }, { slug: "audit-trail" }] },
  {
    title: "Data", icon: "database",
    items: [{ slug: "data-sources" }, { slug: "source-data" }, { slug: "data-quality" }, { slug: "enrichment" }, { slug: "change-detection" }, { slug: "processing-history" }],
  },
  { title: "Settings", icon: "sliders", bottom: true, items: [{ slug: "user-access" }, { slug: "settings", label: "System Settings" }] },
];

/** The sidebar section that contains the page, if any. */
export function sectionForSlug(slug: string): SidebarSection | undefined {
  return SIDEBAR.find((s) => s.items.some((i) => i.slug === slug));
}

export function hrefFor(item: NavItem): string {
  return item.slug === "" ? "/" : `/${item.slug}/`;
}

export function findBySlug(slug: string): NavItem | undefined {
  return NAV.find((n) => n.slug === slug);
}

/** Normalizes a pathname from the router to a slug ("" for home). */
export function slugFromPath(pathname: string): string {
  return pathname.replace(/^\/+|\/+$/g, "");
}

export function isPlaceholder(item: NavItem): boolean {
  return item.built !== true;
}
