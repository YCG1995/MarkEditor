#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Neutralinojs 构建产物分平台打包脚本。

把 neu build --release --embed-resources 产出的 7 个自包含二进制，
按平台分别打成可分发压缩包：
  - Windows: .zip（内 <app>.exe + README.txt，最高压缩）
  - macOS / Linux: .tar.gz（内 <app> 权限 0755 + README.txt 0644）

用法：
  python pack_platforms.py --version 1.0.1 \
      --src dist/MarkEditor --out dist/release \
      --app-name MarkEditor

输出：
  <out>/<app>-<version>-windows-x64.zip
  <out>/<app>-<version>-macos-x64.tar.gz
  <out>/<app>-<version>-macos-arm64.tar.gz
  <out>/<app>-<version>-macos-universal.tar.gz
  <out>/<app>-<version>-linux-x64.tar.gz
  <out>/<app>-<version>-linux-arm64.tar.gz
  <out>/<app>-<version>-linux-armhf.tar.gz
"""
import argparse
import io
import os
import sys
import tarfile
import zipfile

# (源文件名, 平台后缀, 包内二进制名, 格式)
TARGETS = [
    ("{app}-win_x64.exe",   "windows-x64",     "{app}.exe", "zip"),
    ("{app}-mac_x64",       "macos-x64",       "{app}",     "targz"),
    ("{app}-mac_arm64",     "macos-arm64",     "{app}",     "targz"),
    ("{app}-mac_universal", "macos-universal", "{app}",     "targz"),
    ("{app}-linux_x64",     "linux-x64",       "{app}",     "targz"),
    ("{app}-linux_arm64",   "linux-arm64",     "{app}",     "targz"),
    ("{app}-linux_armhf",   "linux-armhf",     "{app}",     "targz"),
]

DEFAULT_README = """{app} {version} - 离线应用（单文件、自包含、使用系统 WebView）
================================================================

【Windows】
  解压后双击 {app}.exe 即可运行。

【macOS / Linux】
  打开终端，进入本目录后执行：
      chmod +x {app}
      ./{app}
  - macOS 首次若提示"无法验证开发者"：系统设置 -> 隐私与安全性 -> 仍要打开。
  - Linux 需系统带 WebKitGTK（Ubuntu: sudo apt install libwebkit2gtk-4.1-0）。

说明：本程序使用系统自带 WebView，自包含单文件，无需安装。
"""


def make_readme(app, version, custom_path=None):
    if custom_path and os.path.isfile(custom_path):
        with open(custom_path, "r", encoding="utf-8") as f:
            return f.read().encode("utf-8")
    return DEFAULT_README.format(app=app, version=version).encode("utf-8")


def pack_one(src_dir, out_dir, app, version, src_tpl, plat, inner_tpl, kind, readme_bytes):
    src_name = src_tpl.format(app=app)
    inner = inner_tpl.format(app=app)
    src = os.path.join(src_dir, src_name)
    if not os.path.isfile(src):
        print("SKIP (missing):", src_name)
        return None
    base = "{app}-{version}-{plat}".format(app=app, version=version, plat=plat)
    if kind == "zip":
        outp = os.path.join(out_dir, base + ".zip")
        with zipfile.ZipFile(outp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            z.write(src, inner)
            z.writestr("README.txt", readme_bytes)
    else:
        outp = os.path.join(out_dir, base + ".tar.gz")
        with tarfile.open(outp, "w:gz") as t:
            ti = t.gettarinfo(src, arcname=inner)
            ti.mode = 0o755
            ti.uid = ti.gid = 0
            ti.uname = ti.gname = "root"
            with open(src, "rb") as fh:
                t.addfile(ti, fh)
            ri = tarfile.TarInfo("README.txt")
            ri.size = len(readme_bytes)
            ri.mode = 0o644
            ri.uid = ri.gid = 0
            ri.uname = ri.gname = "root"
            t.addfile(ri, io.BytesIO(readme_bytes))
    return outp


def main():
    ap = argparse.ArgumentParser(description="Pack Neutralinojs binaries into per-platform archives")
    ap.add_argument("--version", required=True, help="版本号，如 1.0.1")
    ap.add_argument("--src", default="dist/MarkEditor", help="neu build 产物目录（含 7 个二进制）")
    ap.add_argument("--out", default="dist/release", help="输出目录")
    ap.add_argument("--app-name", default="MarkEditor", help="应用名（二进制名与包名前缀）")
    ap.add_argument("--readme", default=None, help="自定义 README.txt 文本文件路径（可选）")
    args = ap.parse_args()

    if not os.path.isdir(args.src):
        print("ERROR: src dir not found:", args.src, file=sys.stderr)
        sys.exit(1)
    os.makedirs(args.out, exist_ok=True)

    # 清理同版本旧包，避免新旧混杂
    for f in os.listdir(args.out):
        if f.startswith("{app}-{version}-".format(app=args.app_name, version=args.version)):
            os.remove(os.path.join(args.out, f))

    readme_bytes = make_readme(args.app_name, args.version, args.readme)
    packed = []
    for src_tpl, plat, inner_tpl, kind in TARGETS:
        outp = pack_one(args.src, args.out, args.app_name, args.version,
                        src_tpl, plat, inner_tpl, kind, readme_bytes)
        if outp:
            print("OK  {0}  {1} bytes".format(os.path.basename(outp), os.path.getsize(outp)))
            packed.append(outp)

    print("\nDONE: {0} packages -> {1}".format(len(packed), os.path.abspath(args.out)))
    if len(packed) != len(TARGETS):
        print("WARNING: expected {0} packages, got {1}".format(len(TARGETS), len(packed)),
              file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
