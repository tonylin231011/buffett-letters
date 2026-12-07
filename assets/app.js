/* 巴菲特致股东的信 · 档案馆 — 交互层 */
(function () {
  'use strict';

  window.WB = window.WB || {};
  WB.DATA = WB.DATA || {};
  WB.INDEX = WB.INDEX || [];
  WB.add = function (rec) { WB.DATA[rec.k] = rec; };

  var KIND = { annual: '年报', half: '中期', interim: '预备信', special: '专题' };
  var KIND_FULL = { annual: '年度信', half: '中期报告', interim: '预备信', special: '专题信' };

  /* 信函格式识别：文首日期、通讯地址、文末落款 */
  var SIG_NAME  = /^(沃伦|Warren|查尔斯|Charles)/i;
  var SIG_TITLE = /^(董事会主席|董事长|副董事长|主席|总裁|普通合伙人|Chairman|Vice Chairman|President)/i;
  var SIG_DATE  = /^\d{4}\s*年\s*\d{1,2}\s*月(\s*\d{1,2}\s*日)?$/;
  var SIG_INIT  = /^(WEB|WEBeh|WEB\/)/i;
  var DATELINE  = /^\d{4}\s*年\s*\d{1,2}\s*月(\s*\d{1,2}\s*日)?$/;
  var ADDRESS   = /(PLAZA|Kiewit|基维特|基威特|Nebraska|Omaha|奥马哈|内布拉斯加)/i;
  var DOCTAG    = /^\d{4}\s*年\s*(信函|信件|致股东信|年报)$/;
  var SEP       = /^[*＊\s·•—–]{5,}$/;
  var GREET     = /^致.{2,40}[:：]$/;
  var NOTE      = /^(注|附注|附言|又及|附)[：:]/;

  /* ------------------------------------------------ 存储 */
  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('wb.' + k); return v === null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem('wb.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ------------------------------------------------ 已读奖章
     一天读一封是件长活，所以给它留一本账：localStorage 里存 {信件key: 首次标记时间}。
     阅读页收一枚奖章，归档页每张卡片盖一枚小章，首页显示进度和「下一封未读」。
     只存本地，不上传，换浏览器不会同步。 */
  function readMap() {
    var m = store.get('read', {});
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  }
  function isRead(k) { return !!readMap()[k]; }
  function readCount() { return Object.keys(readMap()).length; }
  function setRead(k, on) {
    var m = readMap();
    if (on) { if (!m[k]) m[k] = Date.now(); }
    else { delete m[k]; }
    store.set('read', m);
    return Object.keys(m).length;
  }
  /* 按归档顺序取下一封没读过的：读完一封，下一封自然接上 */
  function nextUnread(afterKey) {
    var idx = WB.INDEX, m = readMap(), start = 0;
    if (afterKey) {
      for (var j = 0; j < idx.length; j++) {
        if (idx[j].k === afterKey) { start = j + 1; break; }
      }
    }
    for (var i = start; i < idx.length; i++) { if (!m[idx[i].k]) return idx[i]; }
    for (var q = 0; q < start; q++) { if (!m[idx[q].k]) return idx[q]; }
    return null;
  }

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

  /* ------------------------------------------------ 纸张：暖白 / 羊皮 / 夜读 */
  var PAPERS = ['warm', 'sepia', 'night'];

  function initPaper() {
    var p = store.get('paper', null);
    if (!p || PAPERS.indexOf(p) < 0) {
      p = (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'night' : 'warm';
    }
    applyPaper(p);

    document.querySelectorAll('[data-paper-btn]').forEach(function (b) {
      b.addEventListener('click', function () { applyPaper(b.dataset.paperBtn, true); });
    });
    /* 单键循环，兼容窄屏 */
    document.querySelectorAll('[data-act="theme"]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = PAPERS.indexOf(document.documentElement.dataset.paper || 'warm');
        applyPaper(PAPERS[(i + 1) % PAPERS.length], true);
      });
    });
  }

  function applyPaper(p, save) {
    document.documentElement.dataset.paper = p;
    if (save) store.set('paper', p);
    document.querySelectorAll('[data-paper-btn]').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.paperBtn === p);
    });
    document.querySelectorAll('[data-act="theme"]').forEach(function (b) {
      b.textContent = p === 'night' ? '☀' : (p === 'sepia' ? '◑' : '☾');
    });
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.content = p === 'night' ? '#16151a' : (p === 'sepia' ? '#f0e4cb' : '#faf7f0');
  }

  /* ------------------------------------------------ 排版设置（跨页共享） */
  var TYPO_KEYS = ['face', 'size', 'lead', 'measure', 'indent'];
  var TYPO_DEFAULT = { face: 'song', size: 3, lead: 'normal', measure: 'normal', indent: 0 };
  var FACE_NAME = { song: '宋体', hei: '黑体', kai: '楷体', fang: '仿宋' };

  function getTypo() {
    var s = store.get('typo', {}) || {};
    var out = {};
    TYPO_KEYS.forEach(function (k) {
      out[k] = (s[k] === undefined || s[k] === null) ? TYPO_DEFAULT[k] : s[k];
    });
    if (!FACE_NAME[out.face]) out.face = 'song';
    out.size = Math.min(5, Math.max(1, parseInt(out.size, 10) || 3));
    if (['tight', 'normal', 'loose'].indexOf(out.lead) < 0) out.lead = 'normal';
    if (['narrow', 'normal', 'wide'].indexOf(out.measure) < 0) out.measure = 'normal';
    out.indent = out.indent ? 1 : 0;
    return out;
  }

  function applyTypo(t, save) {
    var de = document.documentElement;
    de.dataset.face = t.face;
    de.dataset.size = String(t.size);
    de.dataset.lead = t.lead;
    de.dataset.measure = t.measure;
    de.dataset.indent = String(t.indent);
    if (save) store.set('typo', t);
    document.querySelectorAll('[data-set-face]').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.setFace === t.face);
    });
    document.querySelectorAll('[data-set-size]').forEach(function (b) {
      b.classList.toggle('is-on', +b.dataset.setSize === t.size);
    });
    document.querySelectorAll('[data-set-lead]').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.setLead === t.lead);
    });
    document.querySelectorAll('[data-set-measure]').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.setMeasure === t.measure);
    });
    document.querySelectorAll('[data-set-indent]').forEach(function (b) {
      b.classList.toggle('is-on', +b.dataset.setIndent === t.indent);
    });
    var fn = document.getElementById('typo-facename');
    if (fn) fn.textContent = FACE_NAME[t.face];
  }

  function initTypo() {
    applyTypo(getTypo(), false);

    var box = document.createElement('div');
    box.className = 'typo';
    box.id = 'typo';
    box.innerHTML =
      '<div class="typo__panel" role="dialog" aria-label="排版设置">' +
        '<div class="typo__head"><b>排版</b><button type="button" data-act="typo-close">完成</button></div>' +
        '<div class="typo__row"><div class="typo__l">字体 <span id="typo-facename"></span></div>' +
          '<div class="typo__opts typo__opts--4">' +
            '<button type="button" data-set-face="song">宋体</button>' +
            '<button type="button" data-set-face="hei">黑体</button>' +
            '<button type="button" data-set-face="kai">楷体</button>' +
            '<button type="button" data-set-face="fang">仿宋</button>' +
          '</div></div>' +
        '<div class="typo__row"><div class="typo__l">字号</div>' +
          '<div class="typo__opts">' +
            '<button type="button" data-set-size="1">A</button>' +
            '<button type="button" data-set-size="2">A</button>' +
            '<button type="button" data-set-size="3">A</button>' +
            '<button type="button" data-set-size="4">A</button>' +
            '<button type="button" data-set-size="5">A</button>' +
          '</div></div>' +
        '<div class="typo__row"><div class="typo__l">行距</div>' +
          '<div class="typo__opts">' +
            '<button type="button" data-set-lead="tight">紧</button>' +
            '<button type="button" data-set-lead="normal">标准</button>' +
            '<button type="button" data-set-lead="loose">舒展</button>' +
          '</div></div>' +
        '<div class="typo__row"><div class="typo__l">栏宽</div>' +
          '<div class="typo__opts">' +
            '<button type="button" data-set-measure="narrow">窄</button>' +
            '<button type="button" data-set-measure="normal">标准</button>' +
            '<button type="button" data-set-measure="wide">宽</button>' +
          '</div></div>' +
        '<div class="typo__row"><div class="typo__l">段落</div>' +
          '<div class="typo__opts">' +
            '<button type="button" data-set-indent="0">段间距</button>' +
            '<button type="button" data-set-indent="1">首行缩进</button>' +
          '</div></div>' +
        '<div class="typo__row"><div class="typo__l">纸张</div>' +
          '<div class="typo__opts">' +
            '<button type="button" data-paper-btn="warm">暖白</button>' +
            '<button type="button" data-paper-btn="sepia">羊皮</button>' +
            '<button type="button" data-paper-btn="night">夜读</button>' +
          '</div></div>' +
        '<p class="typo__hint">楷体、仿宋使用系统自带字体，设备上没装会自动回落到宋体。' +
        '设置保存在本机，换页面不丢。</p>' +
      '</div>';
    document.body.appendChild(box);

    function open() { box.classList.add('is-open'); }
    function close() { box.classList.remove('is-open'); }

    box.addEventListener('click', function (e) {
      if (e.target === box) { close(); return; }
      var b = e.target.closest('button');
      if (!b) return;
      var t = getTypo(), d = b.dataset;
      if (d.setFace) t.face = d.setFace;
      else if (d.setSize) t.size = +d.setSize;
      else if (d.setLead) t.lead = d.setLead;
      else if (d.setMeasure) t.measure = d.setMeasure;
      else if (d.setIndent !== undefined) t.indent = +d.setIndent;
      else if (d.paperBtn) { applyPaper(d.paperBtn, true); return; }
      else if (b.dataset.act === 'typo-close') { close(); return; }
      else return;
      applyTypo(t, true);
    });

    document.querySelectorAll('[data-act="typo"]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); open(); });
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    applyTypo(getTypo(), false);   // 面板注入后同步一次高亮
  }

  /* 窄屏导航：注入汉堡按钮 */
  function initNavToggle() {
    var bar = document.querySelector('.topbar__in');
    var nav = bar && bar.querySelector('.nav');
    if (!nav) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'navtoggle';
    btn.setAttribute('aria-label', '菜单');
    btn.innerHTML = '<span></span>';
    bar.appendChild(btn);
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      nav.classList.toggle('is-open');
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.topbar')) nav.classList.remove('is-open');
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) nav.classList.remove('is-open');
    });
  }

  /* ------------------------------------------------ 术语气泡 */
  var GL = (window.WB && WB.GLOSSARY) || null;
  var GL_KEYS = GL ? Object.keys(GL).sort(function (a, b) { return b.length - a.length; }) : [];

  var glpEl = null;
  function ensureGlp() {
    if (glpEl) return glpEl;
    glpEl = document.createElement('div');
    glpEl.className = 'glp';
    glpEl.addEventListener('click', function (e) { e.stopPropagation(); });
    document.body.appendChild(glpEl);
    return glpEl;
  }

  function closeGlp() {
    if (!glpEl) return;
    glpEl.classList.remove('is-open');
  }

  function openGlp(btn) {
    var k = btn.dataset.g, g = GL && GL[k];
    if (!g) return;
    var el = ensureGlp();
    el.innerHTML =
      '<div class="glp__h">' + esc(k) + (g.en ? '<em>' + esc(g.en) + '</em>' : '') + '</div>' +
      '<p class="glp__b">' + esc(g.d) + '</p>' +
      (g.k ? '<a class="glp__a" href="read.html?k=' + encodeURIComponent(g.k) + '">延伸 · ' + g.k + ' 年信 →</a>' : '');

    var w = Math.min(310, innerWidth * .8);
    el.style.width = w + 'px';
    el.classList.add('is-open');

    var r = btn.getBoundingClientRect();
    var hh = el.offsetHeight;
    var above = r.top > hh + 16;
    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(10, Math.min(left, innerWidth - w - 10));

    el.classList.toggle('is-below', !above);
    el.style.left = left + scrollX + 'px';
    el.style.top = (above ? r.top + scrollY - hh - 10 : r.bottom + scrollY + 10) + 'px';
    el.style.setProperty('--ax', Math.max(14, Math.min(r.left + r.width / 2 - left, w - 14)) + 'px');
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.gl');
    if (t) { e.preventDefault(); openGlp(t); return; }
    if (!e.target.closest('.glp')) closeGlp();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeGlp(); });
  addEventListener('scroll', closeGlp, { passive: true });

  /* 把一段正文里第一次出现的术语包成虚线词 */
  function annotate(text, used, budget) {
    var out = esc(text);
    if (!GL || !GL_KEYS.length || budget <= 0) return out;
    var hits = [];
    for (var i = 0; i < GL_KEYS.length; i++) {
      if (hits.length >= budget) break;
      var k = GL_KEYS[i];
      if (used[k]) continue;
      var pos = out.indexOf(k);
      if (pos < 2) continue;                 // 避开段首两个字
      hits.push({ k: k, p: pos, len: k.length });
      used[k] = 1;
    }
    hits.sort(function (a, b) { return b.p - a.p; });
    hits.forEach(function (x) {
      out = out.slice(0, x.p) +
        '<button class="gl" type="button" data-g="' + esc(x.k) + '">' +
        out.slice(x.p, x.p + x.len) + '</button>' +
        out.slice(x.p + x.len);
    });
    return out;
  }

  /* ============================================================ 首页 */
  function initIndex() {
    var list = WB.INDEX.slice();
    var maxNz = Math.max.apply(null, list.map(function (r) { return r.nz; }));
    var state = { filter: 'all', q: '' };

    renderTimeline(list, maxNz);
    renderGrid();

    /* 从阅读页按返回键回来时，浏览器会直接用缓存页，勾选状态得重画一遍 */
    addEventListener('pageshow', function (e) {
      if (e.persisted) { renderGrid(); }
    });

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
    if (prog && prog.k) {
      var rec = list.filter(function (r) { return r.k === prog.k; })[0];
      if (rec) {
        box.innerHTML =
          '<a class="resume" href="read.html?k=' + encodeURIComponent(rec.k) + '">' +
          '<span class="resume__l">继续阅读</span>' +
          '<span class="resume__y">' + rec.k.split('_')[0] + '</span>' +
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

      var y0 = rows[0].y, y1 = rows[rows.length - 1].y, n = Math.max(1, y1 - y0 + 1);
      var byYear = {};
      rows.forEach(function (r) { (byYear[r.y] = byYear[r.y] || []).push(r); });

      var html = '';
      Object.keys(byYear).map(Number).sort(function (a, b) { return a - b; }).forEach(function (y) {
        var arr = byYear[y], k = arr.length, slot = 100 / n;
        arr.forEach(function (r, j) {
          var h = 8 + 92 * Math.pow(r.nz / max, 0.95);
          var w = slot / k;
          var left = (y - y0) * slot + j * w;
          var cls = r.kind !== 'annual' ? 'is-s' : (r.era === 'partnership' ? 'is-p' : '');
          html += '<a href="read.html?k=' + encodeURIComponent(r.k) + '"' +
            ' class="' + cls + '"' +
            ' style="left:' + left.toFixed(3) + '%;width:calc(' + w.toFixed(3) + '% - 1.5px);--h:' + h.toFixed(1) + '"' +
            ' title="' + esc(r.title + ' · ' + (r.ap || r.date)) + ' · ' + r.nz.toLocaleString() + ' 字"></a>';
        });
      });
      tl.innerHTML = html;

      var axis = document.getElementById('tlaxis');
      if (!axis) return;
      var seen = {}, labels = '';
      rows.forEach(function (r) {
        var d = Math.floor(r.y / 10) * 10;
        if (seen[d]) return;
        seen[d] = 1;
        var pct = d < 1960 ? 0 : ((d - y0) / n) * 100;
        labels += '<span style="left:' + pct.toFixed(3) + '%">' +
          (d < 1960 ? '1957' : d + 's') + '</span>';
      });
      axis.innerHTML = labels;
      var spans = axis.querySelectorAll('span');
      if (spans.length) spans[0].style.transform = 'none';
    }

    function pass(r) {
      if (state.filter === 'all') return true;
      if (state.filter === 'unread') return !isRead(r.k);
      if (state.filter === 'partnership') return r.era === 'partnership';
      if (state.filter === 'annual') return r.kind === 'annual' && r.era === 'berkshire';
      if (state.filter === 'other') return r.kind !== 'annual';
      return true;
    }

    function renderGrid() {
      var host = document.getElementById('grid');
      renderProgress();
      var rows = list.filter(pass);
      if (state.q) {
        var q = state.q.toLowerCase();
        rows = rows.filter(function (r) {
          return (r.title + ' ' + r.ex + ' ' + r.k).toLowerCase().indexOf(q) >= 0;
        });
      }
      var cnt = document.getElementById('fcount');
      if (cnt) {
        cnt.textContent = rows.length === list.length
          ? list.length + ' 封'
          : rows.length + ' / ' + list.length + ' 封';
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
      var done = isRead(r.k);
      return '<a class="card' + (done ? ' is-read' : '') + '" href="read.html?k=' + encodeURIComponent(r.k) + '">' +
        '<div class="card__top">' +
        '<span class="card__y">' + r.k.split('_')[0] + '</span>' +
        (done ? '<span class="card__seal medal medal--sm" role="img" aria-label="已读完"><b>★</b></span>' : '') +
        '<span class="card__kind ' + (r.kind === 'annual' ? 'is-annual' : '') + '">' + KIND[r.kind] + '</span>' +
        '</div>' +
        '<p class="card__ex">' + esc(r.ex) + '</p>' +
        '<div class="card__meta"><span>' + (r.ap || r.date || '') + '</span>' +
        '<span class="card__len">' + num(r.nz) + ' 字 · ' + r.min + ' 分</span></div>' +
        '</a>';
    }

    /* 阅读进度条 + 下一封未读：把「一天一封」这件长活量化出来 */
    function renderProgress() {
      var n = readCount(), total = list.length;
      var pn = document.getElementById('rp-n'), pt = document.getElementById('rp-t'),
          pb = document.getElementById('rp-bar'), pv = document.getElementById('rp-next'),
          cu = document.getElementById('chipunread'), box = document.getElementById('rprog'),
          pm = document.getElementById('rp-medal');

      if (pn) pn.textContent = n;
      if (pt) pt.textContent = total;
      if (pb) pb.style.width = (total ? (n / total) * 100 : 0).toFixed(2) + '%';
      if (cu) cu.textContent = n && n < total ? (total - n) : '';
      /* 收下第一枚奖章之前它是灰的，收下之后才点金 */
      if (pm) pm.classList.toggle('is-on', n > 0);
      if (box) {
        box.hidden = false;
        box.classList.toggle('is-empty', n === 0);
        box.classList.toggle('is-done', n >= total && total > 0);
      }

      var m = readMap(), last = null, t = 0;
      Object.keys(m).forEach(function (k) { if (m[k] > t) { t = m[k]; last = k; } });
      var nx = nextUnread(last);
      if (pv) {
        if (nx) {
          pv.href = 'read.html?k=' + encodeURIComponent(nx.k);
          pv.innerHTML = '下一封未读 · <b>' + nx.k.split('_')[0] + '</b> →';
        } else {
          pv.href = 'read.html?k=' + encodeURIComponent(list[0].k);
          pv.innerHTML = '八十六封全部读完';
        }
      }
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
        body.innerHTML = '<div class="search__stat">正在载入全文索引（约 132 万字）…</div>';
        loadScript('data/search.js').then(function () {
          loaded = true; loading = false;
          body.innerHTML = '<div class="search__stat">输入关键词，检索全部 86 封信的正文</div>';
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
      if (!q) { body.innerHTML = '<div class="search__stat">输入关键词，检索全部 86 封信的正文</div>'; return; }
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

  /* ============================================================ 金句卡片 */
  var CARD = {
    W: 900, H: 1125,
    paper: '#f7f2e4', paper2: '#fdfaf1',
    ink: '#1b1813', ink2: '#4a4133', ink3: '#8a7d66',
    accent: '#8c2f1b', gold: '#9a7b46'
  };

  function wrapCJK(ctx, text, maxW) {
    /* 连续的数字/拉丁串打包成不可拆的 token，避免 "19.46" 被拆成两行 */
    var tokens = [], buf = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '\n') { if (buf) { tokens.push(buf); buf = ''; } tokens.push('\n'); continue; }
      if (/[0-9A-Za-z.,%$+\-\/]/.test(ch)) { buf += ch; }
      else { if (buf) { tokens.push(buf); buf = ''; } tokens.push(ch); }
    }
    if (buf) tokens.push(buf);

    var NO_HEAD = '\uFF0C\u3002\u3001\uFF1B\uFF1A\uFF1F\uFF01\uFF09\u300D\u300F\u3011\u201D\u2019%';
    var lines = [], cur = '';
    for (var j = 0; j < tokens.length; j++) {
      var tk = tokens[j];
      if (tk === '\n') { lines.push(cur); cur = ''; continue; }
      var test = cur + tk;
      if (ctx.measureText(test).width > maxW && cur) {
        if (tk.length === 1 && NO_HEAD.indexOf(tk) >= 0) { lines.push(test); cur = ''; }
        else { lines.push(cur); cur = tk; }
      } else cur = test;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function drawGrain(ctx, w, h) {
    ctx.save();
    ctx.globalAlpha = .035;
    for (var i = 0; i < 2600; i++) {
      var x = Math.random() * w, y = Math.random() * h;
      ctx.fillStyle = Math.random() > .5 ? '#5a4a2a' : '#ffffff';
      ctx.fillRect(x, y, 1.4, 1.4);
    }
    ctx.restore();
  }

  function drawSeal(ctx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.07);
    ctx.globalAlpha = .86;
    ctx.strokeStyle = CARD.accent;
    ctx.lineWidth = 5;
    var w = 92, h = 146;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-w / 2 + 9, -h / 2 + 9, w - 18, h - 18);
    ctx.fillStyle = CARD.accent;
    ctx.font = '600 40px "Noto Serif SC", "Songti SC", "SimSun", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var chars = ['信', '达', '雅'];
    for (var i = 0; i < 3; i++) {
      ctx.fillText(chars[i], 0, -42 + i * 44);
    }
    ctx.restore();
  }

  function pickQuote(t) {
    t = String(t).trim().replace(/\s+/g, ' ');
    if (t.length <= 92) return t;
    for (var i = 28; i < Math.min(t.length, 100); i++) {
      if ('\u3002\uFF01\uFF1F\uFF1B'.indexOf(t[i]) >= 0) return t.slice(0, i + 1);
    }
    return t.slice(0, 84) + '\u2026';
  }

  function buildCard(sentence, meta, cb) {
    var c = document.createElement('canvas');
    var dpr = 2;
    c.width = CARD.W * dpr; c.height = CARD.H * dpr;
    var ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);

    var W = CARD.W, H = CARD.H;

    /* 纸底 + 极轻的边角晕染 */
    ctx.fillStyle = CARD.paper;
    ctx.fillRect(0, 0, W, H);
    var g = ctx.createRadialGradient(W / 2, H / 2, H * .2, W / 2, H / 2, H * .78);
    g.addColorStop(0, 'rgba(255,255,255,.35)');
    g.addColorStop(1, 'rgba(120,95,50,.1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    drawGrain(ctx, W, H);

    /* 双线边框 */
    ctx.strokeStyle = CARD.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(38, 38, W - 76, H - 76);
    ctx.lineWidth = 1;
    ctx.strokeRect(50, 50, W - 100, H - 100);

    /* 顶栏 */
    ctx.fillStyle = CARD.ink3;
    ctx.font = '600 15px "Playfair Display", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.letterSpacing = '4px';
    ctx.fillText('BERKSHIRE HATHAWAY', W / 2, 108);

    ctx.fillStyle = CARD.accent;
    ctx.font = '600 13px "Playfair Display", Georgia, serif';
    ctx.letterSpacing = '3px';
    ctx.fillText('LETTERS TO SHAREHOLDERS', W / 2, 132);
    ctx.letterSpacing = '0px';

    ctx.strokeStyle = 'rgba(140,47,27,.5)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(W / 2 - 42, 146); ctx.lineTo(W / 2 + 42, 146); ctx.stroke();

    /* 引言：按长度自适应字号，垂直居中于刊头与出处之间 */
    var text = sentence.trim().replace(/\s+/g, ' ');
    var maxW = W - 200;
    var size = text.length > 150 ? 33 : text.length > 115 ? 38 :
               text.length > 85 ? 44 : text.length > 55 ? 50 : 56;
    var lines;
    for (;;) {
      ctx.font = '400 ' + size + 'px "Noto Serif SC", "Songti SC", "SimSun", serif';
      lines = wrapCJK(ctx, text, maxW);
      if (lines.length * size * 1.72 < H - 560 || size <= 25) break;
      size -= 2;
    }
    var lh = size * 1.72;
    var blockH = lines.length * lh;
    var top = 210, bottom = H - 300;
    var startY = top + Math.max(0, (bottom - top - blockH) / 2) + size * .78;

    ctx.fillStyle = CARD.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '400 ' + size + 'px "Noto Serif SC", "Songti SC", "SimSun", serif';
    lines.forEach(function (ln, i) {
      ctx.fillText(ln, 100, startY + i * lh);
    });

    /* 大引号装饰 */
    ctx.save();
    ctx.globalAlpha = .1;
    ctx.fillStyle = CARD.accent;
    ctx.font = '400 340px "Playfair Display", Georgia, serif';
    ctx.fillText('\u201C', 68, 372);
    ctx.restore();

    /* 出处 */
    var y = H - 232;
    ctx.strokeStyle = 'rgba(140,47,27,.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(100, y - 40); ctx.lineTo(100 + 46, y - 40); ctx.stroke();

    ctx.fillStyle = CARD.ink2;
    ctx.font = '500 22px "Noto Serif SC", "Songti SC", "SimSun", serif';
    ctx.fillText(meta.zh, 100, y);

    ctx.fillStyle = CARD.ink3;
    ctx.font = '400 14px "Playfair Display", Georgia, serif';
    ctx.letterSpacing = '1.6px';
    ctx.fillText(meta.en, 100, y + 30);
    ctx.letterSpacing = '0px';

    /* 印章 */
    drawSeal(ctx, W - 148, H - 210);

    /* 页脚 */
    ctx.fillStyle = 'rgba(140,47,27,.75)';
    ctx.font = '400 13px "Playfair Display", Georgia, serif';
    ctx.letterSpacing = '2px';
    ctx.textAlign = 'left';
    ctx.fillText('BUFFETT LETTERS \u00B7 1957\u20142024', 95, H - 74);
    ctx.letterSpacing = '0px';

    cb(c);
  }

  function openCard(sentence, meta) {
    if (!sentence || sentence.length < 8) return;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { paint(); });
    } else paint();

    function paint() {
      buildCard(sentence, meta, function (canvas) {
        var box = document.getElementById('qcard');
        var view = document.getElementById('qview');
        var img = canvas.toDataURL('image/png');
        view.innerHTML = '<img alt="金句卡片" src="' + img + '">';
        box.classList.add('is-open');
        document.body.style.overflow = 'hidden';

        var dl = document.getElementById('qdown');
        dl.onclick = function () {
          var a = document.createElement('a');
          a.download = 'buffett-' + meta.k + '.png';
          a.href = img;
          a.click();
        };
      });
    }
  }

  function bindCard() {
    var box = document.getElementById('qcard');
    if (!box) return;
    box.addEventListener('click', function (e) {
      if (e.target === box || e.target.dataset.act === 'close') {
        box.classList.remove('is-open');
        document.body.style.overflow = '';
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && box.classList.contains('is-open')) {
        box.classList.remove('is-open');
        document.body.style.overflow = '';
      }
    });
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
      lang: store.get('lang', 'zh')
    };
    if (['zh', 'en', 'bi', 'stack'].indexOf(state.lang) < 0) state.lang = 'zh';

    document.title = rec.title + ' · 巴菲特致股东的信';
      var md = document.querySelector('meta[name="description"]');
      if (md) md.setAttribute('content', rec.title + '全文：中文全译、英文原文' +
        (rec.guide ? '。' + rec.guide.slice(0, 90) : ''));
    renderHead(rec);
    render();
    bindTools();
    bindMark();
    bindCard();
    bindKeys();
    progressTrack();

    /* 读过就收章：按钮在工具条里，收下之后信头压一枚奖章 */
    function bindMark() {
      var btn = document.getElementById('donebtn');
      var seal = document.getElementById('lseal');
      var wrap = document.getElementById('donewrap');

      function paint() {
        var on = isRead(key);
        if (btn) {
          btn.classList.toggle('is-on', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          var t = btn.querySelector('.medalbtn__t');
          if (t) t.textContent = on ? '已读完' : '标记读完';
          btn.title = on
            ? '这枚奖章已经收下了。再点一下退回。'
            : '读完这封就点一下，收起一枚奖章；档案馆会记住。';
        }
        if (seal) seal.hidden = !on;
        if (wrap) wrap.classList.toggle('is-on', on);
      }

      if (btn) {
        btn.addEventListener('click', function () {
          var on = !isRead(key);
          setRead(key, on);
          paint();
          btn.classList.remove('is-hint');
          if (on) {
            btn.classList.add('is-pop');
            setTimeout(function () { btn.classList.remove('is-pop'); }, 700);
          }
        });
      }
      paint();
      return paint;
    }

    /* 滚到接近末尾还没收章，就轻轻提示一下，不自动标记 */
    function hintMark() {
      var btn = document.getElementById('donebtn');
      if (btn && !isRead(key)) btn.classList.add('is-hint');
    }

    if (location.hash) {
      var el = document.getElementById(location.hash.slice(1));
      if (el) setTimeout(function () {
        var ty = el.getBoundingClientRect().top + scrollY - 90;
        window.scrollTo({ top: ty, behavior: 'smooth' });
        el.classList.add('flash');
        setTimeout(function () { el.classList.remove('flash'); }, 2400);
      }, 120);
    }

    function fmtPct(v, unit) {
      if (v === null || v === undefined || isNaN(v)) return '';
      var s = (Math.abs(v) < 0.05 ? 0 : v);
      var txt = Math.abs(s).toFixed(1);
      var sign = s > 0 ? '+' : (s < 0 ? '\u2212' : '');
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
      if (r.kind !== 'annual' && r.kind !== 'special') return '';
      var cell = P[String(r.y)];
      if (!cell) return '';
      var data = r.era === 'partnership' ? cell.p : cell.b;
      if (!data) return '';
      var html = '', caliber = '';

      if (r.era === 'partnership' && data.length >= 3 && data[1] !== null) {
        var mkt = data[0], us = data[1], lp = data[2];
        html += metricCell('道琼斯工业指数', mkt, '%', '当年涨跌');
        html += metricCell('合伙基金', us, '%', '向合伙人分配前');
        if (lp !== null) html += metricCell('有限合伙人', lp, '%', '分配后到手');
        html += metricCell('相对道指', us - mkt, 'pp', (us >= mkt ? '领先' : '落后') + '道指');
        caliber = '合伙基金口径';
      } else if (data.length >= 2 && data[0] !== null) {
        var bv = data[0], sp = data[1];
        html += metricCell('每股账面价值', bv, '%', '年度变化');
        html += metricCell('标普500', sp, '%', '含股息');
        html += metricCell('相对业绩', bv - sp, 'pp', (bv >= sp ? '领先' : '落后') + '标普');
        caliber = '每股账面价值口径';
      }
      if (!html) return '';
      return '<div class="metrics">' + html + '</div>' +
        '<div class="metrics__src">' +
          '<span>数字取自本封信内的历年业绩表</span>' +
          '<span>' + caliber + '</span>' +
        '</div>';
    }

    function kickerOf(r) {
      var p = r.era === 'partnership';
      if (r.kind === 'half') return p ? 'A Mid-Year Partnership Letter' : 'A Mid-Year Letter to Shareholders';
      if (r.kind === 'interim') return p ? 'An Interim Letter to Partners' : 'An Interim Letter to Shareholders';
      if (r.kind === 'special') return p ? 'A Special Letter to Partners' : 'A Special Letter to Shareholders';
      return p ? 'The Partnership Letter to Limited Partners' : 'The Annual Letter to Shareholders';
    }

    function renderHead(r) {
      var h = document.getElementById('lhead');
      var yr = r.k.split('_')[0];
      var p = r.era === 'partnership';
      var rest = r.title.indexOf(yr) === 0
        ? r.title.slice(yr.length).replace(/^\s+/, '')
        : r.title;
      var first = WB.INDEX[0].k.split('_')[0];
      var last = WB.INDEX[WB.INDEX.length - 1].k.split('_')[0];
      var no = ('0' + (pos + 1)).slice(-2);

      h.innerHTML =
        '<div class="lhead__top">' +
          '<span>Archive ' + first + '\u2014' + last + '</span>' +
          '<span>' + (p ? 'Buffett Partnership, Ltd.' : 'Berkshire Hathaway Inc.') + '</span>' +
          '<span>No. ' + no + ' / ' + WB.INDEX.length + '</span>' +
        '</div>' +
        '<div class="lhead__kick">' + kickerOf(r) + '</div>' +
        '<h1 class="lhead__h">' +
          '<span class="lhead__y">' + yr + '</span>' +
          (rest ? '<span class="lhead__t">' + esc(rest) + '</span>' : '') +
        '</h1>' +
        '<div class="rule-double lhead__rule"></div>' +
        '<div class="lhead__meta">' +
          '<span>' + fmtDate(r.date, r.approx) + '</span><em>/</em>' +
          '<span>' + KIND_FULL[r.kind] + '</span><em>/</em>' +
          '<span>' + r.nz.toLocaleString() + ' 字</span><em>/</em>' +
          '<span>约 ' + r.min + ' 分钟</span>' +
        '</div>' +
        renderMetrics(r) +
        (r.guide
          ? '<div class="guide">' +
              '<div class="guide__l">导读 · Editor\u2019s Note</div>' +
              '<p>' + esc(r.guide) + '</p>' +
            '</div>'
          : '') +
        '<span class="lhead__seal" id="lseal" hidden role="img" aria-label="已读完">' +
          '<span class="lhead__ribbon" aria-hidden="true"></span>' +
          '<span class="medal medal--lg"><b>已读完</b><i>FINISHED</i></span>' +
        '</span>';
      var rb = document.getElementById('rbtitle');
      if (rb) rb.textContent = r.title;
    }

    /* 信末落款 */
    function isSig(b) {
      if (b.t !== 'p') return false;
      var c = b.c.trim();
      if (c.length > 44) return false;
      return SIG_NAME.test(c) || SIG_TITLE.test(c) || SIG_DATE.test(c) || SIG_INIT.test(c);
    }

    function sigLines(c) {
      return c
        .replace(/(巴菲特|Buffett)\s*(?=(董事会主席|董事长|副董事长|主席|总裁))/gi, '$1\n')
        .replace(/((?:董事会主席|董事长|副董事长|总裁|主席))\s*(?=\d{4})/g, '$1\n')
        .replace(/(巴菲特|Buffett)\s*(?=\d{4})/gi, '$1\n')
        .split('\n')
        .map(function (t) { return t.trim(); })
        .filter(Boolean);
    }

    function findSig(blocks) {
      var lo = Math.max(0, blocks.length - 12);
      var runs = [], start = -1;
      for (var j = lo; j <= blocks.length; j++) {
        var s = j < blocks.length && blocks[j].t === 'p' && isSig(blocks[j]);
        if (s) { if (start < 0) start = j; }
        else if (start >= 0) { runs.push([start, j]); start = -1; }
      }
      var pick = null;
      runs.forEach(function (r) {
        if (r[1] - r[0] >= 2 && (!pick || r[1] >= pick[1])) pick = r;
      });
      if (!pick && runs.length) {
        var last = runs[runs.length - 1];
        if (last[1] === blocks.length) pick = last;
      }
      return pick || [blocks.length, blocks.length];
    }

    function sigHTML(lines) {
      return '<div class="sig">' + lines.map(function (t) {
        if (SIG_DATE.test(t)) return '<span class="sig__d">' + esc(t) + '</span>';
        if (SIG_TITLE.test(t)) return '<span class="sig__t">' + esc(t) + '</span>';
        return '<span class="sig__n">' + esc(t) + '</span>';
      }).join('') + '</div>';
    }

    function blocksHTML(blocks, lang, enQueue) {
      var out = [], ledeDone = false, paraSeen = 0;
      var sigRange = findSig(blocks), sigStart = sigRange[0], sigEnd = sigRange[1];
      var sigBuf = [];
      for (var k = sigStart; k < sigEnd; k++) sigBuf = sigBuf.concat(sigLines(blocks[k].c));

      var used = {}, budget = 7;

      for (var i = 0; i < blocks.length; i++) {
        if (i === sigStart && sigBuf.length) out.push(sigHTML(sigBuf));
        if (i >= sigStart && i < sigEnd) continue;

        var b = blocks[i];
        if (b.t === 'p') {
          var cls = '', text = b.c, t = text.trim();
          if (SEP.test(t)) {
            out.push('<div class="sep" aria-hidden="true"></div>');
            continue;
          } else if (lang === 'zh' && i < 3 && DATELINE.test(t)) {
            cls = ' class="dateline"';
          } else if (lang === 'zh' && i < 3 && DOCTAG.test(t)) {
            cls = ' class="addr"';
          } else if (lang === 'zh' && i < 3 && ADDRESS.test(text) && text.length < 110) {
            cls = ' class="addr"';
          } else if (GREET.test(t)) {
            cls = ' class="greet"';
          } else if (NOTE.test(t)) {
            cls = ' class="note"';
          } else if (!ledeDone && paraSeen === 0 && text.length > 45 &&
                     /^[\u4e00-\u9fff]/.test(text) && !/^[一二三四五六七八九十]/.test(text)) {
            cls = ' class="lede"'; ledeDone = true;
          }
          if (!/dateline|addr|greet/.test(cls)) paraSeen++;

          var inner;
          if (lang === 'zh' && !cls && budget > 0) {
            inner = annotate(text, used, budget);
            var n = (inner.match(/class="gl"/g) || []).length;
            budget = Math.max(0, budget - n);
          } else {
            inner = esc(text);
          }
          /* 金句按钮：只在中文正文段落上出现 */
          var q = '';
          if (lang === 'zh' && text.length >= 24 && !/dateline|addr|greet/.test(cls)) {
            q = '<button class="qbtn" type="button" data-q="' + i + '" aria-label="生成金句卡片" title="生成金句卡片">\u201D</button>';
          }
          out.push('<p id="b' + i + '"' + cls + '>' + inner + q + '</p>');
          if (enQueue && enQueue.length) {
            var enTxt = enQueue.shift();
            if (enTxt) out.push('<p class="stack__en">' + esc(enTxt) + '</p>');
          }
        } else if (b.t === 'h2') {
          var ht = b.c.trim();
          if (rec.letterhead && ht === rec.letterhead) {
            out.push('<div class="lhead-line" id="b' + i + '">' + esc(b.c) + '</div>');
          } else if (ht.length >= 12 && /^[A-Z0-9][A-Z0-9 ,.&'\-\/]*$/.test(ht)) {
            out.push('<div class="addr" id="b' + i + '">' + esc(b.c) + '</div>');
          } else if (ADDRESS.test(ht) && ht.length < 60) {
            out.push('<div class="addr" id="b' + i + '">' + esc(b.c) + '</div>');
          } else if (/[：:]$/.test(ht) && ht.length < 26) {
            out.push('<h3 id="b' + i + '">' + esc(b.c) + '</h3>');
          } else {
            out.push('<h2 id="b' + i + '">' + esc(b.c) + '</h2>');
          }
        } else if (b.t === 'hr') {
          out.push('<hr class="letter-sep" id="b' + i + '">');
        } else if (b.t === 'h3') {
          out.push('<h3 id="b' + i + '">' + esc(b.c) + '</h3>');
        } else if (b.t === 'li') {
          out.push('<ul><li id="b' + i + '">' + esc(b.c) + '</li></ul>');
        } else if (b.t === 'pre') {
          out.push('<div class="pre" id="b' + i + '"><pre>' + esc(b.c) + '</pre></div>');
        } else if (b.t === 'table') {
          var rows = b.c.map(function (row) {
            return '<tr>' + row.map(function (c) {
              var a = '';
              if (c.cs) a += ' colspan="' + c.cs + '"';
              if (c.rs) a += ' rowspan="' + c.rs + '"';
              return (c.h ? '<th' + a + '>' : '<td' + a + '>') + esc(c.t) + (c.h ? '</th>' : '</td>');
            }).join('') + '</tr>';
          }).join('');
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
      var lh = (rec.letterhead || '').trim();
      var dupHead = /^(berkshire hathaway|buffett partnership)/i.test(lh);
      var head = (lh && !dupHead) ? '<div class="lhead-line">' + esc(lh) + '</div>' : '';
      var greetZh = rec.greeting.zh ? '<p class="greet">' + esc(rec.greeting.zh) + '</p>' : '';
      var greetEn = rec.greeting.en ? '<p class="greet">' + esc(rec.greeting.en) + '</p>' : '';

      var zhCol = '<div class="letter">' + head + greetZh + blocksHTML(rec.zh, 'zh') + '</div>';
      var enCol = '<div class="letter letter--en">' +
        (head ? '<div class="lhead-line">&nbsp;</div>' : '') +
        greetEn + blocksHTML(rec.en, 'en') + '</div>';

      var main = document.querySelector('.reader');
      if (main) main.classList.toggle('is-bi', state.lang === 'bi');

      if (state.lang === 'zh') {
        host.className = 'body-col';
        host.innerHTML = zhCol;
      } else if (state.lang === 'en') {
        host.className = 'body-col';
        host.innerHTML = enCol;
      } else if (state.lang === 'stack') {
        host.className = 'body-col';
        var q = rec.en
          .filter(function (b) { return b.t === 'p' && b.c.trim().length >= 30; })
          .map(function (b) { return b.c; });
        host.innerHTML = '<div class="letter">' + head + greetZh +
          blocksHTML(rec.zh, 'zh', q) + '</div>';
      } else {
        host.className = 'body-col body-col--wide';
        host.innerHTML =
          '<div class="bi">' +
          '<div class="bi__col"><div class="bi__tag">中文</div>' + zhCol + '</div>' +
          '<div class="bi__col bi__col--en"><div class="bi__tag">English</div>' + enCol + '</div>' +
          '</div>';
      }
      syncSeg();
      bindQuoteButtons();
    }

    function bindQuoteButtons() {
      document.querySelectorAll('.qbtn').forEach(function (b) {
        b.addEventListener('click', function (e) {
          e.preventDefault();
          var i = +b.dataset.q;
          var blk = rec.zh[i];
          if (!blk) return;
          openCard(pickQuote(blk.c), {
            k: key,
            zh: rec.title,
            en: 'Berkshire Hathaway \u00B7 Letter to Shareholders'
          });
        });
      });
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
      /* A− / A+：字号档位，与排版面板同一个状态 */
      function step(d) {
        var t = getTypo();
        t.size = Math.min(5, Math.max(1, t.size + d));
        applyTypo(t, true);
      }
      var zi = document.getElementById('zin'), zo = document.getElementById('zout');
      zi && zi.addEventListener('click', function () { step(1); });
      zo && zo.addEventListener('click', function () { step(-1); });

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
        if (pct > 0.9) hintMark();
        clearTimeout(save);
        save = setTimeout(function () {
          if (pct > 0.02) store.set('progress', { k: key, pct: pct, at: Date.now() });
        }, 400);
      }, { passive: true });
      calc();
    }
  }

  WB.initRead = initRead;

  document.addEventListener('DOMContentLoaded', function () {
    initPaper();
    initTypo();
    initNavToggle();
    if (document.body.dataset.page === 'index') initIndex();
  });
})();
