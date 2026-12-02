"""Mã quán trong câu trả lời: model viết [[P1]], tên thật lấy từ database.

Mã không có trong danh sách bị xoá, nên model không thể trỏ tới quán không tồn tại.
"""

import re

_REF = re.compile(r"\[\[\s*(P\d+)\s*\]\]")
# Đuôi văn bản có thể là một mã đang viết dở, phải giữ lại chờ đoạn sau.
_PARTIAL = re.compile(r"\[(\[\s*(P\d*\s*\]?)?)?$")


class Refs:
    def __init__(self, entries: list[list[str]] | None = None):
        self.entries = [list(e) for e in entries or []]  # [[place_id, tên]]

    def add(self, place_id: str, name: str) -> str:
        for index, entry in enumerate(self.entries):
            if entry[0] == place_id:
                entry[1] = name
                return f"P{index + 1}"
        self.entries.append([place_id, name])
        return f"P{len(self.entries)}"

    def get(self, ref: str) -> list[str] | None:
        match = re.fullmatch(r"P(\d+)", ref.strip())
        index = int(match.group(1)) - 1 if match else -1
        return self.entries[index] if 0 <= index < len(self.entries) else None

    def render(self, text: str) -> str:
        def name(match: re.Match) -> str:
            entry = self.get(match.group(1))
            return entry[1] if entry else ""

        return _REF.sub(name, text)


class RefStream:
    def __init__(self, refs: Refs):
        self.refs = refs
        self.buffer = ""

    def feed(self, text: str) -> str:
        self.buffer = self.refs.render(self.buffer + text)
        partial = _PARTIAL.search(self.buffer)
        cut = partial.start() if partial else len(self.buffer)
        ready, self.buffer = self.buffer[:cut], self.buffer[cut:]
        return ready

    def flush(self) -> str:
        rest, self.buffer = self.buffer, ""
        return rest
