"""One-off: parse Aurora-NY-2026 CSV and rewrite lib/data/aurora-equity.ts rawRows."""
from __future__ import annotations

import csv
import json
import re
from pathlib import Path

CSV = Path(r"D:\pitch-deck\Aurora_EquityAS_Aksjebok-v9 - Aurora-NY-2026.csv")
TS = Path(r"d:\Aurora AS\lib\data\aurora-equity.ts")
COPY = Path(r"d:\Aurora AS\data\Aurora_EquityAS_Aksjebok-v9-Aurora-NY-2026.csv")

rows = list(csv.reader(CSV.open(encoding="utf-8-sig")))
transfer_names = rows[4][14:]
print("transfer columns:", list(enumerate(transfer_names)))

data: list[list[str]] = []
for r in rows[5:]:
    name = (r[4] or "").strip()
    shares_s = (r[3] or "").replace(" ", "").replace(",", "")
    if not name or shares_s in {"30000000", "100.00%"}:
        continue
    data.append(r)

print("holders", len(data))
print("sum shares", sum(int(float((r[3] or "0").replace(",", ""))) for r in data))

old = TS.read_text(encoding="utf-8")
old_names = re.findall(r'"name": "([^"]+)"', old)
new_name_only = [r[4].strip() for r in data]
old_set = set(old_names)
print("old names", len(old_names))
print("added", [n for n in new_name_only if n not in old_set])
print("removed", [n for n in old_names if n not in set(new_name_only)])

for i, h in enumerate(rows[4]):
    if h.strip() in (
        "RIP",
        "Draape",
        "Gunnar Wollmo",
        "Khalid Hussain (styrehonnorar)",
    ):
        recips = []
        for r in data:
            v = (r[i] if i < len(r) else "").strip()
            if v and v not in {"0"}:
                recips.append((r[4], r[5], v, r[3]))
        print("col", i, h, "recips", recips)


def parse_int(value: str) -> int | None:
    s = (value or "").strip().replace(" ", "").replace(",", "")
    if not s:
        return None
    n = int(float(s))
    return n


raw: list[dict] = []
for r in data:
    transfers: dict[str, int] = {}
    for i, title in enumerate(transfer_names):
        n = parse_int(r[14 + i] if 14 + i < len(r) else "")
        if n:
            transfers[f"t{i + 1:02d}"] = n
    opening = parse_int(r[13] if len(r) > 13 else "")
    shares = parse_int(r[3]) or 0
    raw.append(
        {
            "stakeText": (r[2] or "").strip() or f"{shares / 30_000_000 * 100:.2f}%",
            "shares": shares,
            "name": (r[4] or "").strip(),
            "firstName": (r[5] or "").strip(),
            "investorId": (r[6] or "").strip(),
            "address": (r[7] or "").strip(),
            "address2": (r[8] or "").strip(),
            "postalCode": (r[9] or "").strip(),
            "city": (r[10] or "").strip(),
            "country": (r[11] or "").strip(),
            "email": (r[12] or "").strip(),
            "openingShares": opening,
            "transfers": transfers,
        }
    )

print("semantic", raw[0]["shares"], raw[0]["transfers"])
COPY.write_bytes(CSV.read_bytes())
print("copied csv", COPY)
Path(r"d:\Aurora AS\data\aksjebok-ny-2026.json").write_text(
    json.dumps({"asOf": "2026-12-09", "sharesOutstanding": 30_000_000, "transferNames": transfer_names, "rows": raw}, ensure_ascii=False, indent=2),
    encoding="utf-8",
)
print("wrote json", len(raw))
