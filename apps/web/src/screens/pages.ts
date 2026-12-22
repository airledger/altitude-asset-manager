// Every page of the app, by the first part of its address (#/<page>): the tab it sits under and who can open it.
// Row-level security is what protects the data; this only keeps people off pages that would be empty for them.
import type { IconName } from "../icons";

export interface TabInfo {
  label: string;
  icon: IconName;
}

/** The menu, in order. Home's address is "#/". */
export const TABS = {
  "": { label: "Home", icon: "home" },
  clients: { label: "Clients", icon: "clients" },
  jobs: { label: "Jobs", icon: "jobs" },
  labels: { label: "Asset labels", icon: "sticker" },
  invoices: { label: "Invoices", icon: "report" },
  business: { label: "Business", icon: "business" },
} satisfies Record<string, TabInfo>;
export type Tab = keyof typeof TABS;

/** A subcontractor only has their jobs, their diary and their account. */
export const SUB_TABS = {
  jobs: { label: "Your jobs", icon: "jobs" },
  schedule: { label: "Diary", icon: "calendar" },
  account: { label: "Your account", icon: "team" },
} satisfies Record<string, TabInfo>;

export interface PageInfo {
  tab: Tab;
  /** Subcontractors can open it. */
  sub?: true;
  /** Only owners can open it; this is what anyone else is told. */
  owners?: string;
}

const PRICES = "Prices and invoices are only shown to the business's owners.";

export const PAGES: ReadonlyMap<string, PageInfo> = new Map<string, PageInfo>([
  ["", { tab: "" }],
  ["clients", { tab: "clients" }],
  ["client", { tab: "clients" }],
  ["system", { tab: "clients", sub: true }],
  ["register", { tab: "clients" }],
  ["import", { tab: "clients", owners: "Only the business's owners can import." }],
  ["jobs", { tab: "jobs", sub: true }],
  ["job", { tab: "jobs", sub: true }],
  ["schedule", { tab: "jobs", sub: true }],
  ["orders", { tab: "jobs" }],
  ["reports", { tab: "jobs" }],
  ["refrigerant", { tab: "jobs" }],
  ["timesheets", { tab: "jobs", owners: "Timesheets are only shown to the business's owners." }],
  ["labels", { tab: "labels" }],
  ["stickers", { tab: "labels" }],
  ["u", { tab: "labels", sub: true }],
  ["invoices", { tab: "invoices", owners: PRICES }],
  ["invoice", { tab: "invoices", owners: PRICES }],
  ["pricing", { tab: "invoices", owners: PRICES }],
  ["business", { tab: "business" }],
  ["team", { tab: "business" }],
  ["materials", { tab: "business" }],
  ["account", { tab: "business", sub: true }],
  ["forms", { tab: "business", owners: "Only the business's owners can set up forms." }],
  [
    "subcontractors",
    { tab: "business", owners: "Only the business's owners can see subcontractors' charges." },
  ],
  ["plan", { tab: "business", owners: "Only the business's owners can see the plan and billing." }],
  ["platform", { tab: "business" }],
  ["reminders", { tab: "" }],
]);
