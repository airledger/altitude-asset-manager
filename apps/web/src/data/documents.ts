// Documents kept with an install, and engineers' RAMS sign-offs.
import type { Db, Row } from "../supabase";
import { isNetworkError, keepDocument, savedDocument } from "../offline";
import { changed, fail, one, rows } from "../db";

/** A document uploaded against an install, and optionally one of its units. */
/**
 * `job_id`: A risk assessment for one job only (others are for every job at the install).
 */
export type DocumentRow = Pick<
  Row<"documents">,
  "id" | "system_id" | "unit_id" | "job_id" | "kind" | "name" | "file_id" | "created_at"
>;

/** A label for every kind the database allows (documents.kind). */
export const DOCUMENT_KINDS: Record<DocumentRow["kind"], string> = {
  warranty: "Warranty",
  rams: "Risk assessment (RAMS)",
  insurance: "Insurance",
  certificate: "Certificate",
  other: "Other",
};

/** Someone saying they've read a risk assessment before starting a job. */
export type RamsSignoff = {
  document_id: string;
  job_id: string;
  user_id: string;
  name: string;
  signed_at: string;
};

/** A job's risk assessments (the install's and the job's own), each with who has signed it for this job. */
export type JobRams = {
  doc: DocumentRow;
  signed: RamsSignoff[];
};

const safeName = (name: string) =>
  name
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-80) || "document";

export function documentsApi(sb: Db, orgId: string) {
  return {
    async documents(systemId: string): Promise<DocumentRow[]> {
      return rows(
        await sb
          .from("documents")
          .select("id, system_id, unit_id, job_id, kind, name, file_id, created_at")
          .eq("system_id", systemId)
          .order("created_at", { ascending: false }),
      );
    },
    /** Uploads a document (PDF or photo) into the business's folder and files it against the install. */
    async uploadDocument(
      systemId: string,
      unitId: string | null,
      file: File,
      kind: DocumentRow["kind"] = "warranty",
      jobId: string | null = null,
    ): Promise<void> {
      if (file.size > 20 * 1024 * 1024) throw new Error("That file is over 20 MB. Try a smaller scan.");
      const path = `${orgId}/docs/${crypto.randomUUID()}-${safeName(file.name)}`;
      const up = await sb.storage
        .from("photos")
        .upload(path, file, { contentType: file.type || "application/octet-stream" });
      fail(up.error);
      const f = await sb
        .from("files")
        .insert({
          org_id: orgId,
          bucket: "photos",
          path,
          kind: "document",
          content_type: file.type,
          size_bytes: file.size,
        })
        .select("id")
        .single();
      fail(f.error);
      const { error } = await sb.from("documents").insert({
        org_id: orgId,
        system_id: systemId,
        unit_id: unitId,
        job_id: jobId,
        kind,
        name: file.name.trim() || "Document",
        file_id: one(f).id,
      });
      fail(error);
    },
    async jobRams(jobId: string, systemId: string): Promise<JobRams[]> {
      const [docs, signed] = await Promise.all([
        sb
          .from("documents")
          .select("id, system_id, unit_id, job_id, kind, name, file_id, created_at")
          .eq("system_id", systemId)
          .eq("kind", "rams")
          .or(`job_id.is.null,job_id.eq.${jobId}`)
          .order("created_at"),
        sb
          .from("document_signoffs")
          .select("document_id, job_id, user_id, name, signed_at")
          .eq("job_id", jobId)
          .order("signed_at"),
      ]);
      fail(docs.error);
      fail(signed.error);
      const all = signed.data ?? [];
      return (docs.data ?? []).map((doc) => ({
        doc,
        signed: all.filter((x) => x.document_id === doc.id),
      }));
    },
    /**
     * Signs a risk assessment for a job, as the signed-in person. at is when they signed, for a sign-off made
     * with no signal and sent later. Sending one that already arrived is fine.
     */
    async signRams(documentId: string, jobId: string, name: string, at?: string): Promise<void> {
      const { error } = await sb.from("document_signoffs").insert({
        org_id: orgId,
        document_id: documentId,
        job_id: jobId,
        name,
        ...(at ? { signed_at: at } : {}),
      });
      if (
        error &&
        at &&
        /duplicate key|23505/.test(`${error.message} ${(error as { code?: string }).code ?? ""}`)
      )
        return;
      fail(error);
    },
    /** A link to open a document for the next ten minutes, or the copy kept on the device with no signal. */
    async documentUrl(fileId: string): Promise<string> {
      try {
        const f = await sb.from("files").select("path").eq("id", fileId).single();
        fail(f.error);
        const { data, error } = await sb.storage.from("photos").createSignedUrl(one(f).path, 600);
        fail(error);
        return data?.signedUrl ?? "";
      } catch (e) {
        const saved = isNetworkError(e) ? await savedDocument(fileId) : null;
        if (!saved) throw e;
        return URL.createObjectURL(saved);
      }
    },
    /** Keeps copies of documents on the device so they open with no signal (a job's risk assessments). */
    async keepForOffline(fileIds: string[]): Promise<void> {
      for (const id of fileIds) await keepDocument(id, () => this.documentUrl(id)).catch(() => undefined);
    },
    /** Removes the document, its file record (which takes the document with it) and the stored file. */
    async deleteDocument(d: DocumentRow): Promise<void> {
      const f = await sb.from("files").select("path").eq("id", d.file_id).maybeSingle();
      fail(f.error);
      changed(await sb.from("files").delete().eq("id", d.file_id).eq("org_id", orgId).select("id"));
      const path = f.data?.path;
      if (path) await sb.storage.from("photos").remove([path]);
    },
  };
}
