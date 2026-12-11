"use client";

/** Thẻ làm việc ngay trong khung chat: tìm nơi cần gấp, và chọn cơ sở để chỉ đường. */
import { useQuery } from "@tanstack/react-query";
import { LocateFixed, MapPinned, Navigation, Phone } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findBranches, searchPlaces, type Place } from "@/lib/api";
import { openingNote, sourceNote } from "@/lib/reliability";
import type { LatLng } from "@/lib/distance";
import { distanceBetween } from "@/lib/distance";
import { DISTRICTS, fold, keptRows, type Area, type Row } from "@/lib/explore";
import { formatDistance } from "@/lib/geo";
import type { ServiceKind } from "@/lib/intent";
import { SERVICE_NAMES, splitByOpening, startRadius, takesEmergencies, WIDER } from "@/lib/services";
import { KINDS } from "./kinds";
import { useProfile } from "./Preference";

export type ServiceState = {
  type: "service";
  kind: ServiceKind | "health";
  /** Chỗ tìm quanh đó; null khi chưa chọn. */
  at: LatLng | null;
  fromMe: boolean;
  radius: number;
  widening: boolean;
};
export type BranchState = { type: "branches"; name: string; area: string | null };
/** Nói kỹ về một vài nơi thẻ trước đã bày; source là thẻ đó. */
export type InfoState = { type: "info"; source: ServiceState; places: Place[] };
export type CardState = ServiceState | BranchState | InfoState;

export const serviceKey = (state: ServiceState) => ["service", state.kind, state.at, state.radius] as const;

export type CardActions = {
  /** Vị trí đã biết (được cho phép từ trước). */
  me: LatLng | null;
  /** Tâm vùng đang xem trên bản đồ. */
  centre: LatLng;
  locate: () => Promise<LatLng>;
  onDirections: (row: Row) => void;
  onPlace: (row: Row) => void;
  onMap: (kind: ServiceKind, at: LatLng, radius: number) => void;
};

const BOX = "space-y-3 rounded-2xl border border-border bg-card p-3";

const clock = () => new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

const asRows = (places: Place[], at: LatLng, fromMe: boolean): Row[] => {
  const area: Area = { type: "point", from: "me", label: "quanh bạn", at, radius: 1000 };
  return keptRows(places, area).map((row) => ({ ...row, distance: distanceBetween(at, row), from: fromMe ? "chỗ bạn" : null }));
};

function Results({ title, rows, actions }: { title: string; rows: Row[]; actions: CardActions }) {
  if (!rows.length) return null;
  return (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul>
        {rows.map((row) => {
          const { icon: Icon, plate } = KINDS[row.kind];
          return (
            <li key={row.id} className="flex items-center gap-2 border-t border-border py-1.5 first:border-t-0">
              <button type="button" onClick={() => actions.onPlace(row)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl text-left hover:bg-muted">
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${plate}`}>
                  <Icon aria-hidden className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-base leading-snug font-semibold break-words">{row.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {[
                      row.distance === null ? null : `${formatDistance(Math.round(row.distance))} ${row.from ? "từ bạn" : "từ tâm vùng"}`,
                      row.isOpen ? "đang mở" : "chưa rõ giờ",
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                  {row.address && <span className="line-clamp-1 text-sm text-muted-foreground">{row.address}</span>}
                </span>
              </button>
              <Button className="h-11 shrink-0 gap-1.5 px-3" onClick={() => actions.onDirections(row)} aria-label={`Chỉ đường tới ${row.name}`}>
                <Navigation aria-hidden className="size-4" /> Đi
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Chưa biết đang đứng đâu thì hỏi; chỉ xin quyền định vị khi người dùng bấm. */
function Where({ actions, onPick }: { actions: CardActions; onPick: (at: LatLng, fromMe: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <p className="text-sm text-pretty">Bạn đang ở đâu? Toạ độ chỉ gửi tới máy chủ của app để tìm quanh đó.</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        className="h-12 w-full gap-2 text-base"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            onPick(await actions.locate(), true);
          } catch (failed) {
            setError((failed as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <LocateFixed aria-hidden className="size-5" /> {busy ? "Đang định vị…" : "Dùng vị trí của tôi"}
      </Button>
      <Button variant="outline" className="h-11 w-full" onClick={() => onPick(actions.centre, false)}>
        Tìm quanh vùng đang xem trên bản đồ
      </Button>
    </div>
  );
}

const Emergency = () => (
  <div role="alert" className="space-y-2 rounded-xl border-2 border-destructive p-3">
    <p className="text-sm font-semibold text-pretty">Nguy cấp thì gọi cấp cứu 115 trước, đừng tự đi một mình.</p>
    <Button asChild variant="destructive" className="h-12 w-full gap-2 text-base">
      <a href="tel:115">
        <Phone aria-hidden className="size-5" /> Gọi 115
      </a>
    </Button>
  </div>
);

export function ServiceCard({ state, actions, onChange }: { state: ServiceState; actions: CardActions; onChange: (next: ServiceState) => void }) {
  const kind = state.kind === "health" ? null : state.kind;
  const profile = useProfile();
  const found = useQuery({
    queryKey: serviceKey(state),
    queryFn: ({ signal }) => searchPlaces({ ...state.at!, radius: state.radius }, { categories: [kind!], limit: 200 }, signal),
    enabled: !!kind && !!state.at,
    staleTime: 60_000,
  });

  if (!kind)
    return (
      <div className={BOX}>
        <h3 className="font-heading text-lg font-semibold">Bạn thấy trong người thế nào?</h3>
        <p className="text-sm text-pretty">Khó thở, đau ngực, ngất, co giật, chảy máu nhiều hay sốt cao không hạ thì chọn &quot;Nặng&quot;. Mình không chẩn đoán bệnh.</p>
        <Button variant="destructive" className="h-12 w-full text-base" onClick={() => onChange({ ...state, kind: "hospital", radius: startRadius("hospital") })}>
          Nặng, cần tới bệnh viện
        </Button>
        <Button variant="outline" className="h-12 w-full text-base" onClick={() => onChange({ ...state, kind: "pharmacy", radius: startRadius("pharmacy") })}>
          Nhẹ, tìm hiệu thuốc
        </Button>
      </div>
    );

  const what = SERVICE_NAMES[kind];
  // Quán bạn đã bấm không thích thì không gợi ý lại.
  const disliked = new Set(profile.data?.hidden.map((p) => p.id));
  const places = (found.data?.places ?? []).filter((p) => !disliked.has(p.id) && (kind !== "hospital" || takesEmergencies(p.name)));
  const { open, unknown, closed } = splitByOpening(places);
  // Bệnh viện đa khoa thường trực cấp cứu cả ngày; dữ liệu hay thiếu giờ nên gộp chung.
  const first = kind === "hospital" ? places.filter((p) => p.is_open !== false) : open;
  const wider = WIDER.filter((r) => r > state.radius);

  return (
    <div className={BOX}>
      {kind === "hospital" && <Emergency />}
      {kind === "photobooth" && <p className="text-sm text-pretty text-muted-foreground">Mình mới biết vị trí các photobooth, chưa có dữ liệu kiểu máy, giá hay phụ kiện.</p>}
      <h3 className="font-heading text-lg leading-snug font-semibold">
        Tìm {what} {state.at ? `trong ${formatDistance(state.radius)}` : "gần bạn"}
      </h3>
      {!state.at ? (
        <Where actions={actions} onPick={(at, fromMe) => onChange({ ...state, at, fromMe })} />
      ) : found.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Đang tìm…
        </p>
      ) : found.isError ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>Chưa tìm được, máy chủ không trả lời.</p>
          <Button className="h-11" onClick={() => void found.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Bây giờ là {clock()}, {state.fromMe ? "tính từ chỗ bạn đứng" : "tính từ tâm vùng đang xem"}.
            {kind !== "hospital" && " Nơi có từ hai nguồn cùng ghi đứng trước, rồi tới nơi gần hơn."}
          </p>
          {kind === "hospital" ? (
            <>
              <Results title="Bệnh viện gần nhất" rows={asRows(first.slice(0, 5), state.at, state.fromMe)} actions={actions} />
              {first.length > 0 && <p className="text-sm text-pretty text-muted-foreground">Dữ liệu chưa ghi nơi nào nhận cấp cứu. Gọi trước nếu được.</p>}
            </>
          ) : (
            <>
              <Results title="Đang mở" rows={asRows(open.slice(0, 5), state.at, state.fromMe)} actions={actions} />
              {!open.length && (
                <p role="status" className="text-sm font-semibold text-pretty">
                  Không có {what} nào chắc chắn đang mở cửa trong phạm vi {formatDistance(state.radius)}.
                </p>
              )}
              <Results title={`Chưa rõ giờ mở cửa (${unknown.length} nơi), chưa chắc đang mở`} rows={asRows(unknown.slice(0, open.length ? 3 : 5), state.at, state.fromMe)} actions={actions} />
              {closed > 0 && <p className="text-sm text-muted-foreground">Đã bỏ {closed} nơi đang đóng cửa.</p>}
            </>
          )}
          {kind === "hospital" && !first.length && (
            <p role="status" className="text-sm font-semibold">
              Chưa thấy bệnh viện nào trong {formatDistance(state.radius)}.
            </p>
          )}
          {first.length > 0 && (
            <Button variant="outline" className="h-11 w-full gap-2" onClick={() => actions.onMap(kind, state.at!, state.radius)}>
              <MapPinned aria-hidden className="size-4" /> Xem tất cả trên bản đồ
            </Button>
          )}
          {!first.length && unknown.length > 0 && (
            <Button variant="outline" className="h-11 w-full gap-2" onClick={() => actions.onMap(kind, state.at!, state.radius)}>
              <MapPinned aria-hidden className="size-4" /> Xem trên bản đồ
            </Button>
          )}
          {!first.length && wider.length > 0 && !state.widening && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Bạn muốn mở rộng phạm vi tìm không?</p>
              <Button className="h-12 w-full text-base" onClick={() => onChange({ ...state, widening: true })}>
                Mở rộng phạm vi
              </Button>
            </div>
          )}
          {(state.widening || (first.length > 0 && state.radius > startRadius(kind))) && wider.length > 0 && (
            <fieldset>
              <legend className="mb-1.5 text-sm font-semibold">Chọn bán kính muốn tìm</legend>
              <div className="flex flex-wrap gap-2">
                {wider.map((radius) => (
                  <Button key={radius} variant="outline" className="h-11 min-w-16" onClick={() => onChange({ ...state, radius, widening: false })}>
                    {formatDistance(radius)}
                  </Button>
                ))}
              </div>
            </fieldset>
          )}
        </>
      )}
    </div>
  );
}

/** Mọi điều app biết về giờ mở của một nơi, và tin được tới đâu. Không đưa con số tự nghĩ ra. */
export function InfoCard({ state, actions, onChange }: { state: InfoState; actions: CardActions; onChange: (next: ServiceState) => void }) {
  const { source } = state;
  const at = source.at!;
  const rows = asRows(state.places, at, source.fromMe);
  const wider = WIDER.find((r) => r > source.radius);
  return (
    <div className={BOX}>
      <p className="text-sm text-muted-foreground">Bây giờ là {clock()}.</p>
      {state.places.map((place) => {
        const row = rows.find((r) => r.id === place.id)!;
        const note = openingNote(place);
        return (
          <section key={place.id} aria-label={place.name} className="space-y-2 border-t border-border pt-3 first-of-type:border-t-0 first-of-type:pt-0">
            <h3 className="font-heading text-lg leading-[1.35] font-semibold break-words">{place.name}</h3>
            <p className="text-sm text-muted-foreground">
              {[row.distance === null ? null : `${formatDistance(Math.round(row.distance))} đường chim bay ${row.from ? "từ bạn" : "từ tâm vùng"}`, place.address ?? "chưa có địa chỉ"]
                .filter(Boolean)
                .join(", ")}
            </p>
            <p className={`text-base font-semibold text-pretty ${place.is_open ? "text-open" : ""}`}>{note.verdict}</p>
            <p className="text-sm text-pretty">{note.advice}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl bg-muted p-3 text-sm">
              <dt className="text-muted-foreground">Giờ ghi</dt>
              <dd className="min-w-0 break-words">{note.hours}</dd>
              <dt className="text-muted-foreground">Đã kiểm</dt>
              <dd>{note.checked}</dd>
              <dt className="text-muted-foreground">Nguồn</dt>
              <dd className="min-w-0 break-words">
                {sourceNote(place)}
                {place.source_count ? (place.source_count > 1 ? `. ${place.source_count} nguồn cùng ghi.` : ". Mới một nguồn ghi.") : null}
              </dd>
            </dl>
            <div className="flex gap-2">
              <Button className="h-12 flex-1 gap-1.5 text-base" onClick={() => actions.onDirections(row)} aria-label={`Chỉ đường tới ${place.name}`}>
                <Navigation aria-hidden className="size-4" /> Chỉ đường
              </Button>
              <Button variant="outline" className="h-12 flex-1 text-base" onClick={() => actions.onPlace(row)}>
                Xem trang
              </Button>
            </div>
          </section>
        );
      })}
      <p className="text-sm text-pretty text-muted-foreground">Mình không đưa phần trăm: chưa có số liệu nào đo giờ ghi đúng được bao nhiêu.</p>
      {wider && (
        <Button variant="outline" className="h-11 w-full" onClick={() => onChange({ ...source, radius: wider, widening: false })}>
          Tìm thêm trong {formatDistance(wider)}
        </Button>
      )}
    </div>
  );
}

const NEARBY_M = 3500;
const SHOWN = 6;

export function BranchCard({ state, actions, onChange, onAsk }: { state: BranchState; actions: CardActions; onChange: (next: BranchState) => void; onAsk: () => void }) {
  const origin = actions.me ?? actions.centre;
  const [typed, setTyped] = useState("");
  const found = useQuery({
    queryKey: ["branches", state.name, origin.lat.toFixed(3), origin.lng.toFixed(3)],
    queryFn: ({ signal }) => findBranches(state.name, origin, signal),
    staleTime: 60_000,
  });
  const all = found.data ?? [];
  const district = state.area ? DISTRICTS[state.area] : undefined;
  const picked =
    state.area === null
      ? []
      : state.area === "near"
        ? all.slice(0, 1)
        : district
          ? all.filter((p) => distanceBetween(district, p) <= Math.max(district.radius, NEARBY_M / 2))
          : all.filter((p) => fold(`${p.name} ${p.address ?? ""}`).includes(fold(state.area!)));
  const many = all.length > 1;
  const shown = many ? picked : all;
  const near = Object.keys(DISTRICTS).filter((name) => all.some((p) => distanceBetween(DISTRICTS[name], p) <= Math.max(DISTRICTS[name].radius, NEARBY_M / 2)));

  return (
    <div className={BOX}>
      <h3 className="font-heading text-lg leading-snug font-semibold">Đường tới &quot;{state.name}&quot;</h3>
      {found.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Đang tìm các cơ sở…
        </p>
      )}
      {found.isError && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Chưa tìm được, máy chủ không trả lời.</p>
          <Button className="h-11" onClick={() => void found.refetch()}>
            Thử lại
          </Button>
        </div>
      )}
      {found.data && !all.length && (
        <>
          <p className="text-sm text-pretty">Mình chưa thấy chỗ nào tên vậy cả.</p>
          <Button variant="outline" className="h-11 w-full" onClick={onAsk}>
            Nhờ trợ lý tìm theo ý này
          </Button>
        </>
      )}
      {many && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold text-pretty">
            Có {all.length >= 40 ? "hơn 40" : all.length} nơi tên này. Bạn muốn tới nơi gần nhất, hay ưu tiên khu nào?
          </legend>
          <div className="flex flex-wrap gap-2">
            {["near", ...near].map((area) => (
              <Button key={area} variant={state.area === area ? "default" : "outline"} aria-pressed={state.area === area} className="h-11 px-3" onClick={() => onChange({ ...state, area })}>
                {area === "near" ? (actions.me ? "Gần tôi nhất" : "Gần vùng đang xem nhất") : area}
              </Button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim()) onChange({ ...state, area: typed.trim() });
            }}
          >
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} aria-label="Tên phố hoặc khu muốn tới" placeholder="Hoặc gõ tên phố" className="h-11 text-base" />
            <Button type="submit" variant="outline" className="h-11" disabled={!typed.trim()}>
              Lọc
            </Button>
          </form>
        </fieldset>
      )}
      <Results title={many ? "Chọn nơi muốn tới" : "Tìm thấy"} rows={asRows(shown.slice(0, SHOWN), origin, !!actions.me)} actions={actions} />
      {many && state.area !== null && !shown.length && (
        <p role="status" className="text-sm">
          Ở &quot;{state.area}&quot; mình chưa thấy chỗ nào, bạn chọn khu khác nha.
        </p>
      )}
    </div>
  );
}
