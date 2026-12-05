#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""校验 MarkEditor 发布包并生成 SHA256SUMS.txt。

检查每个平台的归档完整性、包内二进制名/权限、可执行文件格式和 README，
避免“构建成功但包内容不对”的资产进入 Release。
"""
import argparse
import hashlib
import io
import os
import sys
import tarfile
import zipfile

TARGETS = [
    ("windows-x64", "zip", "pe", "{app}.exe"),
    ("macos-x64", "targz", "macho", "{app}"),
    ("macos-arm64", "targz", "macho", "{app}"),
    ("macos-universal", "targz", "macho", "{app}"),
    ("linux-x64", "targz", "elf", "{app}"),
    ("linux-arm64", "targz", "elf", "{app}"),
    ("linux-armhf", "targz", "elf", "{app}"),
]

MACHO_MAGICS = {
    b"\xfe\xed\xfa\xce", b"\xce\xfa\xed\xfe",
    b"\xfe\xed\xfa\xcf", b"\xcf\xfa\xed\xfe",
    b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca",
}


def file_kind(data):
    if data[:2] == b"MZ":
        return "pe"
    if data[:4] == b"\x7fELF":
        return "elf"
    if data[:4] in MACHO_MAGICS:
        return "macho"
    return "unknown"


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest().upper()


def check_zip(path, binary_name, expected_kind, app):
    errors = []
    with zipfile.ZipFile(path) as z:
        bad = z.testzip()
        if bad:
            errors.append("zip 损坏: " + bad)
        names = set(z.namelist())
        if binary_name not in names:
            errors.append("缺少二进制: " + binary_name)
        if "README.txt" not in names:
            errors.append("缺少 README.txt")
        if binary_name in names:
            data = z.read(binary_name)
            if len(data) < 512 * 1024:
                errors.append("二进制过小: %d bytes" % len(data))
            kind = file_kind(data)
            if kind != expected_kind:
                errors.append("二进制格式 %s，预期 %s" % (kind, expected_kind))
    return errors


def check_targz(path, binary_name, expected_kind, app):
    errors = []
    with tarfile.open(path, "r:gz") as t:
        members = {m.name: m for m in t.getmembers()}
        if binary_name not in members:
            errors.append("缺少二进制: " + binary_name)
        if "README.txt" not in members:
            errors.append("缺少 README.txt")
        m = members.get(binary_name)
        if m:
            if (m.mode & 0o777) != 0o755:
                errors.append("二进制权限 %o，预期 755" % (m.mode & 0o777))
            data = t.extractfile(m).read()
            if len(data) < 512 * 1024:
                errors.append("二进制过小: %d bytes" % len(data))
            kind = file_kind(data)
            if kind != expected_kind:
                errors.append("二进制格式 %s，预期 %s" % (kind, expected_kind))
    return errors


def main():
    ap = argparse.ArgumentParser(description="校验 MarkEditor 发布归档")
    ap.add_argument("--dir", default="dist/release")
    ap.add_argument("--version", required=True)
    ap.add_argument("--app-name", default="MarkEditor")
    ap.add_argument("--extra", action="append", default=[], help="额外参与校验和的发布资产（相对 --dir）")
    ap.add_argument("--no-sums", action="store_true", help="不生成 SHA256SUMS.txt")
    args = ap.parse_args()

    errors = []
    hashes = []
    for plat, kind, expected_kind, binary_tpl in TARGETS:
        name = "{app}-{version}-{plat}.{ext}".format(
            app=args.app_name, version=args.version, plat=plat,
            ext="zip" if kind == "zip" else "tar.gz",
        )
        path = os.path.join(args.dir, name)
        binary_name = binary_tpl.format(app=args.app_name)
        if not os.path.isfile(path):
            errors.append("缺少归档: " + name)
            continue
        try:
            if kind == "zip":
                errs = check_zip(path, binary_name, expected_kind, args.app_name)
            else:
                errs = check_targz(path, binary_name, expected_kind, args.app_name)
        except Exception as e:
            errs = ["读取失败: " + repr(e)]
        digest = sha256(path)
        hashes.append((digest, name))
        if errs:
            errors.extend(name + ": " + e for e in errs)
        else:
            print("OK  %-42s %10d bytes  sha256=%s" % (name, os.path.getsize(path), digest))

    if len(hashes) != len(TARGETS):
        errors.append("归档数量 %d，预期 %d" % (len(hashes), len(TARGETS)))

    for name in args.extra:
        path = os.path.join(args.dir, name)
        if not os.path.isfile(path):
            errors.append("缺少额外资产: " + name)
            continue
        digest = sha256(path)
        hashes.append((digest, name))
        print("OK  %-42s %10d bytes  sha256=%s" % (name, os.path.getsize(path), digest))

    if not args.no_sums and hashes:
        sums = os.path.join(args.dir, "SHA256SUMS.txt")
        with open(sums, "w", encoding="utf-8", newline="\n") as f:
            for digest, name in sorted(hashes, key=lambda x: x[1]):
                f.write("%s  %s\n" % (digest, name))
        print("WROTE", sums)

    if errors:
        for e in errors:
            print("ERROR:", e, file=sys.stderr)
        sys.exit(1)
    print("DONE: %d assets verified" % len(hashes))


if __name__ == "__main__":
    main()
