"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { listActions, listReports, resolveReport, type ReportAction, type ReportedItem, type ReportKind } from "@/lib/adminApi";
import { photoUrl } from "@/lib/reviews";

const KINDS: Record<ReportKind, string> = { place: "Quán", review: "Đánh giá", person: "Người dùng" };
const STATES: Record<string, string> = {
  open: "đang mở",
  closed_temp: "đã đóng tạm",
  closed_perm: "đã đóng hẳn",
  pending: "chờ duyệt",
  approved: "đang hiện",
  rejected: "đã gỡ",
  public: "hồ sơ công khai",
  private: "hồ sơ kín",
};
/** Việc làm kèm khi xử lý; câu hỏi lại chỉ cho việc khó lấy lại. */
const ACTIONS: Record<ReportKind, { action: ReportAction; label: string; confirm?: string }[]> = {
  place: [
    { action: "close_temp", label: "Đánh dấu đóng tạm" },
    { action: "close_perm", label: "Đánh dấu đóng hẳn" },
  ],
  review: [{ action: "remove_review", label: "Gỡ đánh giá", confirm: "Gỡ đánh giá sẽ xoá hẳn ảnh của nó. Tiếp tục?" }],
  person: [{ action: "make_private", label: "Chuyển hồ sơ về kín, tắt link danh sách" }],
};
const LOG: Record<string, string> = {
  review_approved: "Duyệt đánh giá",
  review_rejected: "Từ chối đánh giá",
  report_done: "Xử lý báo cáo",
  report_dismissed: "Bỏ qua báo cáo",
  place_create: "Thêm quán",
  place_edit: "Sửa quán",
  place_hidden: "Ẩn quán",
  team_on: "Đánh dấu đội khảo sát",
  team_off: "Bỏ nhãn đội khảo sát",
};
const BUTTON = "h-11 rounded-lg border border-neutral-300 px-4 text-sm disabled:opacity-50";

const message = (error: unknown) => (error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message);

export function ReportQueue({ token, onFind }: { token: string; onFind: (name: string) => void }) {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "reports"], queryFn: () => listReports(token), retry: false });
  const log = useQuery({ queryKey: ["admin", "actions"], queryFn: () => listActions(token), retry: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const resolve = async (item: ReportedItem, status: "done" | "dismissed", action?: ReportAction, ask?: string) => {
    if (ask && !confirm(ask)) return;
    setBusy(item.target_id);
    setError(null);
    try {
      await resolveReport(token, item, status, action);
    } catch (cause) {
      setError(message(cause));
    } finally {
      void client.invalidateQueries({ queryKey: ["admin"] });
      setBusy(null);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-2xl space-y-4">
        <p className="text-sm text-neutral-500">
          {list.data ? `${list.data.total} mục đang chờ, nhiều người báo đứng trước. Không có gì tự ẩn: bạn quyết từng mục.` : ""}
        </p>
        {(error || list.isError) && (
          <p role="alert" className="text-sm text-red-700">
            {error ?? message(list.error)}
          </p>
        )}
        {list.isPending && <p className="text-sm text-neutral-500">Đang tải…</p>}
        {list.data?.items.length === 0 && <p className="text-sm text-neutral-500">Không có báo cáo nào đang chờ.</p>}
        {list.data?.items.map((item) => (
          <article key={item.target_id} className="space-y-2 rounded-lg border border-neutral-200 p-3">
            <h2 className="font-semibold break-words">
              {KINDS[item.kind]}: {item.title}
            </h2>
            <p className="text-sm text-neutral-600">
              {item.people} người báo · từ {new Date(item.since).toLocaleString("vi-VN")} · {STATES[item.state] ?? item.state}
              {item.kind === "review" && ` · ${item.place_name} · ${item.rating}/5 sao`}
            </p>
            <ul aria-label="Lý do" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {Object.entries(item.reasons).map(([reason, count]) => (
                <li key={reason}>
                  {reason} ({count})
                </li>
              ))}
            </ul>
            {item.notes.map((note, i) => (
              <p key={i} className="border-l-2 border-neutral-300 pl-2 text-sm break-words">
                {note}
              </p>
            ))}
            {item.detail && <p className="text-sm break-words whitespace-pre-line text-neutral-700">{item.detail}</p>}
            {item.photos.length > 0 && item.state === "approved" && (
              <div className="flex flex-wrap gap-2">
                {item.photos.map((name) => (
                  <a key={name} href={photoUrl(name)} target="_blank" rel="noreferrer">
                    <img src={photoUrl(name)} alt="Ảnh trong đánh giá bị báo cáo" className="size-32 rounded-lg object-cover" />
                  </a>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {item.kind === "place" && (
                <button className={BUTTON} onClick={() => onFind(item.title)}>
                  Mở quán để sửa
                </button>
              )}
              {ACTIONS[item.kind].map((a) => (
                <button key={a.action} className={BUTTON} disabled={busy === item.target_id} onClick={() => void resolve(item, "done", a.action, a.confirm)}>
                  {a.label}
                </button>
              ))}
              <button className="h-11 rounded-lg bg-orange-600 px-4 text-sm font-medium text-white disabled:opacity-50" disabled={busy === item.target_id} onClick={() => void resolve(item, "done")}>
                Đã xử lý
              </button>
              <button className={BUTTON} disabled={busy === item.target_id} onClick={() => void resolve(item, "dismissed")}>
                Bỏ qua
              </button>
            </div>
          </article>
        ))}
        <details className="rounded-lg border border-neutral-200 px-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Nhật ký thao tác</summary>
          {log.isError && <p className="pb-3 text-sm text-red-700">{message(log.error)}</p>}
          {log.data?.length === 0 && <p className="pb-3 text-sm text-neutral-500">Chưa có thao tác nào.</p>}
          <ul className="pb-2 text-sm">
            {log.data?.map((entry, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-3 border-t border-neutral-100 py-1.5">
                <span>{LOG[entry.action] ?? entry.action}</span>
                <span className="text-neutral-500">{new Date(entry.at).toLocaleString("vi-VN")}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}
