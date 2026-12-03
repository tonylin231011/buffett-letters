#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_quotes.py — 把 _data/one_liners.json 编成 quotes.html（「每年一句话」索引页）。

为什么单独一页：正文是 JS 渲染的，搜索引擎抓不到；这一页是纯静态 HTML，
86 封信各留一句话 + 一个直链，既给人快速扫读，也给爬虫一份可索引的文本。
"""
import os, re, json, html

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'quotes.html')

KIND_CN = {'annual': '', 'half': '中期', 'interim': '预备', 'special': '专题'}

# 分卷：合伙时代单独一卷，之后按十年
BANDS = [
    ('partnership', '合伙时代', 'Buffett Partnership, Ltd.', 1957, 1970),
    ('1970s', '七十年代', 'Berkshire Hathaway Inc.', 1971, 1979),
    ('1980s', '八十年代', 'Berkshire Hathaway Inc.', 1980, 1989),
    ('1990s', '九十年代', 'Berkshire Hathaway Inc.', 1990, 1999),
    ('2000s', '两千年后', 'Berkshire Hathaway Inc.', 2000, 2009),
    ('2010s', '一零年代', 'Berkshire Hathaway Inc.', 2010, 2019),
    ('2020s', '二零年代', 'Berkshire Hathaway Inc.', 2020, 2029),
]

PAPER_JS = """<script>
(function () {
  var KEY = 'wb.paper';
  var cur = 'warm';
  try { cur = JSON.parse(localStorage.getItem(KEY) || '"warm"'); } catch (e) {}
  if (['warm', 'sepia', 'night'].indexOf(cur) < 0) cur = 'warm';
  document.documentElement.dataset.paper = cur;
  Array.prototype.forEach.call(document.querySelectorAll('[data-paper-btn]'), function (b) {
    b.setAttribute('aria-pressed', String(b.dataset.paperBtn === cur));
    b.addEventListener('click', function () {
      cur = b.dataset.paperBtn;
      document.documentElement.dataset.paper = cur;
      try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) {}
      Array.prototype.forEach.call(document.querySelectorAll('[data-paper-btn]'), function (x) {
        x.setAttribute('aria-pressed', String(x.dataset.paperBtn === cur));
      });
    });
  });

  var q = document.getElementById('ql-filter');
  var rows = Array.prototype.slice.call(document.querySelectorAll('.ql'));
  var secs = Array.prototype.slice.call(document.querySelectorAll('.qband'));
  var cnt = document.getElementById('ql-count');
  if (!q) return;
  function norm(s) { return (s || '').toLowerCase().replace(/\\s+/g, ''); }
  q.addEventListener('input', function () {
    var v = norm(q.value);
    var n = 0;
    rows.forEach(function (r) {
      var hit = !v || norm(r.dataset.s).indexOf(v) >= 0;
      r.hidden = !hit;
      if (hit) n++;
    });
    secs.forEach(function (s) {
      var any = Array.prototype.some.call(s.querySelectorAll('.ql'), function (r) { return !r.hidden; });
      s.hidden = !any;
    });
    if (cnt) cnt.textContent = v ? n + ' / ' + rows.length : rows.length + ' 封';
  });
})();
</script>"""


def load_index():
    src = open(os.path.join(ROOT, 'data', 'index.js'), encoding='utf-8').read()
    return json.loads(src[len('WB.INDEX='):-1])


def main():
    ones = json.load(open(os.path.join(ROOT, '_data', 'one_liners.json'), encoding='utf-8'))
    idx = {r['k']: r for r in load_index()}
    miss = [k for k in idx if k not in ones]
    extra = [k for k in ones if k not in idx]
    if miss:
        print('⚠ 缺一句话：', miss)
    if extra:
        print('⚠ 多余的键：', extra)

    total = len(idx)
    body, n_item = [], 0
    for band, name, org, lo, hi in BANDS:
        rows = [k for k in idx if lo <= idx[k]['y'] <= hi and k in ones]
        rows.sort(key=lambda k: (idx[k]['date'], k))
        if not rows:
            continue
        body.append(
            '<section class="qband">\n'
            f'  <div class="qband__h"><span class="qband__n">{name}</span>'
            f'<span class="qband__o">{org} · {rows[0][:4]}–{rows[-1][:4]}</span></div>\n'
            '  <div class="qlist">'
        )
        for k in rows:
            r = idx[k]
            tag = KIND_CN.get(r['kind'], '')
            body.append(
                f'    <a class="ql" href="read.html?k={k}" data-s="{k} {html.escape(ones[k])} {html.escape(r["title"])}">'
                f'<span class="ql__y">{r["y"]}' + (f'<i>{tag}</i>' if tag else '') + '</span>'
                f'<span class="ql__t">{html.escape(ones[k])}</span>'
                f'<span class="ql__a">→</span></a>'
            )
            n_item += 1
        body.append('  </div>\n</section>')

    doc = f'''<!doctype html>
<html lang="zh-CN" data-paper="warm">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>巴菲特致股东的信 · 每年一句话（86 封全索引）</title>
<meta name="description" content="巴菲特致股东的信 1957—2026 全部 {total} 封，每封提炼一句话：{n_item} 条一句话索引，按年代排列，可检索、可直链原文。想先花十分钟摸清六十八年写了什么，从这一页开始。">
<meta name="keywords" content="巴菲特致股东的信,巴菲特致股东信,巴菲特金句,致股东的信,每年一句话,巴菲特名言,伯克希尔哈撒韦,价值投资,1957,2026">
<link rel="canonical" href="https://tonylin231011.github.io/buffett-letters/quotes.html">
<meta property="og:type" content="website">
<meta property="og:site_name" content="巴菲特致股东的信 · 档案馆">
<meta property="og:title" content="巴菲特致股东的信 · 每年一句话（{total} 封全索引）">
<meta property="og:description" content="{n_item} 条一句话，走完 1957—2026。每条都是一个直链。">
<meta property="og:url" content="https://tonylin231011.github.io/buffett-letters/quotes.html">
<meta property="og:image" content="https://tonylin231011.github.io/buffett-letters/assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" media="print" onload="this.media='all'"
      href="https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;500;600&display=swap">
<link rel="stylesheet" href="assets/site.css">
<style>
  .rhead {{ padding: 3.4rem 0 2rem; border-bottom: 2px solid var(--ink); }}
  .rhead__kick {{ font-family: var(--sans); font-size: 9.5px; letter-spacing: .26em; text-transform: uppercase; color: var(--ink-4); }}
  .rhead__t {{ font-family: var(--serif); font-size: clamp(1.7rem, 4.4vw, 2.5rem); font-weight: 600; letter-spacing: .12em; margin: .7rem 0 .9rem; }}
  .rhead__lead {{ max-width: 42rem; font-family: var(--serif); font-size: .95rem; line-height: 2.05; color: var(--ink-2); }}
  .qbar {{ display: flex; align-items: center; gap: 1rem; padding: 1.5rem 0 .2rem; }}
  .qbar__in {{
    flex: 1; max-width: 22rem; font-family: var(--serif); font-size: .85rem;
    padding: .55rem .8rem; color: var(--ink-1); background: transparent;
    border: 0; border-bottom: 1px solid var(--line); outline: none;
  }}
  .qbar__in:focus {{ border-bottom-color: var(--accent); }}
  .qbar__n {{ font-family: var(--sans); font-size: 10.5px; letter-spacing: .1em; color: var(--ink-4); font-variant-numeric: tabular-nums; }}
  .qband {{ padding: 2.4rem 0 .6rem; }}
  .qband__h {{ display: flex; align-items: baseline; gap: .9rem; padding-bottom: .5rem; border-bottom: 1px solid var(--line); }}
  .qband__n {{ font-family: var(--serif); font-size: 1.05rem; font-weight: 600; letter-spacing: .16em; }}
  .qband__o {{ font-family: var(--display); font-size: .7rem; letter-spacing: .12em; color: var(--ink-4); text-transform: uppercase; }}
  .qlist {{ display: block; }}
  .ql {{
    display: grid; grid-template-columns: 5.4rem 1fr 1.4rem; align-items: baseline; gap: .4rem;
    padding: .62rem .2rem; border-bottom: 1px dashed var(--line-soft);
  }}
  .ql:hover {{ background: var(--paper-2); }}
  .ql:hover .ql__a {{ color: var(--accent); transform: translateX(2px); }}
  .ql__y {{
    font-family: var(--display); font-size: .86rem; letter-spacing: .02em;
    color: var(--ink-3); font-variant-numeric: tabular-nums;
  }}
  .ql__y i {{
    font-style: normal; font-family: var(--sans); font-size: 8.5px; letter-spacing: .1em;
    color: var(--accent); margin-left: .34rem; vertical-align: .1em;
  }}
  .ql__t {{ font-family: var(--serif); font-size: .88rem; line-height: 1.75; color: var(--ink-1); }}
  .ql__a {{ font-family: var(--sans); font-size: 11px; color: var(--ink-4); transition: .16s; }}
  @media (max-width: 640px) {{
    .ql {{ grid-template-columns: 3.6rem 1fr 1rem; }}
    .ql__y {{ font-size: .78rem; }}
    .ql__t {{ font-size: .84rem; }}
  }}
</style>
<script type="application/ld+json">
{{"@context":"https://schema.org","@type":"CollectionPage","name":"巴菲特致股东的信 · 每年一句话",
"alternateName":"Warren Buffett's Letters to Shareholders, one line a year",
"inLanguage":"zh-CN","isPartOf":{{"@type":"WebSite","name":"巴菲特致股东的信",
"url":"https://tonylin231011.github.io/buffett-letters/"}},
"about":{{"@type":"Person","name":"Warren Buffett"}},
"url":"https://tonylin231011.github.io/buffett-letters/quotes.html"}}
</script>
</head>
<body data-page="quotes">

<header class="topbar">
  <div class="topbar__in">
    <a class="brand" href="index.html">
      <span class="brand__mark">B</span>
      <span class="brand__name">巴菲特致股东的信<small>Letters 1957—2026</small></span>
    </a>
    <nav class="nav">
      <a href="index.html">档案馆</a>
      <a href="routes.html">选读路线</a>
      <a href="quotes.html" class="is-on">每年一句话</a>
      <div class="papers" role="group" aria-label="纸张">
        <button data-paper-btn="warm"  title="暖白纸" aria-label="暖白纸"></button>
        <button data-paper-btn="sepia" title="护眼羊皮纸" aria-label="护眼羊皮纸"></button>
        <button data-paper-btn="night" title="夜间深炭" aria-label="夜间深炭"></button>
      </div>
    </nav>
  </div>
</header>

<main class="wrap">
  <div class="rhead">
    <div class="rhead__kick">One Line a Year · {n_item} Entries</div>
    <h1 class="rhead__t">每年一句话</h1>
    <p class="rhead__lead">
      {total} 封信，每封压成一句。不用点开就能看出哪一年在讲什么——
      想读原文，点那一行；想找某个词，直接在上面筛。
      这一页也给搜索引擎看：正文是脚本渲染的，这里是一份能被抓取的目录。
    </p>
  </div>

  <div class="qbar">
    <input id="ql-filter" class="qbar__in" type="search" placeholder="筛年份或关键词，如 浮存金 / 1987" aria-label="筛选">
    <span class="qbar__n" id="ql-count">{n_item} 封</span>
  </div>

{chr(10).join(body)}

</main>

<footer class="foot">
  <div class="wrap foot__in">
    <div class="foot__col">
      <div class="foot__mark">Buffett Letters<small>1957 — 2026 · {total} Letters</small></div>
    </div>
    <div class="foot__col">
      <h4>关于这一页</h4>
      <p>每句话是对该封信的概括，不是原文摘录；原文与译文见
        <a href="index.html" style="border-bottom:1px solid var(--line);">档案馆</a>。
        缩写与年份以伯克希尔官网公布的信件日期为准。</p>
    </div>
  </div>
</footer>

{PAPER_JS}
</body>
</html>
'''
    open(OUT, 'w', encoding='utf-8').write(doc)
    print(f'quotes.html: {n_item} 条 / {total} 封')


if __name__ == '__main__':
    main()
