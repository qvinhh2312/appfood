"use client";

import { useState } from "react";
import { submitLink } from "@/lib/api";

export function SubmitLink() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await submitLink(url.trim());
      setUrl("");
      setMessage("Đã nhận. Link sẽ hiện sau khi được duyệt.");
    } catch (error) {
      setMessage(
        error instanceof TypeError
          ? "Không kết nối được máy chủ."
          : (error as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="mx-4 my-2 text-sm">
      <summary className="cursor-pointer text-violet-800">
        Biết quán hay trên TikTok? Gửi link
      </summary>
      <form onSubmit={send} className="mt-2 flex gap-2">
        <input
          type="url"
          required
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setMessage(null);
          }}
          aria-label="Link bài đăng TikTok hoặc Facebook"
          placeholder="https://www.tiktok.com/@..."
          className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-1.5"
        />
        <button
          disabled={busy || !url.trim()}
          className="rounded-lg bg-violet-700 px-4 font-medium text-white disabled:opacity-40"
        >
          Gửi
        </button>
      </form>
      {message && (
        <p role="status" className="mt-1 text-xs text-neutral-600">
          {message}
        </p>
      )}
    </details>
  );
}
