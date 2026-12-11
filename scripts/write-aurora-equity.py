"""Rewrite TRANSFER_COLUMNS, rawRows, asOf in lib/data/aurora-equity.ts from the parsed JSON."""
from __future__ import annotations

import json
from pathlib import Path

TS = Path(r"d:\Aurora AS\lib\data\aurora-equity.ts")
DATA = Path(r"d:\Aurora AS\data\aksjebok-ny-2026.json")
payload = json.loads(DATA.read_text(encoding="utf-8"))
names = payload["transferNames"]
rows = payload["rows"]

groups = []
for i, title in enumerate(names):
    key = f"t{i + 1:02d}"
    if i < 15:
        group = "1 oktober"
    elif i < 24:
        group = "24 oktober"
    else:
        group = "desember"
    groups.append(f'  {{ key: "{key}", title: {json.dumps(title, ensure_ascii=False)}, group: "{group}" }},')

transfer_block = "export const TRANSFER_COLUMNS = [\n" + "\n".join(groups) + "\n] as const;"

raw_lines = ["const rawRows: RawShareholder[] = ["]
for row in rows:
    raw_lines.append("  " + json.dumps(row, ensure_ascii=False) + ",")
raw_lines.append("];")
raw_block = "\n".join(raw_lines)

text = TS.read_text(encoding="utf-8")
start = text.index("export const TRANSFER_COLUMNS = [")
end = text.index("] as const;", start) + len("] as const;")
text = text[:start] + transfer_block + text[end:]

start = text.index("const rawRows: RawShareholder[] = [")
end = text.index("\n];\n\nexport type Shareholder", start) + len("\n];")
text = text[:start] + raw_block + text[end:]

text = text.replace('asOf: "2026-10-24"', 'asOf: "2026-12-09"')
text = text.replace(
    'Exact 1:1 transcription of "Aurora_EquityAS_Aksjebok-v1 - Aurora-NY-2026" Google Sheet.',
    'Exact 1:1 transcription of Aurora_EquityAS_Aksjebok-v9 tab Aurora-NY-2026 (9 December 2026).',
)
TS.write_text(text, encoding="utf-8")
print("wrote", TS, "holders", len(rows), "transfer cols", len(names))
