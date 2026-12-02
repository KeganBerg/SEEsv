"""Build data/zips.json from the `zipcodes` package (pip install zipcodes).

Output shape: {"v": <package version>, "s": {STATE: {CITY: "std zips|other zips"}}}
- CITY is upper-cased, punctuation-normalized (see norm_city; the page uses the same rule).
- Standard delivery ZIPs come before the "|", PO Box / unique / military ZIPs after it.
- A city's acceptable alternate names point at the same ZIPs.
"""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import zipcodes


def norm_city(name: str) -> str:
    s = name.upper().replace("&", " AND ")
    s = re.sub(r"[.'`’]", "", s)
    s = re.sub(r"[^A-Z0-9]+", " ", s).strip()
    s = re.sub(r"^SAINT ", "ST ", s)
    s = re.sub(r"^FORT ", "FT ", s)
    s = re.sub(r"^MOUNT ", "MT ", s)
    return s


def main(out: Path) -> None:
    std = defaultdict(lambda: defaultdict(set))
    other = defaultdict(lambda: defaultdict(set))
    for z in zipcodes.list_all():
        if not z["active"]:
            continue
        bucket = std if z["zip_code_type"] == "STANDARD" else other
        for name in [z["city"], *z["acceptable_cities"]]:
            bucket[z["state"]][norm_city(name)].add(z["zip_code"])

    states = {}
    for st in sorted(set(std) | set(other)):
        cities = {}
        for city in sorted(set(std[st]) | set(other[st])):
            s = sorted(std[st][city])
            o = sorted(other[st][city] - std[st][city])
            cities[city] = " ".join(s) + ("|" + " ".join(o) if o else "")
        states[st] = cities

    version = getattr(zipcodes, "__version__", "unknown")
    out.write_text(json.dumps({"v": version, "s": states}, separators=(",", ":")))
    print(f"wrote {out} ({out.stat().st_size // 1024} KB, {sum(len(c) for c in states.values())} city entries)")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "data/zips.json"))
