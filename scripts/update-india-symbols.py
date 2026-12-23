"""Generate the Indian name and ticker reference catalogue from its CC0 source."""

import csv
import io
import json
import re
import sys
from pathlib import Path
from urllib.request import urlopen

REVISION = "4de45b15f4100661960aa87bd514a03ad743c8c8"
SOURCE = (
    "https://huggingface.co/datasets/kjhq/India-Stock-Symbols-and-Metadata"
    f"/resolve/{REVISION}/india.csv"
)
OUTPUT = Path(__file__).resolve().parent.parent / "screener" / "india-listings.js"
SYMBOL = re.compile(r"[A-Z0-9][A-Z0-9&._-]{0,15}\Z")


def load_csv():
    if len(sys.argv) > 1:
        return Path(sys.argv[1]).read_text(encoding="utf-8-sig")
    with urlopen(SOURCE, timeout=20) as response:
        return response.read().decode("utf-8-sig")


def main():
    reader = csv.DictReader(io.StringIO(load_csv()))
    if not {"name", "ticker", "market"}.issubset(reader.fieldnames or []):
        raise ValueError("Unexpected India symbol directory header")

    listings = {}
    for row in reader:
        venue = row["market"].strip().upper()
        symbol = row["ticker"].strip().upper()
        name = row["name"].strip()
        if venue in {"NSE", "BSE"} and SYMBOL.fullmatch(symbol) and name:
            listings[(venue, symbol)] = name

    if not listings:
        raise ValueError("No usable NSE or BSE listings found")

    rows = [
        "  " + json.dumps([venue, symbol, name], ensure_ascii=False)
        for (venue, symbol), name in sorted(listings.items())
    ]
    OUTPUT.write_text(
        "// Generated from the CC0 India Stock Symbols & Company Metadata snapshot (2025-09-20).\n"
        "// Source revision: " + REVISION + "\n"
        "export const indiaListings = [\n" + ",\n".join(rows) + "\n];\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(rows)} NSE and BSE symbol records")


if __name__ == "__main__":
    main()
