"use client";

import { useQueryClient } from "@tanstack/react-query";
import { NotebookPen } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { saveNote, useDevice } from "@/lib/me";
import { useProfile } from "./Preference";

/** Ghi chú riêng cho một quán. Chưa cho ghi nhớ gu thì chưa có chỗ để ghi. */
export function Note({ id, text }: { id: string; text: string }) {
  const queries = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveNote(id, draft ?? "");
      await queries.invalidateQueries({ queryKey: ["me"] });
      setDraft(null);
    } catch (failed) {
      setError(failed instanceof TypeError ? "Không kết nối được máy chủ." : (failed as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (draft === null)
    return (
      <div className="flex items-start justify-between gap-2">
        {text ? <p className="min-w-0 flex-1 rounded-[2px] bg-muted px-3 py-2 text-sm break-words whitespace-pre-line">{text}</p> : <span />}
        <Button variant="ghost" className="h-11 shrink-0 gap-1.5 px-2 text-sm" onClick={() => setDraft(text)}>
          <NotebookPen aria-hidden className="size-4" /> {text ? "Sửa" : "Ghi chú"}
        </Button>
      </div>
    );

  return (
    <form onSubmit={save} className="space-y-2">
      <textarea
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={300}
        rows={2}
        aria-label="Ghi chú của bạn về quán"
        placeholder="Món muốn thử, chỗ ngồi thích…"
        className="w-full rounded-lg border border-input bg-card px-3 py-2 text-base"
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-11 flex-1" disabled={busy}>
          {draft.trim() || !text ? "Lưu ghi chú" : "Xoá ghi chú"}
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={() => setDraft(null)} disabled={busy}>
          Thôi
        </Button>
      </div>
    </form>
  );
}

/** Ở trang chi tiết: ghi chú cho quán muốn đi, đã đi, hoặc quán đang có ghi chú. */
export function KeptNote({ id }: { id: string }) {
  const device = useDevice();
  const profile = useProfile();
  if (!device || !profile.data) return null;
  const text = profile.data.notes[id] ?? "";
  if (!text && ![...profile.data.saved, ...profile.data.been].some((p) => p.id === id)) return null;
  return <Note id={id} text={text} />;
}
