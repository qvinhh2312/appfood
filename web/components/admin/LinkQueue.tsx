"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  addLink,
  analyzeLink,
  listLinks,
  listPlaces,
  reviewLink,
  type Candidate,
  type LinkStatus,
  type SocialLink,
  type Suggested,
} from "@/lib/adminApi";
import { CATEGORIES, type Category } from "@/lib/api";
import { PLATFORM } from "@/lib/mentions";
import { useDebounced } from "@/lib/useDebounced";
import { useTags } from "@/lib/useTags";

const STATUS: Record<LinkStatus, string> = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Đã từ chối",
};
const INPUT = "rounded-lg border border-neutral-300 px-3 py-1.5 text-sm";
const message = (error: unknown) =>
  error instanceof TypeError
    ? "Không kết nối được máy chủ."
    : (error as Error).message;

export function LinkQueue({ token }: { token: string }) {
  const client = useQueryClient();
  const [status, setStatus] = useState<LinkStatus>("pending");
  const [selected, setSelected] = useState<SocialLink | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["admin", "links", status],
    queryFn: () => listLinks(token, status),
    retry: false,
  });

  const refresh = () => {
    client.invalidateQueries({ queryKey: ["admin", "links"] });
    client.invalidateQueries({ queryKey: ["places"] });
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const link = await addLink(token, url.trim());
      setUrl("");
      setStatus(link.status);
      setSelected(link);
      refresh();
    } catch (cause) {
      setError(message(cause));
    }
  };

  return (
    <div className="grid min-h-0 flex-1 grid-rows-2 md:grid-cols-[360px_1fr] md:grid-rows-1">
      <section className="flex min-h-0 flex-col border-neutral-200 md:border-r">
        <div className="space-y-2 border-b border-neutral-100 p-3">
          <form onSubmit={add} className="flex gap-2">
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              aria-label="Dán link"
              placeholder="Dán link TikTok hoặc Facebook"
              className={`${INPUT} min-w-0 flex-1`}
            />
            <button className="rounded-lg border border-orange-600 px-3 text-sm text-orange-700">
              Thêm
            </button>
          </form>
          <select
            aria-label="Trạng thái link"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as LinkStatus);
              setSelected(null);
            }}
            className={INPUT}
          >
            {Object.entries(STATUS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <span className="ml-2 text-xs text-neutral-500">
            {list.data?.total ?? 0} link
          </span>
          {(error || list.isError) && (
            <p role="alert" className="text-sm text-red-700">
              {error ?? message(list.error)}
            </p>
          )}
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-neutral-100 overflow-y-auto">
          {list.data?.links.map((link) => (
            <li key={link.id}>
              <button
                onClick={() => setSelected(link)}
                aria-current={selected?.id === link.id}
                className={`block w-full px-4 py-2 text-left ${selected?.id === link.id ? "bg-orange-50" : ""}`}
              >
                <span className="block truncate text-sm font-medium">
                  {PLATFORM[link.platform]} {link.author}
                </span>
                <span className="block truncate text-xs text-neutral-500">
                  {link.mentions.map((m) => m.place_name).join(", ") ||
                    link.caption ||
                    link.url}
                </span>
                <span className="block text-xs text-neutral-400">
                  {link.platform === "web"
                    ? "Máy tìm trên web, mở bài đối chiếu trước khi duyệt"
                    : link.submitted_by === "public"
                      ? "Người dùng gửi"
                      : "Quản trị thêm"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="min-h-0 overflow-y-auto border-t border-neutral-200 p-4 md:border-t-0">
        {selected ? (
          <LinkEditor
            key={selected.id}
            token={token}
            link={selected}
            onDone={() => {
              setSelected(null);
              refresh();
            }}
          />
        ) : (
          <p className="text-sm text-neutral-500">
            Dán một link hoặc chọn link trong danh sách.
          </p>
        )}
      </section>
    </div>
  );
}

type Chosen = {
  place_id: string;
  name: string;
  category: Category;
  purposes: string[];
};

type EditorProps = { token: string; link: SocialLink; onDone: () => void };

function LinkEditor({ token, link, onDone }: EditorProps) {
  const [caption, setCaption] = useState(link.caption ?? "");
  const [chosen, setChosen] = useState<Chosen[]>(
    link.mentions.map((m) => ({ ...m, name: m.place_name })),
  );
  const [suggested, setSuggested] = useState<Suggested[] | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = useDebounced(search.trim(), 300);
  const found = useQuery({
    queryKey: ["admin", "places", "pick", q],
    queryFn: () =>
      listPlaces(token, { area: "", category: "", state: "all", q, offset: 0 }),
    enabled: q.length >= 2,
    retry: false,
  });

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  };

  const add = (place: Candidate, purposes: string[] = []) =>
    setChosen((list) =>
      list.some((c) => c.place_id === place.id)
        ? list
        : [
            ...list,
            {
              place_id: place.id,
              name: place.name,
              category: place.category,
              purposes,
            },
          ],
    );

  const review = (status: "approved" | "rejected") =>
    run(async () => {
      await reviewLink(token, link.id, {
        status,
        caption: caption.trim(),
        mentions: status === "approved" ? chosen : [],
      });
      onDone();
    });

  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm break-all">
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="underline"
        >
          {link.url}
        </a>
        {link.posted_at && (
          <span className="text-neutral-500">
            {" "}
            · đăng {new Date(link.posted_at).toLocaleDateString("vi-VN")}
          </span>
        )}
      </p>

      <label className="block text-sm">
        Caption (mở bài đăng rồi chép vào)
        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          maxLength={4000}
          rows={5}
          className={`${INPUT} mt-1 block w-full`}
        />
      </label>
      <button
        disabled={busy || caption.trim().length < 3}
        onClick={() =>
          run(async () =>
            setSuggested(await analyzeLink(token, link.id, caption)),
          )
        }
        className="rounded-lg border border-violet-700 px-3 py-1.5 text-sm text-violet-800 disabled:opacity-40"
      >
        Để trợ lý tìm tên quán
      </button>

      {suggested && (
        <div className="space-y-2 text-sm">
          {suggested.length === 0 && (
            <p>Caption không nêu tên quán nào. Hãy tìm bằng tay.</p>
          )}
          {suggested.map((s, index) => (
            <div key={index} className="rounded-lg bg-violet-50 p-2">
              <p className="font-medium">
                {s.name}
                {s.area && (
                  <span className="font-normal text-neutral-500">
                    {" "}
                    · {s.area}
                  </span>
                )}
              </p>
              {s.candidates.length === 0 && (
                <p className="text-xs text-neutral-600">
                  Chưa có quán giống tên này. Thêm quán ở tab Quán rồi quay lại.
                </p>
              )}
              {s.candidates.map((c) => (
                <PlaceButton
                  key={c.id}
                  place={c}
                  onClick={() => add(c, s.purposes)}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      <div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Tìm quán để gắn"
          placeholder="Hoặc tìm quán theo tên"
          className={`${INPUT} w-full`}
        />
        {q.length >= 2 &&
          found.data?.places
            .slice(0, 8)
            .map((p) => (
              <PlaceButton key={p.id} place={p} onClick={() => add(p)} />
            ))}
      </div>

      {chosen.map((c) => (
        <PurposePicker
          key={c.place_id}
          chosen={c}
          onChange={(purposes) =>
            setChosen((list) =>
              list.map((x) =>
                x.place_id === c.place_id ? { ...x, purposes } : x,
              ),
            )
          }
          onRemove={() =>
            setChosen((list) => list.filter((x) => x.place_id !== c.place_id))
          }
        />
      ))}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2 pb-4">
        <button
          disabled={busy || chosen.length === 0}
          onClick={() => review("approved")}
          className="rounded-lg bg-orange-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Duyệt, hiện cho người dùng
        </button>
        <button
          disabled={busy}
          onClick={() => review("rejected")}
          className="rounded-lg px-3 py-2 text-sm text-red-700 underline disabled:opacity-40"
        >
          Từ chối
        </button>
      </div>
    </div>
  );
}

function PlaceButton({
  place,
  onClick,
}: {
  place: Candidate;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-1 block w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-left text-sm"
    >
      + {place.name}
      <span className="text-xs text-neutral-500">
        {" "}
        · {CATEGORIES[place.category].label}
        {place.address && ` · ${place.address}`}
      </span>
    </button>
  );
}

type PickerProps = {
  chosen: Chosen;
  onChange: (purposes: string[]) => void;
  onRemove: () => void;
};

function PurposePicker({ chosen, onChange, onRemove }: PickerProps) {
  const catalog = useTags();
  const groups = catalog.data?.[chosen.category] ?? [];
  const toggle = (key: string) =>
    onChange(
      chosen.purposes.includes(key)
        ? chosen.purposes.filter((p) => p !== key)
        : [...chosen.purposes, key],
    );

  return (
    <fieldset className="rounded-xl border border-neutral-200 p-3">
      <legend className="px-1 text-sm font-medium">{chosen.name}</legend>
      <p className="text-xs text-neutral-500">
        Bài đăng gợi ý quán này cho điều gì?
      </p>
      {groups.map((group, index) => {
        const count = group.tags.filter((t) =>
          chosen.purposes.includes(t.key),
        ).length;
        return (
          <details key={group.label} open={index === 0 || count > 0}>
            <summary className="cursor-pointer py-1 text-sm">
              {group.label}
              {count > 0 && ` (${count})`}
            </summary>
            <div className="flex flex-wrap gap-1.5">
              {group.tags.map((tag) => (
                <button
                  key={tag.key}
                  type="button"
                  aria-pressed={chosen.purposes.includes(tag.key)}
                  onClick={() => toggle(tag.key)}
                  className={`rounded-full border px-2.5 py-1 text-sm ${
                    chosen.purposes.includes(tag.key)
                      ? "border-violet-700 bg-violet-700 text-white"
                      : "border-neutral-200"
                  }`}
                >
                  {tag.label}
                </button>
              ))}
            </div>
          </details>
        );
      })}
      <button
        type="button"
        onClick={onRemove}
        className="mt-2 text-xs text-red-700 underline"
      >
        Bỏ quán này
      </button>
    </fieldset>
  );
}
