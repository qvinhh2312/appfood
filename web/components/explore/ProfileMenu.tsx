"use client";

import { Download, FileText, Heart, ListChecks, LogIn, LogOut, ShieldCheck, Star, UserPlus, UserRound, type LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useState } from "react";
import { logout, useAccount } from "@/lib/account";
import { useInstall } from "@/lib/install";
import type { Section } from "./AccountDialog";
import { InstallDialog } from "./InstallDialog";

const ITEM = "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-base outline-none select-none data-highlighted:bg-muted";

/** Bấm nút cá nhân thì xổ ra một bảng chọn ngắn ngay bên dưới. */
export function ProfileMenu({ onOpen, className }: { onOpen: (section: Section) => void; className: string }) {
  const account = useAccount();
  const { how, install } = useInstall();
  const [steps, setSteps] = useState(false);
  const label = account ? `Hồ sơ của ${account.name}` : "Tài khoản và sở thích";

  const entry = (section: Section, text: string, Icon: LucideIcon) => (
    <DropdownMenu.Item className={ITEM} onSelect={() => onOpen(section)}>
      <Icon aria-hidden className="size-5 text-muted-foreground" /> {text}
    </DropdownMenu.Item>
  );

  return (
    <>
    {steps && <InstallDialog onClose={() => setSteps(false)} />}
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-label={label} title={label} className={`pointer-events-auto flex shrink-0 items-center justify-center ${className}`}>
          {account ? (
            <span aria-hidden className="font-heading text-base leading-[1.35] font-bold uppercase">
              {[...account.name][0]}
            </span>
          ) : (
            <UserRound aria-hidden className="size-5" />
          )}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-60 w-72 max-w-[calc(100vw-24px)] origin-(--radix-dropdown-menu-content-transform-origin) rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-2xl duration-150 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-top-2"
        >
          <DropdownMenu.Label className="px-3 py-2">
            <span className="font-heading block truncate text-lg font-semibold">{account ? account.name : "Bạn đang là khách"}</span>
            <span className="block text-sm break-words text-muted-foreground">{account ? account.email : "Không đăng nhập vẫn tìm quán được."}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Separator className="mx-1 my-1 h-px bg-border" />
          <DropdownMenu.Item asChild>
            <a href="/cham" className={ITEM}>
              <ListChecks aria-hidden className="size-5 text-muted-foreground" /> Chấm quán bạn đã đến
            </a>
          </DropdownMenu.Item>
          {account ? (
            <>
              {entry("profile", "Hồ sơ cá nhân", UserRound)}
              {entry("likes", "Sở thích và nhu cầu", Heart)}
              {entry("reviews", "Đánh giá của bạn", Star)}
              {entry("security", "Mật khẩu và bảo mật", ShieldCheck)}
              <DropdownMenu.Separator className="mx-1 my-1 h-px bg-border" />
              <DropdownMenu.Item className={`${ITEM} text-destructive`} onSelect={() => void logout()}>
                <LogOut aria-hidden className="size-5" /> Đăng xuất
              </DropdownMenu.Item>
            </>
          ) : (
            <>
              {entry("login", "Đăng nhập", LogIn)}
              {entry("register", "Tạo tài khoản", UserPlus)}
              {entry("about", "Sở thích của bạn", Heart)}
            </>
          )}
          <DropdownMenu.Separator className="mx-1 my-1 h-px bg-border" />
          {how && (
            <DropdownMenu.Item className={ITEM} onSelect={() => (how === "ios" ? setSteps(true) : void install())}>
              <Download aria-hidden className="size-5 text-muted-foreground" /> Cài vào điện thoại
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item asChild>
            <a href="/rieng-tu" className={ITEM}>
              <FileText aria-hidden className="size-5" /> Quyền riêng tư
            </a>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
    </>
  );
}
