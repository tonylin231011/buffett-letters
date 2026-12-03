/* 巴菲特致股东信 · 档案馆 — 交互层 */
(function () {
  'use strict';

  window.WB = window.WB || {};
  WB.DATA = WB.DATA || {};
  WB.INDEX = WB.INDEX || [];
  WB.add = function (rec) { WB.DATA[rec.k] = rec; };

  var KIND = { annual: '年报', half: '中期', interim: '预备信', special: '专题' };
  var KIND_FULL = { annual: '年度信', half: '中期报告', interim: '预备信', special: '专题信' };

  /* ------------------------------------------------ 存储 */
  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('wb.' + k); return v === null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem('wb.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ------------------------------------------------ 工具 */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.charset = 'utf-8'; s.async = false;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('load fail: ' + src)); };
      document.head.appendChild(s);
    });
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function fmtDate(d, approx) {
    if (approx) return approx;
    if (!d) return '';
    var p = d.split('-');
    if (p.length < 3) return d;
    return p[0] + ' 年 ' + (+p[1]) + ' 月 ' + (+p[2]) + ' 日';
  }

  function num(n) {
    return n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n);
  }

  /* ------------------------------------------------ 主题 */
  function initTheme() {
    var t = store.get('theme', null) ||
      (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(t);
    document.querySelectorAll('[data-act="theme"]').forEach(function (b) {
      b.addEventListener('click', function () {
        var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        applyTheme(next); store.set('theme', next);
      });
    });
  }
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    document.querySelectorAll('[data-act="theme"]').forEach(function (b) {
      b.textContent = t === 'dark' ? '☀' : '☾';
    });
  }

  /* ============================================================ 首页 */
  function initIndex() {
    var list = WB.INDEX.slice();
    var maxNz = Math.max.apply(null, list.map(function (r) { return r.nz; }));
    var state = { filter: 'all', q: '' };

    renderTimeline(list, maxNz);
    renderGrid();

    /* 筛选 */
    document.querySelectorAll('.chip[data-filter]').forEach(function (c) {
      c.addEventListener('click', function () {
        document.querySelectorAll('.chip[data-filter]').forEach(function (x) { x.classList.remove('is-on'); });
        c.classList.add('is-on');
        state.filter = c.dataset.filter;
        renderGrid();
      });
    });

    /* 继续阅读 */
    var prog = store.get('progress', null);
    var box = document.getElementById('continue');
    if (prog && prog.k && WB.DATA[prog.k] !== undefined) { /* 占位 */ }
    if (prog && prog.k) {
      var rec = list.filter(function (r) { return r.k === prog.k; })[0];
      if (rec) {
        box.innerHTML =
          '<a class="resume" href="read.html?k=' + encodeURIComponent(rec.k) + '">' +
          '<span class="resume__l">继续阅读</span>' +
          '<span class="resume__y">' + rec.k + '</span>' +
          '<span class="resume__t">' + esc(rec.title) + '</span>' +
          '<span class="resume__p">' + Math.round(prog.pct * 100) + '%</span>' +
          '</a>';
        box.hidden = false;
      }
    }

    /* 数字统计 */
    var total = list.reduce(function (a, r) { return a + r.nz; }, 0);
    setText('s-count', list.length);
    setText('s-words', (total / 10000).toFixed(1));
    setText('s-years', list[list.length - 1].y - list[0].y + 1);

    function setText(id, v) { var el = document.getElementById(id); if (el) el.textContent = v; }

    function renderTimeline(rows, max) {
      var tl = document.getElementById('tl');
      if (!tl) return;
      tl.innerHTML = rows.map(function (r) {
        var h = 18 + 82 * Math.pow(r.nz / max, 0.62);
        return '<a href="read.html?k=' + encodeURIComponent(r.k) + '"' +
          ' class="' + (r.kind !== 'annual' ? 'is-special' : '') + '"' +
          ' style="--h:' + h.toFixed(1) + '" title="' + esc(r.title + ' · ' + r.date) + '"></a>';
      }).join('');
    }

    function pass(r) {
      if (state.filter === 'all') return true;
      if (state.filter === 'partnership') return r.era === 'partnership';
      if (state.filter === 'annual') return r.kind === 'annual' && r.era === 'berkshire';
      if (state.filter === 'other') return r.kind !== 'annual';
      return true;
    }

    function renderGrid() {
      var host = document.getElementById('grid');
      var rows = list.filter(pass);
      if (state.q) {
        var q = state.q.toLowerCase();
        rows = rows.filter(function (r) {
          return (r.title + ' ' + r.ex + ' ' + r.k).toLowerCase().indexOf(q) >= 0;
        });
      }
      if (!rows.length) { host.innerHTML = '<div class="empty" style="grid-column:1/-1">没有匹配的信件。</div>'; return; }

      var groups = {}, order = [];
      rows.forEach(function (r) {
        var d = Math.floor(r.y / 10) * 10;
        if (!groups[d]) { groups[d] = []; order.push(d); }
        groups[d].push(r);
      });
      order.sort(function (a, b) { return a - b; });

      host.innerHTML = order.map(function (d) {
        return '<section class="decade" style="grid-column:1/-1">' +
          '<div class="decade__label"><span>' + d + 's</span></div>' +
          '<div class="grid">' + groups[d].map(card).join('') + '</div>' +
          '</section>';
      }).join('');
    }

    function card(r) {
      return '<a class="card" href="read.html?k=' + encodeURIComponent(r.k) + '">' +
        '<div class="card__top">' +
        '<span class="card__y">' + r.k.split('_')[0] + '</span>' +
        '<span class="card__kind ' + (r.kind === 'annual' ? 'is-annual' : '') + '">' + KIND[r.kind] + '</span>' +
        '</div>' +
        '<p class="card__ex">' + esc(r.ex) + '</p>' +
        '<div class="card__meta"><span>' + (r.ap || r.date || '') + '</span>' +
        '<span class="card__len">' + num(r.nz) + ' 字 · ' + r.min + ' 分</span></div>' +
        '<span class="card__go">阅读 →</span>' +
        '</a>';
    }

    /* ------------------------------------------------ 搜索 */
    var overlay = document.getElementById('search');
    var input = document.getElementById('q');
    var body = document.getElementById('hits');
    var loading = false, loaded = false;

    function openSearch() {
      overlay.classList.add('is-open');
      document.body.style.overflow = 'hidden';
      setTimeout(function () { input.focus(); }, 30);
      if (!loaded && !loading) {
        loading = true;
        body.innerHTML = '<div class="search__stat">正在载入全文索引（约 130 万字）…</div>';
        loadScript('data/search.js').then(function () {
          loaded = true; loading = false;
          body.innerHTML = '<div class="search__stat">输入关键词，检索全部 83 封信的正文</div>';
        }).catch(function () {
          loading = false;
          body.innerHTML = '<div class="search__stat">索引载入失败，请确认 data/search.js 存在</div>';
        });
      }
    }
    function closeSearch() {
      overlay.classList.remove('is-open');
      document.body.style.overflow = '';
    }

    document.querySelectorAll('[data-act="search"]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); openSearch(); });
    });
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeSearch(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeSearch();
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); openSearch(); }
      if (e.key === '/' && document.activeElement !== input) { e.preventDefault(); openSearch(); }
    });

    var timer = null;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { runSearch(input.value.trim()); }, 140);
    });

    function runSearch(q) {
      if (!q) { body.innerHTML = '<div class="search__stat">输入关键词，检索全部 83 封信的正文</div>'; return; }
      if (!window.WB.SEARCH) { body.innerHTML = '<div class="search__stat">索引尚未就绪…</div>'; return; }

      var terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      var hits = [], seen = {};
      var byKey = {};
      list.forEach(function (r) { byKey[r.k] = r; });

      for (var i = 0; i < WB.SEARCH.length && hits.length < 400; i++) {
        var frag = WB.SEARCH[i], low = frag[2].toLowerCase();
        var ok = true;
        for (var t = 0; t < terms.length; t++) { if (low.indexOf(terms[t]) < 0) { ok = false; break; } }
        if (!ok) continue;
        var sig = frag[0] + '#' + frag[1];
        if (seen[sig]) continue;
        seen[sig] = 1;
        hits.push(frag);
      }

      if (!hits.length) { body.innerHTML = '<div class="search__stat">没有找到「' + esc(q) + '」</div>'; return; }

      var shown = hits.slice(0, 60);
      body.innerHTML = '<div class="search__stat">' + hits.length + ' 处结果' +
        (hits.length > shown.length ? '（显示前 ' + shown.length + ' 处）' : '') + '</div>' +
        shown.map(function (f) {
          var r = byKey[f[0]];
          if (!r) return '';
          return '<a class="hit" href="read.html?k=' + encodeURIComponent(f[0]) + '#b' + f[1] + '">' +
            '<div class="hit__top"><span class="hit__y">' + r.k.split('_')[0] + '</span>' +
            '<span class="hit__k">' + KIND_FULL[r.kind] + '</span></div>' +
            '<div class="hit__t">' + mark(snip(f[2], terms), terms) + '</div></a>';
        }).join('');
    }

    // 截取命中词周围的一小段，避免整段甩出来
    function snip(text, terms) {
      var low = text.toLowerCase(), idx = -1;
      for (var i = 0; i < terms.length; i++) {
        var j = low.indexOf(terms[i]);
        if (j >= 0 && (idx < 0 || j < idx)) idx = j;
      }
      if (idx < 0) return text.slice(0, 150);
      var s = Math.max(0, idx - 34);
      var e = Math.min(text.length, idx + 128);
      return (s > 0 ? '…' : '') + text.slice(s, e).trim() + (e < text.length ? '…' : '');
    }

    function mark(text, terms) {
      var out = esc(text);
      terms.forEach(function (t) {
        if (!t) return;
        var re = new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
        out = out.replace(re, '<mark>$1</mark>');
      });
      return out;
    }
  }

  /* ============================================================ 阅读页 */
  function initRead() {
    var params = new URLSearchParams(location.search);
    var key = params.get('k');
    if (!key && params.get('y')) {
      var y = params.get('y');
      var hit = WB.INDEX.filter(function (r) { return r.k === y; })[0] ||
        WB.INDEX.filter(function (r) { return r.y === +y; })[0];
      key = hit ? hit.k : null;
    }
    if (!key) { key = WB.INDEX[WB.INDEX.length - 1].k; }

    var rec = WB.DATA[key];
    if (!rec) {
      document.getElementById('article').innerHTML =
        '<div class="empty">找不到这封信（' + esc(key) + '）。</div>';
      return;
    }

    var idx = WB.INDEX.map(function (r) { return r.k; });
    var pos = idx.indexOf(key);
    var prev = pos > 0 ? idx[pos - 1] : null;
    var next = pos < idx.length - 1 ? idx[pos + 1] : null;

    var state = {
      lang: store.get('lang', 'zh'),
      zoom: store.get('zoom', 1),
      face: store.get('face', 'serif')
    };

    document.title = rec.title + ' · 巴菲特致股东信';
    renderHead(rec);
    render();
    bindTools();
    bindKeys();
    progressTrack();

    /* 锚点定位 */
    if (location.hash) {
      var el = document.getElementById(location.hash.slice(1));
      if (el) setTimeout(function () {
        var y = el.getBoundingClientRect().top + scrollY - 90;
        window.scrollTo({ top: y, behavior: 'smooth' });
        el.classList.add('flash');
        setTimeout(function () { el.classList.remove('flash'); }, 2400);
      }, 120);
    }

    /* 刊头：档案馆编号 + 年份 + 标题 + 那一年的真实业绩 */
    function fmtPct(v, unit) {
      if (v === null || v === undefined || isNaN(v)) return '';
      var s = (Math.abs(v) < 0.05 ? 0 : v);
      var txt = Math.abs(s).toFixed(1);
      var sign = s > 0 ? '+' : (s < 0 ? '−' : '');
      return sign + txt + '<span>' + (unit || '%') + '</span>';
    }

    function metricCell(label, val, unit, note) {
      var cls = val > 0 ? ' up' : (val < 0 ? ' down' : '');
      return '<div class="metrics__c">' +
        '<div class="metrics__l">' + label + '</div>' +
        '<div class="metrics__v' + cls + '">' + fmtPct(val, unit) + '</div>' +
        (note ? '<div class="metrics__n">' + note + '</div>' : '') +
        '</div>';
    }

    function renderMetrics(r) {
      var P = window.WB && WB.PERF;
      if (!P) return '';
      // 只有年度信/专题信才挂指标：半年信写于年中，不可能有全年数字
      if (r.kind !== 'annual' && r.kind !== 'special') return '';
      var cell = P[String(r.y)];
      if (!cell) return '';
      var data = r.era === 'partnership' ? cell.p : cell.b;
      if (!data) return '';
      var html = '', src = '';

      if (r.era === 'partnership' && data.length >= 3 && data[1] !== null) {
        var mkt = data[0], us = data[1], lp = data[2];
        html += metricCell('道琼斯工业指数', mkt, '%', '当年涨跌');
        html += metricCell('合伙基金', us, '%', '向合伙人分配前');
        if (lp !== null) html += metricCell('有限合伙人', lp, '%', '分配后到手');
        html += metricCell('相对道指', us - mkt, 'pp', (us >= mkt ? '领先' : '落后') + '道指');
        src = '数据取自信件内历年业绩表 · 合伙基金口径';
      } else if (data.length >= 2 && data[0] !== null) {
        var bv = data[0], sp = data[1];
        html += metricCell('每股账面价值', bv, '%', '年度变化');
        html += metricCell('标普500', sp, '%', '含股息');
        html += metricCell('相对业绩', bv - sp, 'pp', (bv >= sp ? '领先' : '落后') + '标普');
        src = '数据取自信件内历年业绩表 · 每股账面价值口径';
      }
      if (!html) return '';
      return '<div class="metrics">' + html + '</div>' +
        '<div class="metrics__src">' + src + '</div>';
    }

    function kickerOf(r) {
      var p = r.era === 'partnership';
      if (r.kind === 'half') return p ? 'A MID-YEAR PARTNERSHIP LETTER' : 'A MID-YEAR LETTER TO SHAREHOLDERS';
      if (r.kind === 'interim') return p ? 'AN INTERIM LETTER TO PARTNERS' : 'AN INTERIM LETTER TO SHAREHOLDERS';
      if (r.kind === 'special') return p ? 'A SPECIAL LETTER TO PARTNERS' : 'A SPECIAL LETTER TO SHAREHOLDERS';
      return p ? 'THE PARTNERSHIP LETTER TO LIMITED PARTNERS' : 'THE ANNUAL LETTER TO SHAREHOLDERS';
    }

    function renderHead(r) {
      var h = document.getElementById('lhead');
      var yr = r.k.split('_')[0];
      var p = r.era === 'partnership';
      var span = WB.INDEX.length
        ? WB.INDEX[0].k.split('_')[0] + '—' + WB.INDEX[WB.INDEX.length - 1].k.split('_')[0]
        : '';
      h.innerHTML =
        '<div class="arch">' +
          '<span>ARCHIVE NO. ' + span + ' · OMAHA, NEBRASKA</span>' +
          '<span>' + (p ? 'BUFFETT PARTNERSHIP, LTD.' : 'BERKSHIRE HATHAWAY INC.') +
          ' · LETTERS TO SHAREHOLDERS</span>' +
        '</div>' +
        '<div class="lhead__kick">' + kickerOf(r) + '</div>' +
        '<div class="lhead__y">' + yr + '</div>' +
        '<h1 class="lhead__t">' + esc(r.title) + '</h1>' +
        '<div class="lhead__meta">' +
        '<span>' + fmtDate(r.date, r.approx) + '</span><i>/</i>' +
        '<span>' + KIND_FULL[r.kind] + '</span><i>/</i>' +
        '<span>' + r.nz.toLocaleString() + ' 字</span><i>/</i>' +
        '<span>约 ' + r.min + ' 分钟</span>' +
        '</div>' +
        renderMetrics(r) +
        (r.guide
          ? '<div class="guide">' +
              '<div class="guide__l">导读</div>' +
              '<p>' + esc(r.guide) + '</p>' +
            '</div>'
          : '');
      var rb = document.getElementById('rbtitle');
      if (rb) rb.textContent = r.title;
    }

    function blocksHTML(blocks, lang) {
      var out = [], ledeDone = false;
      for (var i = 0; i < blocks.length; i++) {
        var b = blocks[i];
        if (b.t === 'p') {
          var cls = '';
          var okStart = /^[\u4e00-\u9fff]/.test(b.c);
          var isLabel = /^.{1,3}[：:]/.test(b.c);
          if (!ledeDone && okStart && !isLabel && b.c.length > 60 && i < 5) { cls = ' class="lede"'; ledeDone = true; }
          out.push('<p id="b' + i + '"' + cls + '>' + esc(b.c) + '</p>');
        } else if (b.t === 'h2') {
          out.push('<h2 id="b' + i + '">' + esc(b.c) + '</h2>');
        } else if (b.t === 'h3') {
          out.push('<h3 id="b' + i + '">' + esc(b.c) + '</h3>');
        } else if (b.t === 'li') {
          out.push('<ul><li id="b' + i + '">' + esc(b.c) + '</li></ul>');
        } else if (b.t === 'table') {
          var rows = b.c.map(function (row) {
            return '<tr>' + row.map(function (c) {
              var a = '';
              if (c.cs) a += ' colspan="' + c.cs + '"';
              if (c.rs) a += ' rowspan="' + c.rs + '"';
              return (c.h ? '<th' + a + '>' : '<td' + a + '>') + esc(c.t) + (c.h ? '</th>' : '</td>');
            }).join('') + '</tr>';
          }).join('');
          // 60 年业绩表之类的超长表格默认折叠，避免整页被数字占满
          if (b.c.length > 18) {
            var wide = Math.max.apply(null, b.c.map(function (r) { return r.length; }));
            out.push('<details class="tbx" id="b' + i + '">' +
              '<summary>表格 · ' + b.c.length + ' 行 × ' + wide + ' 列<em></em></summary>' +
              '<div class="tbl"><table>' + rows + '</table></div></details>');
          } else {
            out.push('<div class="tbl"><table>' + rows + '</table></div>');
          }
        }
      }
      return out.join('');
    }

    function render() {
      var host = document.getElementById('article');
      var cls = 'letter' + (state.face === 'sans' ? ' letter--sans' : '');
      var head = '';
      if (rec.letterhead) {
        head += '<div class="lhead-line">' + esc(rec.letterhead) + '</div>';
      }
      var greetZh = rec.greeting.zh ? '<p class="greet">' + esc(rec.greeting.zh) + '</p>' : '';
      var greetEn = rec.greeting.en ? '<p class="greet">' + esc(rec.greeting.en) + '</p>' : '';

      var zhCol = '<div class="letter ' + (state.face === 'sans' ? 'letter--sans' : '') + '">' +
        head + greetZh + blocksHTML(rec.zh, 'zh') + '</div>';
      var enCol = '<div class="letter letter--en">' +
        (rec.letterhead ? '<div class="lhead-line">&nbsp;</div>' : '') +
        greetEn + blocksHTML(rec.en, 'en') + '</div>';

      var main = document.querySelector('.reader');
      if (main) main.classList.toggle('is-bi', state.lang === 'bi');

      if (state.lang === 'zh') {
        host.className = 'body-col';
        host.innerHTML = zhCol;
      } else if (state.lang === 'en') {
        host.className = 'body-col';
        host.innerHTML = enCol;
      } else {
        host.className = 'body-col body-col--wide';
        host.innerHTML =
          '<div class="bi">' +
          '<div class="bi__col"><div class="bi__tag">中文</div>' + zhCol + '</div>' +
          '<div class="bi__col bi__col--en"><div class="bi__tag">English</div>' + enCol + '</div>' +
          '</div>';
      }
      document.documentElement.style.setProperty('--zoom', state.zoom);
      syncSeg();
    }

    function syncSeg() {
      document.querySelectorAll('[data-lang]').forEach(function (b) {
        b.classList.toggle('is-on', b.dataset.lang === state.lang);
      });
    }

    function bindTools() {
      document.querySelectorAll('[data-lang]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.lang = b.dataset.lang; store.set('lang', state.lang); render();
        });
      });
      var zi = document.getElementById('zin'), zo = document.getElementById('zout');
      function z(d) {
        state.zoom = Math.min(1.3, Math.max(.85, Math.round((state.zoom + d) * 100) / 100));
        store.set('zoom', state.zoom);
        document.documentElement.style.setProperty('--zoom', state.zoom);
      }
      zi && zi.addEventListener('click', function () { z(.05); });
      zo && zo.addEventListener('click', function () { z(-.05); });

      var f = document.getElementById('face');
      f && f.addEventListener('click', function () {
        state.face = state.face === 'serif' ? 'sans' : 'serif';
        store.set('face', state.face); render();
      });

      var pv = document.getElementById('pager');
      if (pv) {
        pv.innerHTML =
          (prev ? '<a class="prev" href="read.html?k=' + encodeURIComponent(prev) + '">' +
            '<span class="pager__dir">← 上一封</span><span class="pager__y">' + prev.split('_')[0] + '</span>' +
            '<span class="pager__t">' + (WB.INDEX.filter(function (x) { return x.k === prev; })[0] || {}).title + '</span></a>'
            : '<a class="is-empty"><span class="pager__dir">← 已是最早</span></a>') +
          (next ? '<a class="next" href="read.html?k=' + encodeURIComponent(next) + '">' +
            '<span class="pager__dir">下一封 →</span><span class="pager__y">' + next.split('_')[0] + '</span>' +
            '<span class="pager__t">' + (WB.INDEX.filter(function (x) { return x.k === next; })[0] || {}).title + '</span></a>'
            : '<a class="is-empty next"><span class="pager__dir">已是最新 →</span></a>');
      }
    }

    function bindKeys() {
      document.addEventListener('keydown', function (e) {
        if (/input|textarea/i.test(document.activeElement.tagName)) return;
        if (e.key === 'ArrowLeft' && prev) location.href = 'read.html?k=' + encodeURIComponent(prev);
        if (e.key === 'ArrowRight' && next) location.href = 'read.html?k=' + encodeURIComponent(next);
      });
    }

    function progressTrack() {
      var bar = document.getElementById('prog');
      var save = null;
      function calc() {
        var h = document.documentElement;
        var max = h.scrollHeight - h.clientHeight;
        var pct = max > 0 ? Math.min(1, h.scrollTop / max) : 0;
        if (bar) bar.style.width = (pct * 100) + '%';
        return pct;
      }
      addEventListener('scroll', function () {
        var pct = calc();
        clearTimeout(save);
        save = setTimeout(function () {
          if (pct > 0.02) store.set('progress', { k: key, pct: pct, at: Date.now() });
        }, 400);
      }, { passive: true });
      calc();
    }
  }

  /* ============================================================ boot */
  WB.initRead = initRead;

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    if (document.body.dataset.page === 'index') initIndex();
  });
})();
