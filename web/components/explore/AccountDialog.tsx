"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  ApiError,
  changePassword,
  deleteAccount,
  EMPTY_ABOUT,
  EMPTY_PREFS,
  googleSignIn,
  login,
  logout,
  myReviews,
  register,
  saveAbout,
  updateProfile,
  useAbout,
  useAccount,
  type Account,
  type AgeGroup,
  type ProfileInput,
} from "@/lib/account";
import { dropGuestDevice, forgetHistory, guestDevice, useDevice } from "@/lib/me";
import { photoUrl } from "@/lib/reviews";
import { kindName, listMine, type Mine } from "@/lib/suggest";
import { Chips, FIELD, GenderField, LABEL, PersonalField, TasteFields, useOptions } from "./AboutFields";
import { GoogleButton } from "./GoogleButton";
import { useProfile } from "./Preference";
import { Stars } from "./Stars";

/** Ba phần đầu dành cho khách, bốn phần sau cho người đã đăng nhập. */
export type Section = "login" | "register" | "about" | "profile" | "likes" | "reviews" | "security";

const GUEST: [Section, string][] = [
  ["login", "Đăng nhập"],
  ["register", "Tạo mới"],
  ["about", "Sở thích"],
];
const MEMBER: [Section, string][] = [
  ["profile", "Hồ sơ"],
  ["likes", "Sở thích"],
  ["reviews", "Đánh giá"],
  ["security", "Bảo mật"],
];

type Props = {
  section: Section | null;
  onSection: (section: Section | null) => void;
  onPlace: (id: string) => void;
  /** Mở form sửa một quán đã gửi còn chờ duyệt. */
  onEditSuggestion?: (item: Mine) => void;
};

/** Hồ sơ cá nhân: đăng nhập, thông tin, sở thích, đánh giá đã gửi và bảo mật. */
export function AccountDialog({ section, onSection, onPlace, onEditSuggestion }: Props) {
  const account = useAccount();
  const tabs = account ? MEMBER : GUEST;
  // Đăng nhập hay đăng xuất ngay trong hộp: chuyển sang phần tương ứng của bên kia.
  const current = tabs.some(([key]) => key === section) ? section! : account ? (section === "about" ? "likes" : "profile") : section === "likes" ? "about" : "login";
  return (
    <Dialog open={section !== null} onOpenChange={(open) => !open && onSection(null)}>
      <DialogContent showCloseButton={false} className="flex h-[min(92dvh,720px)] flex-col gap-3 overflow-hidden rounded-3xl p-0 sm:max-w-lg">
        <div className="flex items-center gap-3 px-4 pt-4">
          <span aria-hidden className="font-heading flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-2xl leading-[1.35] font-bold text-primary-foreground uppercase">
            {account ? [...account.name][0] : "?"}
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="font-heading truncate text-xl font-bold">{account ? account.name : "Tài khoản"}</DialogTitle>
            <DialogDescription className="text-sm break-words [overflow-wrap:anywhere]">{account ? account.email : "Không có tài khoản vẫn tìm quán được."}</DialogDescription>
          </div>
          <DialogClose asChild>
            <Button variant="ghost" className="-mr-2 size-11 shrink-0 self-start" aria-label="Đóng hồ sơ">
              <X className="size-5" />
            </Button>
          </DialogClose>
        </div>
        <Tabs label="Phần hồ sơ" tabs={tabs} value={current} onChange={onSection} />
        <Body key={`${account?.email}-${current}`}>
          {account ? (
            current === "likes" ? (
              <Likes account={account} />
            ) : current === "reviews" ? (
              <MyReviews
                email={account.email}
                onPlace={(id) => {
                  onSection(null);
                  onPlace(id);
                }}
                onEdit={onEditSuggestion && ((item) => {
                  onSection(null);
                  onEditSuggestion(item);
                })}
              />
            ) : current === "security" ? (
              <Security account={account} />
            ) : (
              <Profile account={account} />
            )
          ) : current === "register" ? (
            <RegisterForm />
          ) : current === "about" ? (
            <GuestTaste />
          ) : (
            <LoginForm />
          )}
        </Body>
      </DialogContent>
    </Dialog>
  );
}

function Tabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: [T, string][]; value: T; onChange: (next: T) => void }) {
  const at = tabs.findIndex(([key]) => key === value);
  return (
    <div role="tablist" aria-label={label} className="mx-4 shrink-0 rounded-full bg-muted p-1">
      <div className="relative grid auto-cols-fr grid-flow-col">
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 rounded-full bg-primary shadow-sm transition-transform duration-250 ease-out"
          style={{ width: `${100 / tabs.length}%`, transform: `translateX(${at * 100}%)` }}
        />
        {tabs.map(([key, text]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={value === key}
            onClick={() => onChange(key)}
            className={`relative h-11 rounded-full px-1 text-sm font-semibold whitespace-nowrap transition-colors duration-200 ${value === key ? "text-primary-foreground" : ""}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const Body = ({ children }: { children: React.ReactNode }) => <div role="tabpanel" className="min-h-0 flex-1 animate-in overflow-y-auto px-4 pb-4 duration-200 fade-in">{children}</div>;

const Problem = ({ text }: { text: string | null }) =>
  text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;

/** Chạy một việc gửi lên máy chủ: khoá nút khi đang gửi, giữ lại câu báo lỗi. */
function useWork() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (failed) {
      setError((failed as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

/** Nút Google; lần đầu thì hỏi thêm năm sinh vì app dành cho người đủ tuổi. */
function WithGoogle() {
  const options = useOptions();
  const [guest] = useState(guestDevice);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [year, setYear] = useState(0);
  const { busy, error, run } = useWork();
  const client = options.data?.google_client_id;
  if (!client) return null;

  const enter = (credential: string, born: number | null) =>
    run(async () => {
      try {
        await googleSignIn(credential, born, guest);
        if (born && guest) dropGuestDevice();
      } catch (failed) {
        if (born === null && failed instanceof ApiError && failed.status === 428) return setWaiting(credential);
        throw failed;
      }
    });

  return (
    <div className="space-y-3">
      <p className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">hoặc</p>
      {waiting ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enter(waiting, year);
          }}
        >
          <p className="text-sm text-pretty">Lần đầu vào bằng Google: cho mình năm sinh để tạo tài khoản. App lưu tên, email, quán thích và không thích, ghi chú, đánh giá và lịch sử hỏi trợ lý. Hồ sơ mặc định kín.</p>
          <YearField value={year} onChange={setYear} />
          <Button type="submit" className="h-12 w-full text-base" disabled={busy}>
            Đồng ý và tạo tài khoản
          </Button>
        </form>
      ) : (
        <GoogleButton clientId={client} onCredential={(credential) => void enter(credential, null)} />
      )}
      <Problem text={error} />
    </div>
  );
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useWork();
  return (
    <div className="space-y-3">
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => login(email, password));
      }}
    >
      <label className={LABEL}>
        Email
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
      </label>
      <label className={LABEL}>
        Mật khẩu
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={FIELD} />
      </label>
      <Problem text={error} />
      <Button type="submit" className="h-12 w-full text-base" disabled={busy}>
        {busy ? "Đang đăng nhập…" : "Đăng nhập"}
      </Button>
      <p className="text-sm text-muted-foreground">Chưa có chức năng lấy lại mật khẩu, bạn nhớ giữ kỹ nhé.</p>
    </form>
    <WithGoogle />
    </div>
  );
}

function YearField({ value, onChange }: { value: number; onChange: (year: number) => void }) {
  return (
    <label className={LABEL}>
      Năm sinh
      <input
        inputMode="numeric"
        autoComplete="bday-year"
        required
        pattern="(19|20)\d\d"
        maxLength={4}
        placeholder="Ví dụ 2004"
        value={value ? String(value) : ""}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")))}
        className={FIELD}
      />
    </label>
  );
}

function BasicFields({ value, onChange }: { value: ProfileInput; onChange: (next: ProfileInput) => void }) {
  return (
    <>
      <label className={LABEL}>
        Tên của bạn
        <input autoComplete="nickname" required maxLength={40} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} className={FIELD} />
      </label>
      <YearField value={value.birth_year} onChange={(birth_year) => onChange({ ...value, birth_year })} />
    </>
  );
}

function RegisterForm() {
  const options = useOptions();
  const about = useAbout();
  // Điều khách đã kể thì chuyển theo vào tài khoản.
  const [profile, setProfile] = useState<ProfileInput>({
    name: "",
    birth_year: 0,
    gender: about?.gender ?? null,
    likes: about?.likes ?? [],
    note: about?.note ?? null,
    prefs: about?.prefs ?? EMPTY_PREFS,
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [guest] = useState(guestDevice);
  const [move, setMove] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const { busy, error, run } = useWork();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const device = move ? guest : null;
      await register({ ...profile, email, password, device });
      if (device) dropGuestDevice();
    });
  };

  return (
    <div className="space-y-3">
    <form className="space-y-3" onSubmit={submit}>
      <BasicFields value={profile} onChange={setProfile} />
      <label className={LABEL}>
        Email
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
      </label>
      <label className={LABEL}>
        Mật khẩu (từ 8 ký tự)
        <input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} className={FIELD} />
      </label>
      {options.data && <p className="text-sm text-muted-foreground">Dành cho người từ {options.data.min_age} tuổi. Sở thích kể sau cũng được.</p>}
      {guest && (
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} className="mt-0.5 size-5 accent-primary" />
          <span>Chuyển quán thích, không thích trên máy này vào tài khoản</span>
        </label>
      )}
      <ul aria-label="App lưu và gửi gì" className="list-disc space-y-1 rounded-2xl bg-muted py-2 pr-3 pl-7 text-sm text-pretty">
        <li>Lưu: hồ sơ, sở thích, quán thích và không thích, ghi chú, đánh giá, lượt bấm hữu ích, lịch sử hỏi trợ lý.</li>
        <li>Gửi cho trợ lý (AI bên ngoài): nhóm tuổi, giới tính, sở thích, nhu cầu khi bạn hỏi; chữ trong đánh giá đã duyệt để chấm tiêu chí.</li>
        <li>Hồ sơ mặc định kín. Bật công khai thì người khác thấy tên và đánh giá, không thấy quán thích, không thích. Xoá tài khoản là xoá hết.</li>
      </ul>
      <a href="/rieng-tu" target="_blank" rel="noreferrer" className="-mt-2 flex h-11 w-fit items-center text-sm font-semibold text-link underline">
        Đọc đủ: quyền riêng tư (mở thẻ mới)
      </a>
      {/* Ô đồng ý nằm ngay sau ba điều, không dính đáy: bấm tạo mà chưa tick thì trình duyệt cuộn tới đây. */}
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="size-5 shrink-0 scroll-mb-24 accent-primary" />
        Mình đồng ý với ba điều trên
      </label>
      <div className="sticky -bottom-4 -mx-4 space-y-2 border-t border-border bg-popover px-4 py-3">
        <Problem text={error} />
        <Button type="submit" className="h-12 w-full text-base" disabled={busy}>
          {busy ? "Đang tạo…" : "Tạo tài khoản"}
        </Button>
      </div>
    </form>
    <WithGoogle />
    </div>
  );
}

const inputOf = (account: Account): ProfileInput => ({
  name: account.name,
  birth_year: account.birth_year,
  gender: account.gender,
  likes: account.likes,
  note: account.note,
  prefs: { ...EMPTY_PREFS, ...account.prefs },
});

function SaveForm({ account, children, button }: { account: Account; children: (value: ProfileInput, set: (next: ProfileInput) => void) => React.ReactNode; button: string }) {
  const [profile, setProfile] = useState<ProfileInput>(() => inputOf(account));
  const [saved, setSaved] = useState(false);
  const queries = useQueryClient();
  const { busy, error, run } = useWork();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        void run(async () => {
          await updateProfile(profile);
          // Đổi sở thích hay công tắc cá nhân hoá thì phần đoán gu phải hỏi lại.
          await queries.invalidateQueries({ queryKey: ["me"] });
        }).then(setSaved);
      }}
    >
      {children(profile, (next) => {
        setSaved(false);
        setProfile(next);
      })}
      <Problem text={error} />
      {saved && (
        <p role="status" className="text-sm font-medium text-open">
          Đã lưu.
        </p>
      )}
      <Button type="submit" className="h-12 w-full text-base" disabled={busy}>
        {busy ? "Đang lưu…" : button}
      </Button>
    </form>
  );
}

function Profile({ account }: { account: Account }) {
  const options = useOptions();
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-2xl bg-muted p-3 text-sm">
        <dt className="text-muted-foreground">Email</dt>
        <dd className="min-w-0 break-words">{account.email}</dd>
        <dt className="text-muted-foreground">Tham gia</dt>
        <dd>{new Date(account.created_at).toLocaleDateString("vi-VN")}</dd>
        <dt className="text-muted-foreground">Đăng nhập</dt>
        <dd>{account.has_password === false ? "Bằng Google" : "Bằng mật khẩu"}</dd>
      </dl>
      <SaveForm account={account} button="Lưu hồ sơ">
        {(value, set) => (
          <>
            <BasicFields value={value} onChange={set} />
            {options.data && <GenderField value={value} options={options.data} onChange={set} />}
          </>
        )}
      </SaveForm>
    </div>
  );
}

const TASTE_NOTE = "Trợ lý dùng mấy điều này để gợi ý đúng gu. Điều bạn nói trong câu hỏi vẫn được ưu tiên hơn.";

export function Likes({ account }: { account: Account }) {
  const options = useOptions();
  if (!options.data) return <Waiting failed={options.isError} onRetry={() => void options.refetch()} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-pretty text-muted-foreground">{TASTE_NOTE} Mục nào cũng bỏ trống được.</p>
      <SaveForm account={account} button="Lưu sở thích">
        {(value, set) => (
          <>
            <PersonalField value={value} onChange={set} />
            <TasteFields value={value} options={options.data!} onChange={set} />
          </>
        )}
      </SaveForm>
      <Learned on={account.prefs?.personal !== false} />
    </div>
  );
}

/** Điều app tự đoán từ quán đã thích, và nút xoá dấu vết mà giữ lại quán thích, không thích. */
function Learned({ on }: { on: boolean }) {
  const device = useDevice();
  const profile = useProfile();
  const queries = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [cleared, setCleared] = useState(false);
  const { busy, error, run } = useWork();
  if (!device) return null;
  const likes = profile.data?.likes ?? [];
  return (
    <section aria-label="Mình đoán gu của bạn" className="space-y-2 border-t border-border pt-3 text-sm">
      <h3 className="font-heading text-lg font-semibold">Mình đoán gu của bạn</h3>
      <p className="text-pretty">
        {!on
          ? "Đang tắt gợi ý theo gu nên mình không đoán."
          : profile.isError
            ? "Chưa tải được."
            : !profile.data
              ? "Đang xem lại…"
              : likes.length
                ? `Từ ${profile.data.known} quán bạn thích, hỏi đường hay chấm cao: ${likes.join(", ")}.`
                : "Chưa đủ để đoán. Bấm thích thêm vài quán nha."}
      </p>
      {asking ? (
        <div className="space-y-2">
          <p className="text-pretty">Xoá dấu mở xem, chỉ đường, chấm sao và lượt tìm gắn với bạn? Quán thích, không thích và ghi chú vẫn còn.</p>
          <div className="flex gap-2">
            <Button
              variant="destructive"
              className="h-11 flex-1"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await forgetHistory();
                  await queries.invalidateQueries({ queryKey: ["me"] });
                }).then((done) => {
                  setCleared(done);
                  if (done) setAsking(false);
                })
              }
            >
              Xoá lịch sử
            </Button>
            <Button variant="outline" className="h-11 flex-1" onClick={() => setAsking(false)}>
              Giữ lại
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="outline"
          className="h-11"
          onClick={() => {
            setCleared(false);
            setAsking(true);
          }}
        >
          Xoá lịch sử đã ghi nhớ
        </Button>
      )}
      {cleared && (
        <p role="status" className="font-medium text-open">
          Đã xoá.
        </p>
      )}
      <Problem text={error} />
    </section>
  );
}

/** Khách chưa đăng nhập: lời kể chỉ nằm trên máy này. */
export function GuestTaste() {
  const options = useOptions();
  const about = useAbout();
  const [draft, setDraft] = useState(() => ({ ...EMPTY_ABOUT, ...about, prefs: { ...EMPTY_PREFS, ...about?.prefs } }));
  const [saved, setSaved] = useState(false);
  if (!options.data) return <Waiting failed={options.isError} onRetry={() => void options.refetch()} />;
  const change = (next: typeof draft) => {
    setSaved(false);
    setDraft(next);
  };
  const ages = (Object.entries(options.data.ages) as [AgeGroup, string][]).map(([k, v]): [AgeGroup, string] => [k, v[0].toUpperCase() + v.slice(1)]);
  return (
    <div className="space-y-4">
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        saveAbout(draft);
        setSaved(true);
      }}
    >
      <p className="text-sm text-pretty text-muted-foreground">Không bắt buộc. Lưu trên máy này, gửi cho trợ lý (dịch vụ AI bên ngoài) khi bạn hỏi.</p>
      <Chips legend="Độ tuổi" choices={ages} picked={draft.age ? [draft.age] : []} onToggle={(age) => change({ ...draft, age: draft.age === age ? null : age })} />
      <GenderField value={draft} options={options.data} onChange={change} />
      <PersonalField value={draft} onChange={change} />
      <TasteFields value={draft} options={options.data} onChange={change} />
      {saved && (
        <p role="status" className="text-sm font-medium text-open">
          Đã lưu trên máy này.
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-12 flex-1 text-base">
          Lưu sở thích
        </Button>
        {about && (
          <Button
            type="button"
            variant="outline"
            className="h-12 text-base"
            onClick={() => {
              saveAbout(null);
              setDraft({ ...EMPTY_ABOUT, prefs: EMPTY_PREFS });
              setSaved(false);
            }}
          >
            Xoá hết
          </Button>
        )}
      </div>
    </form>
    <Learned on={about?.prefs?.personal !== false} />
    </div>
  );
}

const Waiting = ({ failed, onRetry }: { failed: boolean; onRetry: () => void }) =>
  failed ? (
    <div role="alert" className="space-y-2 text-sm">
      <p>Chưa tải được, máy chủ không trả lời.</p>
      <Button className="h-11" onClick={onRetry}>
        Thử lại
      </Button>
    </div>
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      Đang tải…
    </p>
  );

function Security({ account }: { account: Account }) {
  return (
    <div className="space-y-3">
      {account.has_password === false ? <p className="rounded-2xl bg-muted p-3 text-sm text-pretty">Tài khoản này đăng nhập bằng Google, không có mật khẩu riêng trong app.</p> : <PasswordForm />}
      <Button variant="outline" className="h-12 w-full gap-2 text-base" onClick={() => void logout()}>
        <LogOut aria-hidden className="size-5" /> Đăng xuất
      </Button>
      <DeleteForm google={account.has_password === false} />
    </div>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, run } = useWork();
  return (
    <section aria-label="Đổi mật khẩu" className="space-y-3 rounded-2xl border border-border p-3">
      <h3 className="font-heading text-lg font-semibold">Đổi mật khẩu</h3>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setDone(false);
          void run(() => changePassword(current, next)).then((ok) => {
            if (!ok) return;
            setCurrent("");
            setNext("");
            setDone(true);
          });
        }}
      >
        <label className={LABEL}>
          Mật khẩu hiện tại
          <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className={FIELD} />
        </label>
        <label className={LABEL}>
          Mật khẩu mới (từ 8 ký tự)
          <input type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className={FIELD} />
        </label>
        <Problem text={error} />
        {done && (
          <p role="status" className="text-sm font-medium text-open">
            Đã đổi mật khẩu. Các máy khác phải đăng nhập lại.
          </p>
        )}
        <Button type="submit" variant="outline" className="h-11 w-full" disabled={busy}>
          Đổi mật khẩu
        </Button>
      </form>
    </section>
  );
}

function DeleteForm({ google }: { google: boolean }) {
  const options = useOptions();
  const [password, setPassword] = useState("");
  const { busy, error, run } = useWork();
  const client = options.data?.google_client_id;
  return (
    <details className="rounded-2xl border border-border px-3">
      <summary className="flex min-h-12 cursor-pointer items-center text-sm font-semibold text-destructive">Xoá tài khoản</summary>
      <form
        className="space-y-3 pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => deleteAccount({ password }));
        }}
      >
        <p className="text-sm text-pretty">Xoá luôn hồ sơ, quán thích và không thích, ghi chú, lịch sử hỏi, đánh giá và ảnh. Không lấy lại được.</p>
        {google ? (
          <>
            <p className="text-sm font-semibold">Bấm nút Google bên dưới là xoá ngay, không hỏi lại.</p>
            {client && <GoogleButton clientId={client} onCredential={(credential) => void run(() => deleteAccount({ credential }))} />}
            <Problem text={error} />
          </>
        ) : (
          <>
            <label className={LABEL}>
              Nhập mật khẩu để xác nhận
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={FIELD} />
            </label>
            <Problem text={error} />
            <Button type="submit" variant="destructive" className="h-11 w-full" disabled={busy}>
              Xoá vĩnh viễn
            </Button>
          </>
        )}
      </form>
    </details>
  );
}

const STATUS = { pending: "Đang chờ duyệt", approved: "Đã hiện", rejected: "Không được duyệt" };

const SENT = { pending: "Đang chờ duyệt", approved: "Đã lên bản đồ", rejected: "Không được duyệt" };

/** Quán bạn đã gửi vì bản đồ chưa có. Còn chờ duyệt thì sửa được. */
function SentPlaces({ email, onEdit }: { email: string; onEdit?: (item: Mine) => void }) {
  const sent = useQuery({ queryKey: ["my-suggestions", email], queryFn: listMine, retry: false });
  if (!sent.data?.length) return null;
  return (
    <section aria-labelledby="sent-title" className="mt-4 border-t border-border pt-4">
      <h3 id="sent-title" className="font-heading text-lg font-bold">
        Phiếu đã gửi
      </h3>
      <p className="text-sm text-muted-foreground">Quán bạn thêm vì bản đồ chưa có. Còn chờ duyệt thì bạn sửa được.</p>
      <ul>
        {sent.data.map((item) => (
          <li key={item.id} className="space-y-1 border-t border-border py-3 first:border-t-0">
            <p className="font-heading text-lg leading-snug font-semibold break-words">{item.name}</p>
            <p className="flex flex-wrap items-center gap-x-3 text-sm">
              <Stars value={item.rating} />
              <span className="text-muted-foreground">
                {kindName(item.category, item.kind_note)} · {new Date(item.created_at).toLocaleDateString("vi-VN")}
              </span>
              <span className="font-medium">{SENT[item.status]}</span>
            </p>
            {item.text && <p className="text-sm break-words whitespace-pre-line">{item.text}</p>}
            {item.status === "pending" && onEdit && (
              <Button variant="outline" className="h-11" onClick={() => onEdit(item)}>
                Sửa phiếu này
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MyReviews({ email, onPlace, onEdit }: { email: string; onPlace: (id: string) => void; onEdit?: (item: Mine) => void }) {
  const reviews = useQuery({ queryKey: ["my-reviews", email], queryFn: myReviews });
  const sent = <SentPlaces email={email} onEdit={onEdit} />;
  if (reviews.isPending) return <p className="text-sm text-muted-foreground">Đang tải đánh giá…</p>;
  if (reviews.isError)
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p>Chưa tải được đánh giá của bạn.</p>
        <Button className="h-11" onClick={() => void reviews.refetch()}>
          Thử lại
        </Button>
      </div>
    );
  if (!reviews.data.length)
    return (
      <>
        <p className="py-4 text-center text-sm text-pretty text-muted-foreground">Chưa có đánh giá nào gửi từ tài khoản này. Mở một quán rồi bấm &quot;Viết đánh giá&quot; nhé.</p>
        {sent}
      </>
    );
  return (
    <>
    <ul>
      {reviews.data.map((review) => (
        <li key={review.id} className="space-y-1 border-t border-border py-3 first:border-t-0 first:pt-0">
          <button type="button" onClick={() => onPlace(review.place_id)} className="font-heading flex min-h-11 w-full items-center text-left text-lg font-semibold text-link underline">
            {review.place_name}
          </button>
          <p className="flex flex-wrap items-center gap-x-3 text-sm">
            <Stars value={review.rating} />
            <span className="text-muted-foreground">{new Date(review.created_at).toLocaleDateString("vi-VN")}</span>
            <span className="font-medium">{STATUS[review.status]}</span>
          </p>
          {review.text && <p className="text-sm break-words whitespace-pre-line">{review.text}</p>}
          {review.status === "approved" && review.photos.length > 0 && (
            <div className="flex gap-2 overflow-x-auto">
              {review.photos.map((name) => (
                <img key={name} src={photoUrl(name)} alt={`Ảnh bạn gửi ở ${review.place_name}`} loading="lazy" className="size-20 shrink-0 rounded-xl object-cover" />
              ))}
            </div>
          )}
          {review.status !== "approved" && review.photos.length > 0 && <p className="text-sm text-muted-foreground">{review.photos.length} ảnh kèm theo</p>}
        </li>
      ))}
    </ul>
    {sent}
    </>
  );
}
