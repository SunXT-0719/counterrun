"""Recreate just the two measured columns from the public, synthetic Q8 experiment."""
import hashlib
import json
import sys
from pathlib import Path

DIGEST = "68e8bb32d34761813cb331fbe866096e9a1b4b62c49a92791677c74b748738a9"


def ms(ns):
    return f"{ns // 1_000_000}.{ns % 1_000_000:06d}"


def project(raw):
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Check the linked source revision")
    rows = ["pair,first,a_ms,b_ms"]
    for line in raw.splitlines():
        block = json.loads(line)
        if (block["history"], block["chunk"]) != (128, 16):
            continue
        seed = block["seed"]
        for rep in range(12):
            trials = [t for t in block["trials"] if t["rep"] == rep]
            order = "".join(t["arm"] for t in trials)
            if sorted(order) != list("ABCD") or any(t["order"] != order for t in trials):
                raise ValueError("Not a four-arm block")
            a, b = [next(t for t in trials if t["arm"] == f) for f in "BD"]
            first = "A" if order.index("B") < order.index("D") else "B"
            rows.append(f"s{seed}-r{rep:02d},{first},{ms(a['ns'])},{ms(b['ns'])}")
    if len(rows) != 25:
        raise ValueError("Expected 24 matched blocks")
    return "\n".join(rows) + "\n"


if __name__ == "__main__":
    sys.stdout.write(project(Path(sys.argv[1]).read_bytes()))
