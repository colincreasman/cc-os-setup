#!/usr/bin/env python3
"""Layer VS Code settings files (JSONC) on top of each other.

  settings-overlay.py merge BASE OVERLAY... -o OUT
      Write BASE with each OVERLAY applied in order. Overlay keys replace base
      keys; when both values are objects (e.g. search.exclude) they merge key
      by key; a null value deletes the key. OUT may be BASE.
  settings-overlay.py diff BASE CURRENT -o OVERLAY
      Write the overlay that turns BASE into CURRENT.

Use "-" for BASE to read it from stdin, e.g. `git show HEAD:settings.json`.
Comments in the inputs are dropped from the output.
"""
import argparse
import json
import os
import sys


def strip_jsonc(text):
    out, i, n = [], 0, len(text)
    while i < n:
        c = text[i]
        if c == '"':
            j = i + 1
            while j < n and text[j] != '"':
                j += 2 if text[j] == "\\" else 1
            out.append(text[i : j + 1])
            i = j + 1
        elif text.startswith("//", i):
            while i < n and text[i] != "\n":
                i += 1
        elif text.startswith("/*", i):
            i = text.find("*/", i + 2)
            i = n if i < 0 else i + 2
        elif c in "}]":
            k = len(out) - 1
            while k >= 0 and out[k].isspace():
                k -= 1
            if k >= 0 and out[k] == ",":
                out[k] = ""
            out.append(c)
            i += 1
        else:
            out.append(c)
            i += 1
    return "".join(out)


def load_jsonc(text):
    return json.loads(strip_jsonc(text))


def merge(team, overlay):
    result = dict(team)
    for key, value in overlay.items():
        if value is None:
            result.pop(key, None)
        elif isinstance(value, dict) and isinstance(result.get(key), dict):
            merged = dict(result[key])
            for k, v in value.items():
                if v is None:
                    merged.pop(k, None)
                else:
                    merged[k] = v
            result[key] = merged
        else:
            result[key] = value
    return result


def diff(team, current):
    overlay = {}
    for key, value in current.items():
        base = team.get(key)
        if isinstance(value, dict) and isinstance(base, dict):
            sub = {k: v for k, v in value.items() if base.get(k, object()) != v}
            sub.update({k: None for k in base if k not in value})
            if sub:
                overlay[key] = sub
        elif key not in team or base != value:
            overlay[key] = value
    overlay.update({k: None for k in team if k not in current})
    return overlay


def read(path):
    text = sys.stdin.read() if path == "-" else open(path).read()
    return load_jsonc(text)


def write(path, data, header):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        for line in header:
            f.write(f"// {line}\n")
        json.dump(data, f, indent=4)
        f.write("\n")
    if os.path.islink(path):
        os.remove(path)
    os.replace(tmp, path)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("merge")
    m.add_argument("base")
    m.add_argument("overlays", nargs="+")
    m.add_argument("-o", "--out", required=True)
    m.add_argument("--header", action="append", default=[], help="comment line for the top of OUT")
    d = sub.add_parser("diff")
    d.add_argument("base")
    d.add_argument("current")
    d.add_argument("-o", "--out", required=True)
    d.add_argument("--header", action="append", default=[])
    args = parser.parse_args()

    if args.cmd == "merge":
        result = read(args.base) if os.path.exists(args.base) or args.base == "-" else {}
        for path in args.overlays:
            result = merge(result, read(path))
    else:
        result = diff(read(args.base), read(args.current))
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    write(args.out, result, args.header)
    print(f"settings-overlay: wrote {args.out} ({len(result)} keys)")


if __name__ == "__main__":
    main()
