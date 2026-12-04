"use client";

import { X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EMPTY_ABOUT, EMPTY_PREFS, saveAbout, updateProfile, useAbout, useAccount, type Account, type Options } from "@/lib/account";
import { toggle } from "@/lib/questions";
import { Chips, useOptions } from "./AboutFields";

const KEY = "appfood.hoi-gu";
const PURPOSES = ["do_an_ngon", "lam_viec", "chup_anh", "nhau"];
const SPACES = ["yen_tinh", "soi_dong", "ngoai_troi", "sang_trong"];

const listeners = new Set<() => void>();
const dismissed = () => localStorage.getItem(KEY) === "xong";
function dismiss() {
  localStorage.setItem(KEY, "xong");
  listeners.forEach((tell) => tell());
}
const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

/** Người mới được mời trả lời 3 câu. Bỏ qua được, và chỉ mời một lần. */
export function FirstAsk() {
  // Máy chủ dựng trang thì coi như đã bỏ qua, để thẻ không nhấp nháy.
  const done = useSyncExternalStore(subscribe, dismissed, () => true);
  const account = useAccount();
  const about = useAbout();
  const options = useOptions();
  const [open, setOpen] = useState(false);
  const told = account ? account.likes.length > 0 || !!account.prefs?.budget : about !== null;
  if (done || told || !options.data) return null;
  return (
    <>
      <div className="enamel pointer-events-auto mx-auto flex w-fit max-w-full items-center rounded-full bg-card text-card-foreground">
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 min-w-0 pl-4 text-left text-xs font-semibold">
          Mới tới? Kể gu trong 3 câu
        </button>
        <button type="button" aria-label="Bỏ qua 3 câu hỏi" onClick={dismiss} className="flex size-11 shrink-0 items-center justify-center rounded-full">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      {open && <Questions account={account} options={options.data} onClose={() => setOpen(false)} />}
    </>
  );
}

function Questions({ account, options, onClose }: { account: Account | null; options: Options; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [likes, setLikes] = useState<string[][]>([[], []]);
  const [budget, setBudget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = (codes: string[]) => codes.map((code): [string, string] => [code, options.likes[code]]);
  const choose = (at: number, code: string) => setLikes((all) => all.map((list, i) => (i === at ? toggle(list, code) : list)));
  const asks = [
    { title: "Bạn hay đi để làm gì?", body: <Chips legend="Chọn được nhiều" choices={pick(PURPOSES)} picked={likes[0]} onToggle={(c) => choose(0, c)} /> },
    {
      title: "Một người một bữa thường chi khoảng?",
      body: <Chips legend="Chọn một" choices={Object.entries(options.budgets)} picked={budget ? [budget] : []} onToggle={(b) => setBudget(budget === b ? null : b)} />,
    },
    { title: "Bạn thích không gian thế nào?", body: <Chips legend="Chọn được nhiều" choices={pick(SPACES)} picked={likes[1]} onToggle={(c) => choose(1, c)} /> },
  ];

  const finish = async (answers: string[][], money: string | null) => {
    const chosen = answers.flat();
    if (chosen.length || money) {
      setBusy(true);
      setError(null);
      try {
        if (account) {
          const { name, birth_year, gender, note } = account;
          const prefs = { ...EMPTY_PREFS, ...account.prefs, budget: money ?? account.prefs?.budget ?? null };
          await updateProfile({ name, birth_year, gender, note, likes: [...new Set([...account.likes, ...chosen])], prefs });
        } else saveAbout({ ...EMPTY_ABOUT, likes: chosen, prefs: { ...EMPTY_PREFS, budget: money } });
      } catch (failed) {
        setError((failed as Error).message);
        setBusy(false);
        return;
      }
    }
    dismiss();
    onClose();
  };
  const next = (answers = likes, money = budget) => (step < asks.length - 1 ? setStep(step + 1) : void finish(answers, money));
  const skip = () => {
    if (step === 1) {
      setBudget(null);
      return next(likes, null);
    }
    const cleared = likes.map((list, i) => (i === (step === 0 ? 0 : 1) ? [] : list));
    setLikes(cleared);
    next(cleared);
  };

  return (
    <Dialog open onOpenChange={(shown) => !shown && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[92dvh] gap-3 overflow-y-auto rounded-3xl sm:max-w-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm text-muted-foreground">
              Câu {step + 1}/{asks.length}
            </p>
            <DialogTitle className="font-heading text-xl leading-snug font-bold">{asks[step].title}</DialogTitle>
          </div>
          <Button variant="ghost" className="-mr-2 size-11 shrink-0 rounded-full" aria-label="Đóng 3 câu hỏi" onClick={onClose}>
            <X className="size-5" />
          </Button>
        </div>
        <DialogDescription className="text-sm text-pretty">
          {account ? "Lưu vào tài khoản" : "Lưu trên máy này"}, trợ lý (dịch vụ AI bên ngoài) nhận khi bạn hỏi. Sửa hay xoá ở nút cá nhân, mục Sở thích.
        </DialogDescription>
        {asks[step].body}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button variant="ghost" className="h-12 text-base" disabled={busy} onClick={skip}>
            Bỏ qua câu này
          </Button>
          <Button className="h-12 flex-1 text-base" disabled={busy} onClick={() => next()}>
            {busy ? "Đang lưu…" : step < asks.length - 1 ? "Tiếp" : "Xong"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
