"use client";

import { useCallback, useEffect, useState } from "react";

const TOKEN_KEY = "appfood.adminToken";

/** Hỏi token quản trị một lần cho mỗi thẻ trình duyệt. */
export function AdminGate({ title, children }: { title: string; children: (token: string, signOut: () => void) => React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => setToken(sessionStorage.getItem(TOKEN_KEY) ?? ""), []);
  const keep = useCallback((value: string) => {
    sessionStorage.setItem(TOKEN_KEY, value);
    setToken(value);
  }, []);
  if (token === null) return null;
  return token ? children(token, () => keep("")) : <SignIn title={title} onSignIn={keep} />;
}

function SignIn({ title, onSignIn }: { title: string; onSignIn: (token: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <main className="flex h-dvh items-center justify-center p-4">
      <form
        className="w-full max-w-sm space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) onSignIn(value.trim());
        }}
      >
        <h1 className="text-lg font-semibold">{title}</h1>
        <input
          type="password"
          autoComplete="current-password"
          aria-label="Token quản trị"
          placeholder="Token quản trị (ADMIN_TOKEN)"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-12 w-full rounded-lg border border-neutral-300 px-3 text-base"
        />
        <button className="h-12 w-full rounded-lg bg-orange-600 font-medium text-white">Vào</button>
      </form>
    </main>
  );
}
