/** Báo sai thông tin quán, báo cáo đánh giá và người dùng, chặn. */
import { call } from "./account.ts";
import type { PersonRef } from "./people.ts";

export type ReportKind = "place" | "review" | "person";
export type Reasons = Record<ReportKind, Record<string, string>>;

const PATHS: Record<ReportKind, (id: string) => string> = {
  place: (id) => `/places/${id}/reports`,
  review: (id) => `/reviews/${id}/report`,
  person: (id) => `/people/${id}/report`,
};

export const reportReasons = () => call<Reasons>("/report-reasons");
export const report = (kind: ReportKind, id: string, reason: string, note: string) =>
  call<{ ok: boolean }>(PATHS[kind](encodeURIComponent(id)), "POST", { reason, note });
export const blockedPeople = () => call<PersonRef[]>("/blocks");
export const block = (id: string, on: boolean) => call<void>(`/people/${encodeURIComponent(id)}/block`, on ? "PUT" : "DELETE");
