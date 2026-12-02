/** Tách các sự kiện `data: {...}` hoàn chỉnh; trả lại phần còn dở. */
export function parseSse<T>(buffer: string): { events: T[]; rest: string } {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  const events = parts
    .filter((part) => part.startsWith("data: "))
    .map((part) => JSON.parse(part.slice(6)) as T);
  return { events, rest };
}
