"use client";

import { useQuery } from "@tanstack/react-query";
import { Camera, Crosshair, LocateFixed, LogIn, MapPin, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAccount } from "@/lib/account";
import { addressLocation, reverseGeocode, searchAddress, type Suggestion, type TagCatalog } from "@/lib/api";
import { getCriteria } from "@/lib/reviews";
import type { LatLng } from "@/lib/distance";
import { isPriceGroup, MAX_PHOTOS, photoUrl, sendReview, shrink } from "@/lib/reviews";
import { findSame, getMyPhoto, hoursFrom, hoursLabel, KIND_LABEL, kindName, parseCoords, sendNewPlace, updateNewPlace, type HoursChoice, type Mine, type NewKind, type SamePlace } from "@/lib/suggest";
import { formatRating, HalfStar } from "./Stars";

const FIELD = "w-full rounded-lg border border-input bg-card px-3 text-base";
/** Thang đánh giá theo từng nửa sao; chỉ hiện chữ, không hiện số. */
const LEVEL: Record<string, string> = {
  "0.5": "Rất tệ",
  "1": "Tệ",
  "1.5": "Khá tệ",
  "2": "Chưa ổn",
  "2.5": "Tạm được",
  "3": "Ổn",
  "3.5": "Khá ngon",
  "4": "Ngon, đáng đi",
  "4.5": "Rất ngon",
  "5": "Mê luôn",
};
/** Gợi ý để người dùng ghi đúng điều người sau cần biết, theo loại nơi. */
const IDEAS: Record<NewKind, string> = {
  cafe: "Ví dụ: ngồi lâu có thoải mái không, wifi và ổ điện, đồ uống nên thử, giờ nào đông…",
  restaurant: "Ví dụ: món nên gọi, giá có hợp lý không, phục vụ, chỗ để xe, giờ nào đông…",
  other: "Ví dụ: có đủ đồ không, mở tới mấy giờ, chủ quán thế nào, đỗ xe ở đâu…",
};
/** Số tiêu chí hiện sẵn, còn lại bấm mới mở. */
const FIRST = 4;
const HOURS: { key: HoursChoice; label: string }[] = [
  { key: "unknown", label: "Chưa rõ" },
  { key: "range", label: "Giờ cố định" },
  { key: "all", label: "Mở cả ngày" },
];

type Step = "form" | "same" | "confirm" | "done";

type Props = {
  /** Chỗ quán đứng, do người dùng chạm trên bản đồ hoặc lấy từ vị trí của họ. */
  at: LatLng | null;
  onAt: (at: LatLng) => void;
  /** Đang chọn trên bản đồ: hộp ẩn đi để thấy bản đồ, các điều đã nhập vẫn giữ. */
  picking: boolean;
  onPick: () => void;
  onLocate: () => Promise<LatLng>;
  catalog: TagCatalog | undefined;
  onClose: () => void;
  onSignIn: () => void;
  onOpenPlace: (id: string) => void;
  /** Sửa quán đang chờ duyệt: điền sẵn thông tin đã gửi. */
  edit?: Mine | null;
};

/** Ảnh đã gửi nhưng chưa duyệt: chỉ chủ quán xem được, nên tải kèm thông tin đăng nhập. */
function SentPhoto({ name }: { name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const image = useQuery({ queryKey: ["my-suggestion-photo", name], queryFn: () => getMyPhoto(name), retry: false, staleTime: Infinity });
  useEffect(() => {
    if (!image.data) return;
    const next = URL.createObjectURL(image.data);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image.data]);
  if (!url) return <div className="size-20 animate-pulse rounded-xl bg-muted" />;
  return <img src={url} alt="Ảnh đã gửi" className="size-20 rounded-xl object-cover" />;
}

/** Nhóm tag của loại nơi; loại khác (tự ghi) chưa có tag riêng. */
const tagsOf = (catalog: TagCatalog | undefined, kind: NewKind | null) => (kind && kind !== "other" ? catalog?.[kind] : undefined) ?? [];

/** Giữa Hà Nội: nơi gợi ý địa chỉ xuất phát khi chưa chọn vị trí nào. */
const CENTRE: LatLng = { lat: 21.0285, lng: 105.8542 };
const keyOf = (at: LatLng | null) => (at ? `${at.lat.toFixed(5)},${at.lng.toFixed(5)}` : null);

const coords = (at: LatLng) => `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}`;

/** Thêm quán mà bản đồ chưa có. Gửi xong thì chờ duyệt; trùng quán đang có thì đánh giá quán đó. */
export function AddPlace({ at, onAt, picking, onPick, onLocate, catalog, onClose, onSignIn, onOpenPlace, edit }: Props) {
  const account = useAccount();
  const [step, setStep] = useState<Step>("form");
  const saved = edit ? hoursFrom(edit.hours) : null;
  const priceKeys = new Set(tagsOf(catalog, edit?.category ?? null).filter((g) => isPriceGroup(g.label)).flatMap((g) => g.tags.map((t) => t.key)));
  const [name, setName] = useState(edit?.name ?? "");
  const [kind, setKind] = useState<NewKind | null>(edit?.category ?? null);
  const [address, setAddress] = useState(edit?.address ?? "");
  const [hours, setHours] = useState<HoursChoice>(saved?.hours ?? "unknown");
  const [open, setOpen] = useState(saved?.open ?? "07:00");
  const [close, setClose] = useState(saved?.close ?? "22:00");
  const [rating, setRating] = useState(edit?.rating ?? 0);
  const [text, setText] = useState(edit?.text ?? "");
  const [tags, setTags] = useState<string[]>(edit?.tags.filter((t) => !priceKeys.has(t)) ?? []);
  const [ticks, setTicks] = useState<Record<string, boolean>>(edit?.criteria ?? {});
  const [purposeNote, setPurposeNote] = useState(edit?.purpose_note ?? "");
  const [more, setMore] = useState(false);
  const [contact, setContact] = useState(edit?.contact ?? "");
  const [kindNote, setKindNote] = useState(edit?.kind_note ?? "");
  /** Ảnh đã gửi lần trước mà người dùng vẫn muốn giữ. */
  const [kept, setKept] = useState<string[]>(edit?.photos ?? []);
  const [typing, setTyping] = useState(false);
  /** Vị trí đã được người dùng xác nhận là đúng địa chỉ (khoá toạ độ). Sửa quán đã gửi thì coi như đã xác nhận. */
  const [confirmed, setConfirmed] = useState<string | null>(edit ? keyOf({ lat: edit.lat, lng: edit.lng }) : null);
  /** Đang gõ địa chỉ: hiện gợi ý. */
  const [listing, setListing] = useState(false);
  const [probe, setProbe] = useState<string | null>(null);
  const [quiet, setQuiet] = useState("");
  const [typed, setTyped] = useState("");
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [same, setSame] = useState<SamePlace[]>([]);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const groups = tagsOf(catalog, kind);
  // Không hỏi mức giá: chỉ lấy nhóm điều quán hợp với ai.
  const purpose = groups.find((g) => !isPriceGroup(g.label));
  const criteria = useQuery({ queryKey: ["criteria", kind], queryFn: () => getCriteria(kind!), enabled: kind === "cafe" || kind === "restaurant", staleTime: Infinity }).data;
  const asked = criteria?.criteria ?? [];
  const opened = more || asked.slice(FIRST).some((c) => c.code in ticks);
  /** Chạm lại lựa chọn đang bật là về "không để ý". */
  const tick = (code: string, good: boolean) => setTicks(({ [code]: now, ...rest }) => (now === good ? rest : { ...rest, [code]: good }));
  const room = MAX_PHOTOS - photos.length - kept.length;
  const label = (key: string) => groups.flatMap((g) => g.tags).find((t) => t.key === key)?.label ?? key;
  const draft = { name, kind, at, address, hours, open, close, rating, text, contact, kindNote, purposeNote, ticks, keep: kept, tags };

  const key = keyOf(at);
  const asking = !!at && key !== confirmed;
  // Đợi vị trí đứng yên một nhịp mới hỏi bản đồ đọc địa chỉ, để gõ dở toạ độ không gọi liên tục.
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setProbe(key), 700);
    return () => clearTimeout(timer);
  }, [asking, key]);
  const reading = useQuery({
    queryKey: ["add-reverse", probe],
    queryFn: ({ signal }) => reverseGeocode(at!, signal),
    enabled: asking && probe === key && !!at,
    retry: false,
    staleTime: Infinity,
  });
  const guess = asking && probe === key ? reading.data?.address : undefined;
  // Địa chỉ gõ xong một nhịp mới hỏi gợi ý.
  useEffect(() => {
    const timer = setTimeout(() => setQuiet(address.trim()), 400);
    return () => clearTimeout(timer);
  }, [address]);
  const suggest = useQuery({
    queryKey: ["add-address", quiet],
    queryFn: ({ signal }) => searchAddress(quiet, at ?? CENTRE, signal),
    enabled: listing && quiet.length >= 3,
    retry: false,
    staleTime: 60_000,
  });

  const pickAddress = async (found: Suggestion) => {
    setError(null);
    setLocating(true);
    try {
      const spot = await addressLocation(found.ref);
      setAddress(found.label);
      setListing(false);
      onAt(spot);
      setConfirmed(keyOf(spot));
    } catch {
      setError("Chưa lấy được vị trí của địa chỉ này. Bạn chọn trên bản đồ nhé.");
    } finally {
      setLocating(false);
    }
  };

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const pickKind = (next: NewKind) => {
    if (next === kind) return;
    setKind(next);
    setTags([]);
    setTicks({});
    setMore(false);
  };

  const add = async (files: FileList | null) => {
    const picked = Array.from(files ?? []);
    if (!picked.length) return;
    setError(picked.length > room ? `Tối đa ${MAX_PHOTOS} ảnh.` : null);
    const next = await Promise.all(
      picked.slice(0, Math.max(0, room)).map(async (file) => {
        const blob = await shrink(file);
        return { blob, url: URL.createObjectURL(blob) };
      }),
    );
    setPhotos((list) => [...list, ...next].slice(0, MAX_PHOTOS));
  };

  const here = async () => {
    setLocating(true);
    setError(null);
    try {
      onAt(await onLocate());
    } catch (failed) {
      setError(`${(failed as Error).message} Bạn chọn trên bản đồ nhé.`);
    } finally {
      setLocating(false);
    }
  };

  const typeCoords = (value: string) => {
    setTyped(value);
    const found = parseCoords(value);
    if (found) {
      setError(null);
      onAt(found);
    }
  };

  const fail = (failed: unknown) => {
    const text = (failed as Error).message;
    setError(text === "Failed to fetch" ? "Không kết nối được máy chủ." : text);
  };

  const next = async (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return setError("Bạn ghi tên quán nhé.");
    if (!kind) return setError("Chọn loại nơi: cafe, quán ăn hay loại khác.");
    if (kind === "other" && kindNote.trim().length < 2) return setError("Bạn ghi nơi này thuộc loại gì nhé (ví dụ: tạp hóa).");
    if (!at) return setError("Bạn gõ địa chỉ hoặc chọn chỗ quán đứng nhé.");
    if (asking) return setError("Bạn xác nhận vị trí giúp mình: có đúng địa chỉ không?");
    if (hours === "range" && (!open || !close)) return setError("Bạn nhập giờ mở và giờ đóng nhé.");
    if (!rating) return setError("Bạn chấm mấy sao đã nhé.");
    setBusy(true);
    setError(null);
    if (edit) {
      // Sửa quán đã gửi: quán này đã qua bước đối chiếu, đi thẳng tới bước xem lại.
      setBusy(false);
      return setStep("confirm");
    }
    try {
      const found = await findSame(name.trim(), at);
      setSame(found);
      setStep(found.length ? "same" : "confirm");
    } catch (failed) {
      fail(failed);
    } finally {
      setBusy(false);
    }
  };

  /** Đúng quán đã có: bài của bạn đi vào quán đó, không tạo quán mới. */
  const rateExisting = async (place: SamePlace) => {
    setBusy(true);
    setError(null);
    try {
      const allowed = new Set(tagsOf(catalog, place.category as NewKind).flatMap((g) => g.tags.map((t) => t.key)));
      await sendReview(place.id, { rating, text, author: "", tags: draft.tags.filter((t) => allowed.has(t)), photos: photos.map((p) => p.blob), at: null });
      setMessage(`Đã gửi đánh giá cho ${place.name}. Bài hiện sau khi mình duyệt.`);
      setStep("done");
    } catch (failed) {
      fail(failed);
    } finally {
      setBusy(false);
    }
  };

  const sendNew = async () => {
    if (!kind || !at) return;
    setBusy(true);
    setError(null);
    try {
      const sending = { ...draft, kind, at, photos: photos.map((p) => p.blob) };
      if (edit) await updateNewPlace(edit.id, sending);
      else await sendNewPlace(sending);
      setMessage(edit ? "Đã lưu thay đổi. Quán vẫn đang chờ mình duyệt." : "Cảm ơn bạn! Mình sẽ kiểm tra rồi đưa quán lên bản đồ, kèm bài đánh giá của bạn.");
      setStep("done");
    } catch (failed) {
      fail(failed);
    } finally {
      setBusy(false);
    }
  };

  if (!account) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent showCloseButton={false} className="gap-3 rounded-3xl sm:max-w-md">
          <DialogTitle className="font-heading text-2xl leading-tight font-bold">Thêm quán mình biết</DialogTitle>
          <DialogDescription className="text-base text-pretty">
            Bạn đăng nhập để thêm quán và đánh giá. Mỗi quán mới mình sẽ kiểm tra trước khi đưa lên bản đồ.
          </DialogDescription>
          <Button className="h-12 text-base font-semibold" onClick={onSignIn}>
            <LogIn aria-hidden className="size-5" /> Đăng nhập hoặc tạo tài khoản
          </Button>
          <Button variant="ghost" className="h-11" onClick={onClose}>
            Để sau
          </Button>
        </DialogContent>
      </Dialog>
    );
  }

  const head = (title: string, hint: string) => (
    <div className="flex items-start justify-between gap-2">
      <div>
        <DialogTitle className="font-heading text-2xl leading-tight font-bold">{title}</DialogTitle>
        <DialogDescription>{hint}</DialogDescription>
      </div>
      <DialogClose asChild>
        <Button variant="ghost" className="-mt-1 -mr-1 size-11" aria-label="Đóng" disabled={busy}>
          <X className="size-5" />
        </Button>
      </DialogClose>
    </div>
  );
  const problem = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );

  return (
    <Dialog open={!picking} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[92dvh] gap-3 overflow-y-auto rounded-3xl sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        {step === "form" && (
          <>
            {edit ? head("Sửa quán đã gửi", "Quán đang chờ duyệt nên bạn sửa được. Duyệt xong thì không sửa nữa.") : head("Thêm quán mình biết", "Quán bạn thấy ngon mà bản đồ chưa có. Mình kiểm tra rồi mới đưa lên.")}
            <form onSubmit={next} className="space-y-4">
              <label className="block space-y-1 text-sm font-semibold">
                Tên quán
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ví dụ: Cafe Hẻm Nhỏ" className={`${FIELD} h-11 font-normal`} />
              </label>

              <fieldset>
                <legend className="text-sm font-semibold">Nơi này là</legend>
                <div className="mt-1 flex gap-2">
                  {(Object.keys(KIND_LABEL) as NewKind[]).map((k) => (
                    <button key={k} type="button" aria-pressed={kind === k} onClick={() => pickKind(k)} className="tap h-9 flex-1 rounded-xl border border-input px-3 text-sm font-semibold aria-pressed:border-transparent aria-pressed:bg-sign aria-pressed:text-sign-foreground">
                      {KIND_LABEL[k]}
                    </button>
                  ))}
                </div>
                {kind === "other" && (
                  <label className="mt-2 block space-y-1 text-sm font-semibold">
                    Loại nơi bạn muốn thêm
                    <input value={kindNote} onChange={(e) => setKindNote(e.target.value)} maxLength={40} placeholder="Ví dụ: tạp hóa, trạm xăng, tiệm bánh" className={`${FIELD} h-11 font-normal`} />
                  </label>
                )}
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">Nơi này nằm ở đâu?</legend>
                <div className="relative">
                  <label className="block space-y-1 text-sm font-semibold">
                    Gõ địa chỉ
                    <input
                      value={address}
                      onChange={(e) => {
                        setAddress(e.target.value);
                        setListing(true);
                      }}
                      role="combobox"
                      aria-expanded={listing && !!suggest.data?.length}
                      aria-controls="add-address-list"
                      aria-autocomplete="list"
                      autoComplete="off"
                      maxLength={200}
                      placeholder="Số nhà, ngõ, đường…"
                      className={`${FIELD} h-11 font-normal`}
                    />
                  </label>
                  {listing && quiet.length >= 3 && (
                    <div aria-live="polite">
                      {suggest.isFetching && <p className="mt-1 text-sm text-muted-foreground">Đang tìm địa chỉ…</p>}
                      {!suggest.isFetching && suggest.data && suggest.data.length > 0 && (
                        <ul id="add-address-list" role="listbox" aria-label="Gợi ý địa chỉ" className="mt-1 overflow-hidden rounded-xl border border-border bg-card shadow-md">
                          {suggest.data.slice(0, 5).map((found) => (
                            <li key={found.ref} role="presentation" className="border-b border-border last:border-0">
                              <button type="button" role="option" aria-selected={false} onClick={() => void pickAddress(found)} className="flex min-h-11 w-full items-start gap-2 px-3 py-2 text-left text-sm">
                                <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                <span className="break-words">{found.label}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {!suggest.isFetching && (suggest.isError || suggest.data?.length === 0) && <p className="mt-1 text-sm text-muted-foreground">Chưa thấy địa chỉ này. Bạn gõ thêm tên đường, hoặc chọn trên bản đồ.</p>}
                    </div>
                  )}
                </div>
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  {at ? `Vị trí: ${coords(at)}${asking ? " (chờ bạn xác nhận)" : ""}` : "Chưa có vị trí. Gõ địa chỉ rồi chọn một gợi ý, hoặc dùng một cách dưới đây."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" className="tap h-9 flex-1 px-2 text-sm" onClick={onPick}>
                    <MapPin aria-hidden className="size-4" /> Chọn trên bản đồ
                  </Button>
                  <Button type="button" variant="outline" className="tap h-9 flex-1 px-2 text-sm" onClick={here} disabled={locating}>
                    <LocateFixed aria-hidden className="size-4" /> {locating ? "Đang định vị…" : "Tôi đang ở quán"}
                  </Button>
                  <Button type="button" variant="outline" aria-expanded={typing} className="tap h-9 w-full px-2 text-sm" onClick={() => setTyping((on) => !on)}>
                    <Crosshair aria-hidden className="size-4" /> Tôi có toạ độ, nhập tay
                  </Button>
                </div>
                {typing && (
                  <label className="block space-y-1 text-sm font-semibold">
                    Toạ độ (vĩ độ, kinh độ)
                    <input
                      value={typed}
                      onChange={(e) => typeCoords(e.target.value)}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="21.0367, 105.7826"
                      aria-invalid={!!typed && !parseCoords(typed)}
                      className={`${FIELD} h-11 font-normal`}
                    />
                    <span className="block text-sm font-normal text-muted-foreground">{typed && !parseCoords(typed) ? "Chưa đọc được. Dán hai số, ví dụ 21.0367, 105.7826." : "Dán từ Google Maps hay máy khác đều được."}</span>
                  </label>
                )}
                {asking && (
                  <div role="group" aria-label="Xác nhận vị trí" className="space-y-2 rounded-2xl bg-muted p-3">
                    {probe !== key || reading.isFetching ? (
                      <p className="text-sm">Đang đọc địa chỉ ở vị trí này…</p>
                    ) : guess ? (
                      <>
                        <p className="text-base text-pretty">
                          Vị trí của bạn có phải là <strong className="font-semibold break-words">{guess}</strong> không?
                        </p>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            className="h-11 flex-1 font-semibold"
                            onClick={() => {
                              setAddress(guess);
                              setListing(false);
                              setConfirmed(key);
                            }}
                          >
                            Đúng rồi
                          </Button>
                          <Button type="button" variant="outline" className="h-11 flex-1 font-semibold" onClick={onPick}>
                            Chưa đúng, chỉnh vị trí
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-pretty">Mình chưa đọc được địa chỉ ở vị trí này. Bạn gõ địa chỉ ở ô trên, hoặc dùng đúng vị trí này.</p>
                        <div className="flex gap-2">
                          <Button type="button" className="h-11 flex-1 font-semibold" onClick={() => setConfirmed(key)}>
                            Dùng vị trí này
                          </Button>
                          <Button type="button" variant="outline" className="h-11 flex-1 font-semibold" onClick={onPick}>
                            Chỉnh vị trí
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">Giờ mở cửa</legend>
                <div className="flex gap-2">
                  {HOURS.map((h) => (
                    <button key={h.key} type="button" aria-pressed={hours === h.key} onClick={() => setHours(h.key)} className="min-h-11 flex-1 rounded-xl border border-input px-2 text-sm font-semibold aria-pressed:border-transparent aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                      {h.label}
                    </button>
                  ))}
                </div>
                {hours === "range" && (
                  <div className="flex items-center gap-2">
                    <label className="flex-1 text-sm">
                      Mở lúc
                      <input type="time" value={open} onChange={(e) => setOpen(e.target.value)} className={`${FIELD} h-11`} />
                    </label>
                    <label className="flex-1 text-sm">
                      Đóng lúc
                      <input type="time" value={close} onChange={(e) => setClose(e.target.value)} className={`${FIELD} h-11`} />
                    </label>
                  </div>
                )}
                {hours === "range" && <p className="text-sm text-muted-foreground">Mình ghi giờ này cho mọi ngày trong tuần.</p>}
              </fieldset>

              <fieldset>
                <legend className="text-sm font-semibold">Bạn chấm mấy sao?</legend>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" aria-label={rating === n ? `${n} sao, chạm lại để còn ${formatRating(n - 0.5)} sao` : `${n} sao`} aria-pressed={Math.ceil(rating) === n} onClick={() => setRating(rating === n ? n - 0.5 : n)} className="flex size-11 shrink-0 items-center justify-center rounded-lg">
                      <HalfStar fill={rating - n + 1} className="size-9" />
                    </button>
                  ))}
                </div>
                <p className="mt-0.5 min-h-6 text-base font-semibold" aria-live="polite">
                  {rating > 0 ? LEVEL[String(rating)] : <span className="text-sm font-normal text-muted-foreground">Chạm sao để chấm, chạm lại để bớt nửa sao.</span>}
                </p>
              </fieldset>

              {kind === "other" ? (
                <label className="block space-y-1 text-sm font-semibold">
                  Hợp để làm gì, đi với ai? (không bắt buộc)
                  <input value={purposeNote} onChange={(e) => setPurposeNote(e.target.value)} maxLength={120} placeholder="Ví dụ: mua đồ nhanh ban đêm, tiện cho sinh viên" className={`${FIELD} h-11 font-normal`} />
                </label>
              ) : (
                purpose && (
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold">Hợp để làm gì, đi với ai? ({purpose.label.toLowerCase()})</p>
                    <ToggleGroup type="multiple" value={tags} onValueChange={(v) => setTags(v.slice(0, 8))} className="flex w-full flex-wrap justify-start gap-2" spacing={2}>
                      {purpose.tags.map((t) => (
                        <ToggleGroupItem key={t.key} value={t.key} variant="outline" className="h-11 px-3 data-[state=on]:bg-sign data-[state=on]:text-sign-foreground">
                          {t.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>
                )
              )}

              <div className="space-y-2">
                <p className="text-sm font-semibold">Bạn thấy sao? (không bắt buộc)</p>
                {asked.length > 0 && (
                  <fieldset className="space-y-1">
                    <legend className="text-sm text-muted-foreground">Chạm Tốt hay Không tốt cho những điều bạn để ý. Không để ý thì bỏ trống.</legend>
                    {(opened ? asked : asked.slice(0, FIRST)).map((c) => (
                      <div key={c.code} role="group" aria-label={c.label} className="flex items-center gap-1.5 border-b border-border py-1.5 last:border-0">
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">{c.label}</span>
                          <span className="block text-sm leading-snug text-muted-foreground">{c.hint}</span>
                        </span>
                        <button type="button" aria-pressed={ticks[c.code] === true} onClick={() => tick(c.code, true)} className="min-h-11 shrink-0 rounded-xl border border-input px-2.5 text-sm font-medium aria-pressed:border-transparent aria-pressed:bg-open aria-pressed:text-white">
                          Tốt
                        </button>
                        <button type="button" aria-pressed={ticks[c.code] === false} onClick={() => tick(c.code, false)} className="min-h-11 shrink-0 rounded-xl border border-input px-2.5 text-sm font-medium aria-pressed:border-transparent aria-pressed:bg-foreground aria-pressed:text-background">
                          Không tốt
                        </button>
                      </div>
                    ))}
                    {!opened && asked.length > FIRST && (
                      <button type="button" onClick={() => setMore(true)} className="flex h-11 items-center text-sm font-semibold text-link underline">
                        Chấm thêm {asked.length - FIRST} thứ nữa
                      </button>
                    )}
                  </fieldset>
                )}
                <label className="block space-y-1 text-sm">
                  <span className="text-muted-foreground">{kind ? IDEAS[kind] : "Chọn loại nơi để mình gợi ý điều nên kể."}</span>
                  <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} aria-label="Điều bạn muốn kể thêm" placeholder="Bạn kể thêm bằng lời của mình…" className={`${FIELD} py-2 font-normal`} />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold">Ảnh tại quán (tối đa {MAX_PHOTOS})</p>
                <div className="flex flex-wrap gap-2">
                  {kept.map((name, i) => (
                    <div key={name} className="relative">
                      <SentPhoto name={name} />
                      <button type="button" aria-label={`Bỏ ảnh đã gửi ${i + 1}`} onClick={() => setKept((list) => list.filter((x) => x !== name))} className="absolute top-0 right-0 flex size-11 items-start justify-end p-1">
                        <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-background">
                          <X aria-hidden className="size-4" />
                        </span>
                      </button>
                    </div>
                  ))}
                  {photos.map((p, i) => (
                    <div key={p.url} className="relative">
                      <img src={p.url} alt={`Ảnh đã chọn ${i + 1}`} className="size-20 rounded-xl object-cover" />
                      <button
                        type="button"
                        aria-label={`Bỏ ảnh ${i + 1}`}
                        onClick={() => {
                          URL.revokeObjectURL(p.url);
                          setPhotos((list) => list.filter((x) => x !== p));
                        }}
                        className="absolute top-0 right-0 flex size-11 items-start justify-end p-1"
                      >
                        <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-background">
                          <X aria-hidden className="size-4" />
                        </span>
                      </button>
                    </div>
                  ))}
                  {room > 0 && (
                    <label className="flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-muted-foreground text-sm focus-within:outline-2 focus-within:outline-ring">
                      <Camera aria-hidden className="size-6" /> Thêm
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        className="sr-only"
                        aria-label="Thêm ảnh"
                        onChange={(e) => {
                          add(e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>

              <label className="block space-y-1 text-sm font-semibold">
                Cách liên lạc với bạn (không bắt buộc)
                <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} autoComplete="off" placeholder="Email, Zalo hoặc số điện thoại" className={`${FIELD} h-11 font-normal`} />
                <span className="block text-sm font-normal text-muted-foreground">Chỉ người duyệt quán thấy, để hỏi lại khi cần. Không hiện trên bản đồ.</span>
              </label>

              <div className="sticky -bottom-4 z-10 -mx-4 -mb-4 space-y-2 border-t border-border bg-popover px-4 py-3">
                {problem}
                <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={busy}>
                  {busy ? "Đang kiểm tra…" : "Tiếp tục"}
                </Button>
              </div>
            </form>
          </>
        )}

        {step === "same" && (
          <>
            {head("Có phải quán này không?", "Gần chỗ bạn chọn đã có quán trùng tên. Nếu đúng, mình ghi đánh giá của bạn vào quán đó.")}
            <ul className="space-y-3">
              {same.map((p) => (
                <li key={p.id} className="space-y-2 rounded-2xl border border-border p-3">
                  <div className="flex gap-3">
                    {p.photo ? <img src={photoUrl(p.photo)} alt={`Ảnh quán ${p.name}`} className="size-20 shrink-0 rounded-xl object-cover" /> : <span className="flex size-20 shrink-0 items-center justify-center rounded-xl bg-muted text-center text-sm text-muted-foreground">Chưa có ảnh</span>}
                    <div className="min-w-0">
                      <p className="font-heading text-lg leading-snug font-semibold break-words">{p.name}</p>
                      <p className="text-sm break-words text-muted-foreground">{p.address ?? "Chưa có địa chỉ"}</p>
                      <p className="text-sm text-muted-foreground">Cách chỗ bạn chọn khoảng {p.meters} m</p>
                    </div>
                  </div>
                  <Button className="h-11 w-full font-semibold" onClick={() => rateExisting(p)} disabled={busy}>
                    {busy ? "Đang gửi…" : "Đúng, đây là quán đó"}
                  </Button>
                  <button type="button" onClick={() => onOpenPlace(p.id)} className="flex h-11 items-center text-sm font-semibold text-link underline">
                    Xem quán này trên bản đồ
                  </button>
                </li>
              ))}
            </ul>
            {problem}
            <Button variant="outline" className="h-12 text-base font-semibold" onClick={() => setStep("confirm")} disabled={busy}>
              Không phải, đây là quán mới
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setStep("form")} disabled={busy}>
              Quay lại sửa
            </Button>
          </>
        )}

        {step === "confirm" && kind && at && (
          <>
            {head("Kiểm lại thông tin", edit ? "Bạn xem lại rồi lưu nhé. Quán vẫn chờ mình duyệt." : "Mình chưa thấy quán nào trùng. Bạn xem lại rồi gửi để mình duyệt nhé.")}
            <dl className="space-y-2 text-base">
              {[
                ["Tên quán", name.trim()],
                ["Loại", kindName(kind, kindNote)],
                ["Vị trí", `${coords(at)}${address.trim() ? `, ${address.trim()}` : ""}`],
                ["Giờ mở cửa", hoursLabel(draft)],
                ["Bạn chấm", `${formatRating(rating)} sao`],
                ["Hợp với", kind === "other" ? purposeNote.trim() || "Chưa ghi" : draft.tags.length ? draft.tags.map(label).join(", ") : "Chưa chọn"],
                ["Chấm nhanh", Object.keys(ticks).length ? `${Object.keys(ticks).length} tiêu chí` : "Không"],
                ["Ảnh", kept.length + photos.length ? `${kept.length + photos.length} ảnh` : "Chưa có ảnh"],
                ["Liên lạc", contact.trim() || "Chưa để lại"],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-3 border-b border-border pb-2 last:border-0">
                  <dt className="w-24 shrink-0 text-sm text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 break-words">{v}</dd>
                </div>
              ))}
              {text.trim() && (
                <div className="flex gap-3">
                  <dt className="w-24 shrink-0 text-sm text-muted-foreground">Bạn viết</dt>
                  <dd className="min-w-0 break-words">{text.trim()}</dd>
                </div>
              )}
            </dl>
            <p className="text-sm text-pretty text-muted-foreground">Quán chỉ hiện trên bản đồ sau khi mình duyệt, cùng bài đánh giá của bạn. Mình đọc ảnh, chữ và cách liên lạc bạn để lại để duyệt.</p>
            {problem}
            <Button className="h-12 text-base font-semibold" onClick={sendNew} disabled={busy}>
              {busy ? "Đang gửi…" : edit ? "Lưu thay đổi" : "Xác nhận và gửi duyệt"}
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setStep("form")} disabled={busy}>
              Sửa lại
            </Button>
          </>
        )}

        {step === "done" && (
          <>
            {head(edit ? "Đã lưu" : "Đã gửi", message)}
            <Button className="h-12 text-base font-semibold" onClick={onClose}>
              Xong
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
