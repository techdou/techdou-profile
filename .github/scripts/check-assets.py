#!/usr/bin/env python3
"""资源引用完整性校验：扫描页面与脚本里引用的本地资源路径，以及 ES 模块之间的相对 import，逐一核对存在。

在 deploy workflow 的 rsync 之前运行：缺一个文件就部署失败，防止"删了素材但代码还在引用"
这类回归直接上线。本地也可以直接跑：python3 .github/scripts/check-assets.py
"""
import os
import re
import subprocess
import sys

# 校验范围：所有引用本地资源的源文件（按文件所在目录解析相对路径）
SCAN_FILES = [
    'index.html',
    'resume.html',
    'pet/pet.html',
    'css/common.css',
    'css/fonts.css',
    'js/theatre.js',
    'pet/pet.js',
]

# 抓取引号或 url() 里的相对路径引用：
#   HTML: src="assets/logo.svg" href="js/theatre.js"
#   CSS:  url("assets/motifs/x.webp") / url(assets/motifs/x.webp)
#   JS:   './assets/model/小豆.glb'
REF_RE = re.compile(
    r'''(?:
        (?:"|'|\()\s*(?:\./|\.\./)*          # 开引号或 url( 前缀，可带 ./ 
        (assets|pet|vendor|js|css)/[^\s"'`)\)]+   # 目录前缀 + 路径体
    )''',
    re.VERBOSE,
)

# 补充：JSON-LD / importmap 里不带引号前缀上下文的路径（importmap "three": "./vendor/..."）已覆盖，
# 但 HTML 注释等位置不会被误抓：路径必须以白名单目录开头。
WHITELIST_PREFIXES = ('assets/', 'pet/', 'vendor/', 'js/', 'css/')

# 只存在于正式域名源站、有意不进仓库的文件：仓库和 GitHub Pages 上没有它们属于预期，
# 引用校验跳过；但它们一旦被 git 跟踪就算失败（会随仓库进 GitHub、被同步到 Pages）。
SERVER_ONLY = {
    'assets/douxiulu_resume.pdf',  # 简历 PDF，仅 profile.techdou.com 提供
}

# ES 模块之间的相对 import（vendor/ 与 js/ 下的 .js 按文件自身目录解析）：
#   import { X } from '../utils/BufferGeometryUtils.js'   import('./x.js')
IMPORT_RE = re.compile(r'''(?:from\s*|import\s*\(\s*|import\s*)[ \t\n]*['"](\.{1,2}/[^'"]+)['"]''')


def module_files():
    """vendor/ 与 js/ 下全部 .js 模块。"""
    for top in ('vendor', 'js'):
        for dirpath, _, filenames in os.walk(top):
            for name in filenames:
                if name.endswith('.js'):
                    yield os.path.join(dirpath, name).replace(os.sep, '/')


def extract_refs(path):
    text = open(path, encoding='utf-8').read()
    refs = set()
    for m in REF_RE.finditer(text):
        ref = m.group(0)
        # 去掉前置引号/( 和可选的 ./
        ref = ref.lstrip('(\'"').strip()
        if ref.startswith('./'):
            ref = ref[2:]
        # 去掉 cache-busting query（pet.js 的 ?v=N）
        ref = ref.split('?')[0]
        # CSS 里的上级目录引用（url("../assets/...")）保留 ../，由调用方按文件所在目录解析
        if not ref.startswith(WHITELIST_PREFIXES) and not ref.startswith('../'):
            continue
        refs.add(ref)
    return refs


def main():
    missing = []
    checked = 0
    skipped = 0
    for scan in SCAN_FILES:
        if not os.path.exists(scan):
            print(f'ERROR: scan target missing: {scan}')
            missing.append(scan)
            continue
        # HTML src/href 与 JS 运行时 fetch 相对页面（项目根）；CSS url() 相对自身目录
        base = os.path.dirname(scan) or '.'
        if scan.endswith(('.html', '.js')):
            base = '.'
        if scan == 'pet/pet.js':
            base = 'pet'  # pet.js 的资源 URL 相对 pet.html（在 pet/ 内）解析
        for ref in sorted(extract_refs(scan)):
            if ref in SERVER_ONLY:
                skipped += 1
                continue
            target = os.path.normpath(os.path.join(base, ref))
            checked += 1
            # 以 / 结尾的是目录引用（importmap 前缀映射、DRACOLoader decoder 目录），要求目录存在
            exists = os.path.isdir(target) if ref.endswith('/') else os.path.isfile(target)
            if not exists:
                missing.append(f'{scan} -> {ref}')
                print(f'MISSING: {scan} -> {ref} (resolved: {target})')

    # 被相对 import 的模块本身不在 SCAN_FILES 里，逐个核对，防止"删了 three 的某个依赖文件"
    modules = sorted(module_files())
    for mod in modules:
        text = open(mod, encoding='utf-8', errors='replace').read()
        for spec in sorted(set(IMPORT_RE.findall(text))):
            target = os.path.normpath(os.path.join(os.path.dirname(mod), spec))
            checked += 1
            if not os.path.isfile(target):
                missing.append(f'{mod} -> {spec}')
                print(f'MISSING: {mod} -> {spec} (resolved: {target})')

    # 仅服务器提供的文件不得被 git 跟踪
    for ref in sorted(SERVER_ONLY):
        tracked = subprocess.run(['git', 'ls-files', '--error-unmatch', '--', ref], capture_output=True)
        if tracked.returncode == 0:
            missing.append(f'{ref} tracked by git (must stay server-only)')
            print(f'TRACKED: {ref} must not be committed; it is only served by the origin server')

    print(f'checked {checked} references across {len(SCAN_FILES)} files + {len(modules)} modules'
          + (f' ({skipped} server-only reference(s) skipped)' if skipped else ''))
    if missing:
        print(f'FAILED: {len(missing)} missing file(s)')
        return 1
    print('all asset references resolve OK')
    return 0


if __name__ == '__main__':
    sys.exit(main())
