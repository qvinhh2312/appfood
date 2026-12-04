"use client";

import { useEffect, useRef, useState } from "react";

const SCRIPT = "https://accounts.google.com/gsi/client";

type GoogleId = {
  initialize: (config: { client_id: string; callback: (response: { credential: string }) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
};
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let loading: Promise<void> | null = null;

/** Mã của Google chỉ tải khi người dùng mở phần đăng nhập. */
function load(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("blocked"));
    };
    document.head.append(script);
  });
  return loading;
}

export function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
  const slot = useRef<HTMLDivElement>(null);
  const latest = useRef(onCredential);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    latest.current = onCredential;
  });
  useEffect(() => {
    let gone = false;
    load().then(
      () => {
        const id = window.google?.accounts.id;
        const node = slot.current;
        if (gone || !id || !node) return;
        id.initialize({ client_id: clientId, callback: ({ credential }) => latest.current(credential) });
        id.renderButton(node, { theme: "outline", size: "large", shape: "pill", text: "continue_with", locale: "vi", width: Math.min(400, node.clientWidth) });
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [clientId]);
  if (failed)
    return (
      <p role="alert" className="text-sm text-destructive">
        Chưa tải được nút Google. Bạn kiểm tra mạng rồi mở lại nhé.
      </p>
    );
  return <div ref={slot} className="flex min-h-11 w-full justify-center" />;
}
