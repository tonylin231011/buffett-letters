#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_proofread.py — 生成 PROOFREAD.md（86 封精校进度表）。

进度记在 _data/proofread.json：
  {"1989": {"by": "@someone", "state": "done"},
   "1996": {"by": "@other",  "state": "doing"}}
state: doing（认领中）/ done（已合入）。没记录的默认「待认领」。
"""
import os, json

ROOT = os.path.dirname(os.path.abspath(__file__))
INDEX = os.path.join(ROOT, 'data', 'index.js')
STATE = os.path.join(ROOT, '_data', 'proofread.json')
OUT = os.path.join(ROOT, 'PROOFREAD.md')

LABEL = {'todo': '待认领', 'doing': '认领中', 'done': '已精校 ✓'}
SITE = 'https://tonylin231011.github.io/buffett-letters/read.html?k='

HEAD = """# 精校进度表

86 封信，全部开放认领。挑一封没人领的，它就是你的。

**怎么领**：[开一个「认领精校」issue](https://github.com/tonylin231011/buffett-letters/issues/new?template=proofread.yml)
写上哪一年 → 我把你的名字记进表里 → 你改 `_data/zh/<年份>.md` → `python build.py` → 提 PR。

**只改译文，不动结构。** 三件事：
1. 数字与年份必须与 `_data/en/<年份>.md` 一致；
2. 术语按 `assets/glossary.js` 的统一词表；
3. 不加译者注、不删原句。

不想动 Git 也行：开 issue 把「错句 + 正确译文」贴上来，一样算。

---

"""


def main():
    src = open(INDEX, encoding='utf-8').read()
    rows = json.loads(src[len('WB.INDEX='):-1])
    st = json.load(open(STATE, encoding='utf-8')) if os.path.exists(STATE) else {}

    rows.sort(key=lambda r: (r['date'], r['k']))
    done = sum(1 for r in rows if st.get(r['k'], {}).get('state') == 'done')
    doing = sum(1 for r in rows if st.get(r['k'], {}).get('state') == 'doing')
    total = len(rows)

    out = [HEAD]
    out.append(f'**进度：已精校 {done} / {total}　·　认领中 {doing}　·　待认领 {total - done - doing}**\n\n')
    bar_n = 28 if total else 0
    filled = int(round(bar_n * done / total)) if total else 0
    out.append('`' + '█' * filled + '░' * (bar_n - filled) + f'` {done / total * 100:.0f}%\n\n')
    out.append('| 年 | 信件 | 字数 | 原文 | 状态 | 认领人 |\n| --- | --- | --- | --- | --- | --- |\n')

    for r in rows:
        k = r['k']
        rec = st.get(k, {})
        state = rec.get('state', 'todo')
        who = rec.get('by', '') or '—'
        mark = '' if state == 'todo' else ('**' + LABEL[state] + '**' if state == 'done' else LABEL[state])
        out.append(
            f'| [{r["y"]}]({SITE}{k}) | {r["title"]} | {r["nz"]:,} | '
            f'`_data/en/{k}.md` | {mark or LABEL["todo"]} | {who} |\n'
        )

    out.append('\n> 表由 `gen_proofread.py` 从 `_data/proofread.json` 生成，请勿手改；'
               '想认领就在 issue 里说，或直接改 json 提 PR。\n')

    open(OUT, 'w', encoding='utf-8').write(''.join(out))
    print(f'PROOFREAD.md: {total} 封 / 已精校 {done} / 认领中 {doing}')


if __name__ == '__main__':
    main()
