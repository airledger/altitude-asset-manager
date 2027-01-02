// What a report is made from.
import { isInstallType, type SystemInfo } from "@airledger/domain";
import { type UnitRow } from "../data/units";
import { type ClientRow, type SystemRow } from "../data/assets";
import { type Profile } from "../data/orgSettings";
import { type JobListRow, type JobRecord } from "../data/jobs";
import { type SignoffRow } from "../reports";

export type ReportPdfInput = {
  business: string;
  profile: Profile;
  client: ClientRow | null;
  system: SystemRow;
  units: UnitRow[];
  job: JobListRow;
  record: JobRecord;
  info: SystemInfo;
  signoff: Omit<
    SignoffRow,
    "job_id" | "engineer_signature_file_id" | "customer_signature_file_id" | "engineer_person_id"
  >;
  images: { logo: Blob | null; engineerSig: Blob | null; customerSig: Blob | null; photos: Blob[] };
  meta: { ref: string; rev: number; issuedAt: string; hash: string };
  /** Risk assessments for the job and who signed them on site. */
  rams?: { name: string; signed: { name: string; signed_at: string }[] }[];
  /** Completed forms: each question, its answer, and whether it's a fail to flag. */
  forms?: { name: string; rows: [string, string, boolean][] }[];
};

/** Installs get a commissioning report, everything else a service report. */
export const titleOf = (r: ReportPdfInput) =>
  isInstallType(r.job.type) ? "Installation & Commissioning Report" : "Service Report";
