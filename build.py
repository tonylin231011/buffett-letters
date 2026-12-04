#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
build.py — 把 _data/{en,zh}/*.md 编译成站点可直接引用的 JS 数据。

输出:
  data/index.js        总目录（元数据 + 摘录）
  data/letters/<k>.js  单封信（中/英 分块正文）
  data/search.js       全文检索片段（懒加载）

设计要点:
  * 用 <script> 注入而非 fetch —— 双击 index.html 走 file:// 也能跑。
  * 表格保留 colspan/rowspan，交给 CSS 做书籍式排版。
  * 中英分别切块，对照模式左右独立成栏（不强求逐段对齐，避免错行）。
"""
import os, re, json, glob, html
from collections import Counter
from datetime import datetime

ROOT = os.path.dirname(os.path.abspath(__file__))
EN_DIR = os.path.join(ROOT, '_data', 'en')
ZH_DIR = os.path.join(ROOT, '_data', 'zh')
OUT = os.path.join(ROOT, 'data')

FENCE = re.compile(r'^\s*```[a-zA-Z]*\s*$')
TABLE_RE = re.compile(r'<table\b.*?</table>', re.S | re.I)
HEAD_RE = re.compile(r'^\s*(#{1,6})\s+(.*\S)\s*$')
SENT_END = set('。！？；：…）】》」』.!?:;)]”"')


# ---------------------------------------------------------------- NAVIGATION
def load_nav():
    p = os.path.join(ROOT, '_data', 'NAVIGATION.md')
    meta = {}
    if not os.path.exists(p):
        return meta
    for line in open(p, encoding='utf-8'):
        cells = [c.strip().strip('`') for c in line.strip().strip('|').split('|')]
        if len(cells) < 5 or not cells[1].endswith('.md'):
            continue
        key = cells[1][:-3]
        date, nature = cells[3], cells[4]
        meta[key] = {'date': date, 'nature': nature}
    return meta


def classify(key, nature):
    """→ (kind, era)"""
    y = int(key[:4])
    if '专题' in nature or key.count('_m') or nature.startswith('专题'):
        kind = 'special'
    elif '半年' in nature:
        kind = 'half'
    elif '预备' in nature or '中期' in nature:
        kind = 'interim'
    else:
        kind = 'annual'
    era = 'partnership' if y <= 1970 else 'berkshire'
    return kind, era


KIND_CN = {'annual': '年度信', 'half': '中期报告', 'interim': '预备信', 'special': '专题信'}

# 2025 年之后的三封不是年报，是新闻稿里附的股东信，标题单独给
TITLES = {
    '2025_m': '2025 年 · 卸任信',
    '2026_m': '2026 年 · 交棒信',
    '2026_m2': '2026 年 · 最后的感恩节寄语',
}


def title_of(key, kind, era):
    if key in TITLES:
        return TITLES[key]
    y = key[:4]
    if kind == 'special':
        return f'{y} 年 · 专题信'
    if kind == 'half':
        return f'{y} 年中期报告'
    if kind == 'interim':
        return f'{y} 年预备信'
    return f'{y} 年致' + ('合伙人信' if era == 'partnership' else '股东信')


# ---------------------------------------------------------------- 清洗与分块
def strip_fences(text):
    lines = [ln for ln in text.replace('\r\n', '\n').split('\n') if not FENCE.match(ln)]
    text = '\n'.join(lines)
    # 去掉 Markdown 转义残留：\$ \* \_ \[ \] \# \- \( \)
    text = re.sub(r'\\([\\`*_{}\[\]()#+\-.!$>~|])', r'\1', text)
    return text


def parse_table(fragment):
    """极简表格解析：保留 rowspan/colspan，其余属性丢弃。"""
    rows = []
    for tr in re.findall(r'<tr\b.*?</tr>', fragment, re.S | re.I):
        cells = []
        for m in re.finditer(r'<t([dh])\b([^>]*)>(.*?)</t[dh]>', tr, re.S | re.I):
            tag, attrs, content = m.groups()
            cs = re.search(r'colspan\s*=\s*["\']?(\d+)', attrs, re.I)
            rs = re.search(r'rowspan\s*=\s*["\']?(\d+)', attrs, re.I)
            txt = re.sub(r'<[^>]+>', '', content)
            txt = html.unescape(txt).replace('\n', ' ')
            txt = re.sub(r'\s+', ' ', txt).strip()
            cell = {'t': txt}
            if cs and cs.group(1) != '1':
                cell['cs'] = int(cs.group(1))
            if rs and rs.group(1) != '1':
                cell['rs'] = int(rs.group(1))
            if tag.lower() == 'h':
                cell['h'] = 1
            cells.append(cell)
        if cells:
            rows.append(cells)
    return rows


def extract_tables(text, store):
    def repl(m):
        rows = parse_table(m.group(0))
        if not rows:
            return '\n\n'
        store.append(rows)
        return f'\n\n@@T{len(store) - 1}@@\n\n'
    return TABLE_RE.sub(repl, text)


PIPE_ROW = re.compile(r'^\s*\|(.+)\|\s*$')
PIPE_SEP = re.compile(r'^\s*\|[\s:|\-–—]+\|\s*$')


def is_pipe_row(line):
    return bool(PIPE_ROW.match(line))


def extract_pipe_tables(text, store):
    """把 Markdown 竖线表转成统一的 table 块，顺带清掉 |---| 分隔行。"""
    lines = text.split('\n')
    out, i = [], 0
    while i < len(lines):
        if not is_pipe_row(lines[i]):
            out.append(lines[i])
            i += 1
            continue
        rows, header = [], False
        while i < len(lines) and is_pipe_row(lines[i]):
            line = lines[i]
            if PIPE_SEP.match(line):
                header = True
                i += 1
                continue
            cells = [c.strip() for c in PIPE_ROW.match(line).group(1).split('|')]
            rows.append(cells)
            i += 1
        if not rows:
            continue
        width = max(len(r) for r in rows)
        table = []
        for ri, r in enumerate(rows):
            if len(r) < width:
                r = r + [''] * (width - len(r))
            row = []
            for c in r:
                c = re.sub(r'\s+', ' ', c).strip()
                cell = {'t': c}
                if header and ri == 0:
                    cell['h'] = 1
                row.append(cell)
            table.append(row)
        store.append(table)
        out.append(f'@@T{len(store) - 1}@@')
    return '\n'.join(out)


def is_cjk(ch):
    return '\u4e00' <= ch <= '\u9fff'


def join_lines(a, b):
    if not a:
        return b
    if not b:
        return a
    if re.search(r'[A-Za-z0-9,;:]$', a) and re.match(r'[A-Za-z0-9(]', b):
        return a + ' ' + b
    return a + b


# ---- ASCII 财务表：原语料里大量用空格 + 制表线对齐的表（1977—2007 共 1800+ 行）。
# 这些行如果按普通段落合并，空格会被压掉、数字会粘成一团，窄屏还会把视口撑爆。
# 判定分两级：
#   strong —— 有连续 4 个以上制表线字符，或「点线引导 + 数字」，一定是表格行；
#   weak   —— 有两处以上「文字 + 2 个以上空格 + 文字」的列间隙，且整行不长，
#             是表格里的表头/纯文字行；只有夹在 strong 行之间才算数。
BOX_RUN = re.compile(r'[\u2500-\u257F]{4,}')
LEADER = re.compile(r'\.{4,}\s*\S')
NUMISH = re.compile(r'\d')
GAP = re.compile(r'\S[ \t]{2,}\S')


def is_strong_table_line(s):
    if BOX_RUN.search(s):
        return True
    return bool(LEADER.search(s)) and bool(NUMISH.search(s))


def is_weak_table_line(s):
    t = s.strip()
    if not t or len(t) > 160:
        return False
    return len(GAP.findall(s)) >= 2


def find_ascii_table_runs(lines):
    """→ [(start, end)]，左闭右开，含区域内空行。"""
    n = len(lines)
    strong = [is_strong_table_line(l.rstrip()) for l in lines]
    runs, i = [], 0
    while i < n:
        if not strong[i]:
            i += 1
            continue
        start, j, last_strong = i, i, i
        while j < n:
            s = lines[j].rstrip()
            if strong[j]:
                last_strong = j
            elif not s.strip():
                pass                                   # 空行：先收着，后面不是表再退回
            elif is_weak_table_line(s):
                pass
            else:
                break
            j += 1
        runs.append((start, last_strong + 1))
        i = last_strong + 1
    return runs


def blocks_of(text, tables):
    text = extract_tables(text, tables)
    text = extract_pipe_tables(text, tables)
    raw_lines = text.split('\n')
    blocks, buf = [], []

    def flush():
        nonlocal buf
        if buf:
            para = ''
            for ln in buf:
                para = join_lines(para, ln.strip())
            para = re.sub(r'\s{2,}', ' ', para).strip()
            if para:
                blocks.append({'t': 'p', 'c': para})
            buf = []

    table_runs = find_ascii_table_runs(raw_lines)
    table_at = {}
    for a, b in table_runs:
        table_at[a] = b                      # 起点 → 终点（不含）

    idx, n = 0, len(raw_lines)
    while idx < n:
        s = raw_lines[idx].rstrip()

        # ASCII 表格：整段原样保留空格，交给前端横向滚动
        if idx in table_at:
            flush()
            end = table_at[idx]
            body = '\n'.join(l.rstrip() for l in raw_lines[idx:end]).strip('\n')
            if body.strip():
                # 整块只有制表线（没有数字/文字）→ 当分隔线处理，不占一个 pre
                if not re.search(r'[0-9A-Za-z\u4e00-\u9fff]', body):
                    blocks.append({'t': 'hr', 'c': ''})
                else:
                    blocks.append({'t': 'pre', 'c': body})
            idx = end
            continue
        idx += 1

        if not s.strip():
            flush()
            continue
        m = HEAD_RE.match(s)
        if m:
            flush()
            lvl = 2 if len(m.group(1)) <= 2 else 3
            blocks.append({'t': f'h{lvl}', 'c': m.group(2).strip()})
            continue
        mt = re.fullmatch(r'@@T(\d+)@@', s.strip())
        if mt:
            flush()
            blocks.append({'t': 'table', 'c': tables[int(mt.group(1))]})
            continue
        # 列表项：短行 + 项目符号
        ml = re.match(r'^\s*(?:[•·▪-]\s+|\d{1,2}[.、)]\s+)', s)
        if ml and len(s.strip()) < 200:
            flush()
            blocks.append({'t': 'li', 'c': re.sub(r'^\s*(?:[•·▪-]\s+|\d{1,2}[.、)]\s+)', '', s.strip())})
            continue
        buf.append(s)
        if s.strip()[-1] in SENT_END and len(s.strip()) > 40:
            flush()

    flush()

    # 合并孤立 li 到相邻段（避免碎片）
    merged = []
    for b in blocks:
        if b['t'] == 'li' and len(b['c']) > 120:
            b = {'t': 'p', 'c': b['c']}
        merged.append(b)
    return merged


def fix_quotes(s):
    """把成对的直引号转成中文弯引号；配对不齐就原样返回，避免出错。"""
    if s.count('"') % 2:
        return s
    out, opening = [], True
    for ch in s:
        if ch == '"':
            out.append('\u201c' if opening else '\u201d')
            opening = not opening
        else:
            out.append(ch)
    return ''.join(out)


LETTERHEAD = re.compile(r'^(伯克希尔[·・]?哈撒韦(公司|股份有限公司)?|BERKSHIRE HATHAWAY( INC\.?)?|巴菲特合伙(基金|有限公司|公司)|BUFFETT PARTNERSHIP(,? ?LTD\.?)?)$', re.I)
GREETING = re.compile(r'^(致|尊敬的|亲爱的|各位|To the|To My|To Our|Dear)', re.I)


AST_ONLY = re.compile(r'^[\s*＊]+$')
BOLD_WHOLE = re.compile(r'\*\*(.+?)\*\*[：:]?$')


def norm_emphasis(blocks):
    """把 Markdown 的 **加粗** / *** 分隔线转成结构化块，清掉残留星号。

    原语料里 38 封信共 494 处 ** 未清洗，直接渲染会在正文里露出星号，
    整段加粗的（如「**报告盈利来源**」）其实是个小标题。
    """
    out = []
    for b in blocks:
        t, c = b.get('t'), b.get('c')
        if t == 'table':
            for row in c:
                for cell in row:
                    if isinstance(cell.get('t'), str) and '**' in cell['t']:
                        cell['t'] = cell['t'].replace('**', '').strip()
            out.append(b)
            continue
        if not isinstance(c, str):
            out.append(b)
            continue
        s = c.strip()
        if t == 'pre':                             # ASCII 表格：只剥星号，不改结构
            out.append({'t': 'pre', 'c': s.replace('**', '')})
            continue
        if AST_ONLY.match(s):                     # *** / ***** → 分隔线
            if not (out and out[-1].get('t') == 'hr'):
                out.append({'t': 'hr', 'c': ''})
            continue
        m = BOLD_WHOLE.fullmatch(s)
        if t == 'p' and m and len(m.group(1)) <= 34 and not re.search(r'[。；]', m.group(1)):
            out.append({'t': 'h3', 'c': m.group(1).strip()})   # 整段加粗 → 小标题
            continue
        if '**' in s:
            s = s.replace('**', '')
            if not s.strip():
                continue
            b = {'t': t, 'c': s}
        out.append(b)
    return out


def cleanup_blocks(zh, en):
    """去掉重复的公司抬头，抽出致语；返回 (blocks, greeting, letterhead)"""
    def scan(blocks):
        head, greet = None, None
        out = []
        for i, b in enumerate(blocks):
            c = b['c'] if isinstance(b['c'], str) else ''
            if b['t'] == 'p' and LETTERHEAD.match(c.strip()) and head is None and i < 3:
                head = c.strip()
                continue
            if b['t'] == 'p' and greet is None and i < 4 and GREETING.match(c.strip()) and len(c) < 60:
                greet = c.strip()
                continue
            out.append(b)
        return out, head, greet

    zh2, h1, g1 = scan(zh)
    en2, h2, g2 = scan(en)
    return (norm_emphasis(zh2), norm_emphasis(en2), h1 or h2, g1, g2)


def plain(b):
    if b['t'] == 'table':
        return ' '.join(c['t'] for row in b['c'] for c in row)
    return b['c']


EXCERPT_SKIP = ('注：', '注:', '说明：', '说明:', 'Note', '数据按', '数据均为',
                '以下数据', '表中', '上表', '下表', '单位：', '本文', '译者')


def excerpt_of(blocks):
    """挑一句像"引子"的话：跳过账务说明、数字堆，优先叙述性段落。"""
    for b in blocks:
        if b['t'] != 'p':
            continue
        s = re.sub(r'\s+', ' ', b['c']).strip()
        if len(s) < 60:
            continue
        if s.startswith(EXCERPT_SKIP) or '数据按' in s[:20]:
            continue
        if sum(ch.isdigit() for ch in s) / len(s) > 0.22:
            continue
        # 取前两句，控制在 108 字内
        cut, n = [], 0
        for ch in s:
            cut.append(ch)
            n += 1
            if ch in '。！？' and n >= 28:
                break
            if n >= 108:
                break
        text = ''.join(cut)
        if len(text) < len(s):
            text = text.rstrip('，、；：') + '…'
        return text
    return ''


def chunks_of(blocks, limit=260):
    out = []
    for i, b in enumerate(blocks):
        if b['t'] != 'p':
            continue
        text = b['c']
        start = 0
        while start < len(text):
            end = min(start + limit, len(text))
            if end < len(text):
                cut = max(text.rfind(ch, start, end) for ch in '。！？；')
                if cut > start + 60:
                    end = cut + 1
            out.append([i, text[start:end]])
            start = end
    return out


# ---------------------------------------------------------------- main
GUIDE_PATH = os.path.join(ROOT, '_data', 'guides.json')


def load_guides():
    if not os.path.exists(GUIDE_PATH):
        return {}
    return json.load(open(GUIDE_PATH, encoding='utf-8'))


def _num(s):
    """'(11.7)' → -11.7；'23.6%' → 23.6。取不到就返回 None。"""
    s = (s or '').strip().replace(',', '').replace('%', '').replace('\u3000', '')
    if not s:
        return None
    neg = s.startswith('(') and s.endswith(')')
    try:
        v = float(s.strip('()').replace(' ', ''))
    except ValueError:
        return None
    return -v if neg else v


def collect_perf(blocks, perf):
    """从信件内的业绩表抽出「那一年」的真实数字。

    两套口径并存，互不混用：
      p —— 合伙基金期：道指 / 合伙企业（分配前）/ 有限合伙人（分配后）
      b —— 伯克希尔期：每股账面价值 / 标普500（含股息）
    同一年的数字在多封信里反复出现，最终取众数，天然完成交叉校验。
    """
    for b in blocks:
        if b['t'] != 'table' or len(b['c']) < 3:
            continue
        head = [c['t'].strip() for c in b['c'][0]]
        hs = ' '.join(head)

        # 合伙期：四列「年份 / 道指 / 合伙企业 / 有限合伙人」
        if '道指' in hs and ('合伙' in hs or '有限' in hs) and len(head) == 4:
            for row in b['c'][1:]:
                cells = [c['t'] for c in row]
                if len(cells) < 4:
                    continue
                y = cells[0].strip()
                if not re.fullmatch(r'\d{4}', y):
                    continue
                yy = int(y)
                if not 1956 <= yy <= 1971:
                    continue
                mkt, us, lp = _num(cells[1]), _num(cells[2]), _num(cells[3])
                if mkt is not None and us is not None:
                    perf.setdefault(yy, {}).setdefault('p', []).append(
                        [mkt, us, lp if lp is not None else None])
            continue

        # 伯克希尔期：年份 / 每股账面（或市场）价值 / 标普500
        if ('标普' in hs or 'S&P' in hs.upper()) and ('账面' in hs or '市场' in hs):
            iv = next((i for i, h in enumerate(head)
                       if '账面' in h or ('市场' in h and '价值' in h)), None)
            isp = next((i for i, h in enumerate(head)
                        if '标普' in h or 'S&P' in h.upper()), None)
            if iv is None or isp is None:
                continue
            for row in b['c'][1:]:
                cells = [c['t'] for c in row]
                if len(cells) <= max(iv, isp):
                    continue
                y = cells[0].strip()
                if not re.fullmatch(r'\d{4}', y):
                    continue
                yy = int(y)
                if not 1964 <= yy <= 2025:
                    continue
                bv, sp = _num(cells[iv]), _num(cells[isp])
                if bv is not None and sp is not None:
                    perf.setdefault(yy, {}).setdefault('b', []).append([bv, sp])


def finalize_perf(perf):
    out = {}
    for y, eras in sorted(perf.items()):
        cell = {}
        for era, rows in eras.items():
            pick = Counter(tuple(r) for r in rows).most_common(1)[0][0]
            cell[era] = [round(v, 1) if v is not None else None for v in pick]
        out[str(y)] = cell
    return out


def main():
    os.makedirs(os.path.join(OUT, 'letters'), exist_ok=True)
    nav = load_nav()
    guides = load_guides()
    index, search = [], []
    perf_raw = {}

    for zp in sorted(glob.glob(os.path.join(ZH_DIR, '*.md'))):
        key = os.path.basename(zp)[:-3]
        ep = os.path.join(EN_DIR, key + '.md')
        zh_text = strip_fences(open(zp, encoding='utf-8').read())
        en_text = strip_fences(open(ep, encoding='utf-8').read()) if os.path.exists(ep) else ''

        zh_blocks = blocks_of(zh_text, [])
        en_blocks = blocks_of(en_text, []) if en_text else []
        zh_blocks, en_blocks, letterhead, gzh, gen = cleanup_blocks(zh_blocks, en_blocks)
        for b in zh_blocks:
            if isinstance(b.get('c'), str):
                b['c'] = fix_quotes(b['c'])

        info = nav.get(key, {})
        nature = info.get('nature', '年度信')
        kind, era = classify(key, nature)
        date, approx = info.get('date', ''), ''
        if date and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
            approx = date
            m = re.search(r'(\d{4})', date)
            date = '%s-01-01' % (m.group(1) if m else key[:4])
        zh_chars = sum(len(plain(b)) for b in zh_blocks)
        en_chars = sum(len(plain(b)) for b in en_blocks)
        collect_perf(zh_blocks, perf_raw)

        rec = {
            'k': key, 'y': int(key[:4]), 'kind': kind, 'era': era,
            'nature': nature, 'date': date,
            'title': title_of(key, kind, era),
            'letterhead': letterhead or '', 'approx': approx,
            'guide': guides.get(key, ''),
            'greeting': {'zh': gzh or '', 'en': gen or ''},
            'zh': zh_blocks, 'en': en_blocks,
            'nz': zh_chars, 'ne': en_chars,
            'min': max(1, round(zh_chars / 420)),
        }
        with open(os.path.join(OUT, 'letters', key + '.js'), 'w', encoding='utf-8') as f:
            f.write('WB.add(' + json.dumps(rec, ensure_ascii=False, separators=(',', ':')) + ');')

        raw = re.sub(r'[#*`>]', '', zh_text)
        index.append({
            'k': key, 'y': rec['y'], 'kind': kind, 'era': era, 'date': date,
            'title': rec['title'], 'nz': zh_chars, 'min': rec['min'], 'ap': approx,
            'ex': excerpt_of(zh_blocks),
            'gd': guides.get(key, ''),
        })
        for bi, text in chunks_of(zh_blocks):
            search.append([key, bi, re.sub(r'\s+', ' ', text).strip()])

    # 按写信日期排序：同一年里 中期 → 预备 → 年报，与真实时序一致
    index.sort(key=lambda r: (r.get('date') or '', r['k']))
    with open(os.path.join(OUT, 'index.js'), 'w', encoding='utf-8') as f:
        f.write('WB.INDEX=' + json.dumps(index, ensure_ascii=False, separators=(',', ':')) + ';')
    with open(os.path.join(OUT, 'search.js'), 'w', encoding='utf-8') as f:
        f.write('WB.SEARCH=' + json.dumps(search, ensure_ascii=False, separators=(',', ':')) + ';')

    perf = finalize_perf(perf_raw)
    perf['_meta'] = {
        'p': ['道琼斯工业指数', '合伙基金（分配前）', '有限合伙人（分配后）'],
        'b': ['每股账面价值', '标普500（含股息）'],
    }
    with open(os.path.join(OUT, 'perf.js'), 'w', encoding='utf-8') as f:
        f.write('WB.PERF=' + json.dumps(perf, ensure_ascii=False, separators=(',', ':')) + ';')

    total = sum(r['nz'] for r in index)
    print(f'信件 {len(index)} 封 | 中文 {total:,} 字 | 检索片段 {len(search):,} 条')
    print(f'业绩数据 {len([k for k in perf if k != "_meta"])} 个年份')
    print('年份跨度', index[0]['k'], '→', index[-1]['k'])


if __name__ == '__main__':
    main()
