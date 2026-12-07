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

  /* ============================================================ 划线收藏
     读到值得记的一句，划下来，再顺手写两句自己的想法。
     存 localStorage：wb.notes = [{id, k, blk, off, text, note, ts}]。
     划线会重新标回原文里；notes.html 按信列出全部批注。
     不联网、不要账号，换设备就各自一份。 */

  var SITE = 'https://tonylin231011.github.io/buffett-letters/';

  function notesAll() {
    var a = store.get('notes', []);
    if (!Array.isArray(a)) return [];
    return a.filter(function (n) { return n && typeof n.text === 'string' && n.text; });
  }
  function notesOf(k) {
    return notesAll().filter(function (n) { return n.k === k; });
  }
  function noteAdd(o) {
    var a = notesAll();
    var n = {
      id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      k: o.k,
      blk: (o.blk === undefined || o.blk === null) ? null : o.blk,
      off: (typeof o.off === 'number' ? o.off : -1),
      text: o.text,
      note: o.note || '',
      ts: Date.now()
    };
    a.unshift(n);
    store.set('notes', a);
    return n;
  }
  function noteUpdate(id, note) {
    var a = notesAll();
    a.forEach(function (n) {
      if (n.id === id) { n.note = note; n.ed = Date.now(); }
    });
    store.set('notes', a);
  }
  function noteDrop(id) {
    store.set('notes', notesAll().filter(function (n) { return n.id !== id; }));
  }
  function noteTitle(k) {
    var r = (WB.INDEX || []).filter(function (x) { return x.k === k; })[0];
    return r ? r.title : k;
  }
  function noteHref(n) {
    return 'read.html?k=' + encodeURIComponent(n.k) + (n.blk === null || n.blk === undefined ? '' : '#b' + n.blk);
  }
  function dstr(ts) {
    var d = new Date(ts || Date.now());
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  /* 导出成 Markdown：按信归拢，划线在上、想法在下 */
  function notesMarkdown() {
    var all = notesAll();
    if (!all.length) return '';
    var order = [], groups = {};
    all.forEach(function (n) {
      if (!groups[n.k]) { groups[n.k] = []; order.push(n.k); }
      groups[n.k].push(n);
    });
    var out = ['# 我的划线 · 巴菲特致股东的信', '',
      '共 ' + all.length + ' 条，导出于 ' + dstr(Date.now()) + '。', ''];
    order.forEach(function (k) {
      out.push('## ' + noteTitle(k), '');
      groups[k].forEach(function (n) {
        out.push('> ' + n.text.replace(/\n+/g, ' '), '');
        if (n.note) out.push(n.note, '');
        out.push('— ' + dstr(n.ts) + ' · ' + SITE + noteHref(n), '');
      });
    });
    return out.join('\n');
  }

  WB.NOTES = {
    all: notesAll,
    of: notesOf,
    add: noteAdd,
    update: noteUpdate,
    drop: noteDrop,
    title: noteTitle,
    href: noteHref,
    date: dstr,
    count: function () { return notesAll().length; },
    markdown: notesMarkdown
  };

  /* 把某段文字从 start..end 包进 <mark class="hl">，可跨行内标签 */
  function wrapRange(root, start, end, id) {
    if (!root || start < 0 || end <= start) return null;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    var acc = 0, segs = [];
    nodes.forEach(function (node) {
      var len = node.nodeValue.length;
      var s = Math.max(start, acc), e = Math.min(end, acc + len);
      if (e > s) segs.push([node, s - acc, e - acc]);
      acc += len;
    });
    if (!segs.length) return null;
    var first = null;
    segs.forEach(function (sg) {
      var node = sg[0], t0 = sg[1], t1 = sg[2];
      node.splitText(t1);
      var mid = t0 === 0 ? node : node.splitText(t0);
      if (!mid || !mid.parentNode) return;
      var m = document.createElement('mark');
      m.className = 'hl';
      m.dataset.n = id;
      mid.parentNode.insertBefore(m, mid);
      m.appendChild(mid);
      if (!first) first = m;
    });
    return first;
  }

  function unwrapMark(id) {
    var list = document.querySelectorAll('mark.hl[data-n="' + id + '"]');
    Array.prototype.forEach.call(list, function (m) {
      var p = m.parentNode;
      if (!p) return;
      while (m.firstChild) p.insertBefore(m.firstChild, m);
      p.removeChild(m);
      p.normalize();
    });
  }

  /* 导航上的计数 */
  function initNoteBadges() {
    var n = notesAll().length;
    document.querySelectorAll('[data-notecount]').forEach(function (el) {
      el.textContent = n ? String(n) : '';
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
          out.push('<p id="b' + i + '"' + cls + '>' + inner + '</p>');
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
      paintMarks();
    }

    /* ---- 划线收藏：选中正文 → 浮动条 → 写下想法，一起收着 ---- */
    var dlg = document.getElementById('notedlg');
    var dlgState = null;

    function srcLabel(blk) {
      if (blk === null || blk === undefined || !rec.zh[blk]) return rec.title;
      var n = 0;
      for (var i = 0; i <= blk && i < rec.zh.length; i++) if (rec.zh[i].t === 'p') n++;
      return rec.title + ' · 第 ' + n + ' 段';
    }

    /* 把已收藏的划线重新标回原文，刷新后、切视图后都还在 */
    function paintMarks(fresh) {
      var host = document.getElementById('article');
      if (!host) return;
      notesOf(key).forEach(function (n) {
        if (host.querySelector('mark.hl[data-n="' + n.id + '"]')) return;
        var blk = (n.blk === null || n.blk === undefined) ? null : document.getElementById('b' + n.blk);
        if (!blk) return;
        var t = blk.textContent;
        var at = (typeof n.off === 'number' && n.off >= 0 && t.substr(n.off, n.text.length) === n.text)
          ? n.off : t.indexOf(n.text);
        if (at < 0) return;
        var m = wrapRange(blk, at, at + n.text.length, n.id);
        if (m && fresh && n.id === fresh) m.classList.add('hl--new');
      });
    }

    /* 这一封的末尾：收了几条，给一条去「我的划线」的路 */
    function paintHint() {
      var h = document.getElementById('notehint');
      if (!h) return;
      var n = notesOf(key).length;
      h.hidden = !n;
      if (n) {
        h.innerHTML = '这一封你收了 <b>' + n + '</b> 条划线 · ' +
          '<a href="notes.html">去看我的划线 →</a>';
      }
    }

    var toastEl = null, toastT = 0;
    function toast(msg, ms) {
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.className = 'toast';
        toastEl.setAttribute('role', 'status');
        document.body.appendChild(toastEl);
      }
      toastEl.textContent = msg;
      toastEl.classList.add('is-on');
      clearTimeout(toastT);
      toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, ms || 2000);
    }

    function openDlg(o) {
      if (!dlg) return;
      dlgState = o;
      document.getElementById('nd-quote').textContent = o.text;
      document.getElementById('nd-src').textContent = o.src || '';
      var ta = document.getElementById('nd-note');
      ta.value = o.note || '';
      document.getElementById('nd-save').textContent = o.mode === 'edit' ? '保存' : '收下';
      document.getElementById('nd-del').hidden = o.mode !== 'edit';
      dlg.classList.add('is-open');
      dlg.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      setTimeout(function () { ta.focus(); }, 70);
    }
    function closeDlg() {
      if (!dlg) return;
      dlg.classList.remove('is-open');
      dlg.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      dlgState = null;
    }

    function bindNotes() {
      dlg = dlg || document.getElementById('notedlg');
      paintMarks();
      paintHint();

      if (dlg) {
        dlg.addEventListener('click', function (e) {
          if (e.target === dlg || (e.target.dataset && e.target.dataset.act === 'close')) closeDlg();
        });
        document.getElementById('nd-save').addEventListener('click', saveNote);
        document.getElementById('nd-del').addEventListener('click', function () {
          if (!dlgState || dlgState.mode !== 'edit') return;
          var id = dlgState.id;
          noteDrop(id);
          unwrapMark(id);
          closeDlg();
          initNoteBadges();
          paintHint();
          toast('这条划线已删除');
        });
        document.getElementById('nd-note').addEventListener('keydown', function (e) {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); saveNote(); }
        });
      }
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && dlg && dlg.classList.contains('is-open')) closeDlg();
      });

      function saveNote() {
        if (!dlgState) return;
        var note = document.getElementById('nd-note').value.trim();

        if (dlgState.mode === 'edit') {
          noteUpdate(dlgState.id, note);
          closeDlg();
          toast(note ? '批注已保存' : '批注已清空');
          return;
        }

        var blkEl = dlgState.blk === null ? null : document.getElementById('b' + dlgState.blk);
        var off = blkEl ? blkEl.textContent.indexOf(dlgState.text) : -1;
        var n = noteAdd({ k: key, blk: dlgState.blk, off: off, text: dlgState.text, note: note });
        closeDlg();
        paintMarks(n.id);
        initNoteBadges();
        paintHint();
        toast(note ? '已收下 · 划线带批注' : '已收下这段划线');
      }

      /* 点已有的划线 → 打开批注，可改写或删除 */
      document.addEventListener('click', function (e) {
        var m = e.target.closest ? e.target.closest('mark.hl') : null;
        if (!m) return;
        e.preventDefault();
        e.stopPropagation();
        var n = notesAll().filter(function (x) { return x.id === m.dataset.n; })[0];
        if (!n) return;
        openDlg({ mode: 'edit', id: n.id, text: n.text, note: n.note, src: srcLabel(n.blk) });
      }, true);

      /* 划完字，浮出一枚「划线收藏」 */
      var bar = document.getElementById('selbar');
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'selbar';
        bar.id = 'selbar';
        bar.innerHTML = '<button type="button"><b>\u270E</b><span>划线收藏</span></button>';
        document.body.appendChild(bar);
      }
      var pending = null, lastSig = null;

      function hideBar() { bar.classList.remove('is-on'); pending = null; lastSig = null; }

      /* 贴着松手的地方浮出来，比按选区居心更跟手；上下要让开顶栏和手机底部工具条 */
      function place(px, py, rect) {
        var bw = bar.offsetWidth || 116, bh = bar.offsetHeight || 34;
        var hd = document.querySelector('.readbar');
        var tools = document.querySelector('.readbar__tools');
        var top = (hd ? hd.getBoundingClientRect().height : 0) + 12;
        var bottom = 10;
        if (tools && getComputedStyle(tools).position === 'fixed') {
          bottom = tools.getBoundingClientRect().height + 12;
        }
        var maxY = innerHeight - bh - bottom;
        var x = Math.min(Math.max(8, px - bw / 2), innerWidth - bw - 8);
        var y = py - bh - 14;
        if (y < top) y = rect.bottom + 14;
        y = Math.min(Math.max(top, y), Math.max(top, maxY));
        bar.style.left = Math.round(x) + 'px';
        bar.style.top = Math.round(y) + 'px';
      }

      function pick(ev) {
        var host = document.getElementById('article');
        var sel = window.getSelection();
        if (!host || !sel || sel.isCollapsed || !sel.rangeCount) { hideBar(); return; }
        var range = sel.getRangeAt(0);
        if (!host.contains(range.startContainer) && host !== range.startContainer) { hideBar(); return; }
        var text = sel.toString().replace(/\s+/g, ' ').trim();
        if (text.length < 6) { hideBar(); return; }
        var el = range.startContainer.nodeType === 1
          ? range.startContainer : range.startContainer.parentElement;
        var box = el && el.closest ? el.closest('[id^="b"]') : null;
        var blk = box && /^b\d+$/.test(box.id) ? +box.id.slice(1) : null;
        var rect = range.getBoundingClientRect();
        if (!rect || (!rect.width && !rect.height)) { hideBar(); return; }
        /* 选区滚出屏幕时不弹，免得浮条贴在边上看不见 */
        if (rect.bottom < 0 || rect.top > innerHeight) { hideBar(); return; }

        var px = rect.left + rect.width / 2, py = rect.bottom;
        if (ev) {
          var tp = ev.changedTouches && ev.changedTouches[0];
          if (tp && tp.clientY) { px = tp.clientX; py = tp.clientY; }
          else if (ev.clientY) { px = ev.clientX; py = ev.clientY; }
        }
        /* 同一段选区不要重摆：selectionchange 会晚一步再来一次，位置会被拽偏 */
        var sig = text.length + '|' + Math.round(rect.left) + '|' + Math.round(rect.top) + '|' + Math.round(rect.width);
        pending = { text: text, blk: blk };
        if (sig === lastSig && bar.classList.contains('is-on')) return;
        lastSig = sig;
        bar.classList.add('is-on');
        place(px, py, rect);
      }

      function later(ev) {
        if (ev && ev.target && ev.target.closest && ev.target.closest('.selbar')) return;
        if (dlg && ev && ev.target && dlg.contains(ev.target)) return;
        setTimeout(function () { pick(ev); }, 10);
      }
      document.addEventListener('mouseup', later);
      document.addEventListener('touchend', later, { passive: true });
      /* 手机上拖选句柄时不会有 mouseup，靠 selectionchange 兜底 */
      var selT = 0;
      document.addEventListener('selectionchange', function () {
        clearTimeout(selT);
        selT = setTimeout(function () { pick(null); }, 280);
      });

      /* 按下浮动条时别把选区清掉 */
      bar.addEventListener('mousedown', function (e) { e.preventDefault(); });
      bar.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
      bar.addEventListener('click', function (e) {
        e.preventDefault();
        var p = pending;
        if (!p) {
          var sel = window.getSelection();
          var t = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
          if (!t) return;
          p = { text: t, blk: null };
        }
        hideBar();
        openDlg({ mode: 'new', text: p.text, blk: p.blk, src: srcLabel(p.blk) });
        var s = window.getSelection();
        if (s) s.removeAllRanges();
      });

      addEventListener('scroll', hideBar, { passive: true });
      addEventListener('resize', hideBar);

      /* 第一次来：这里没有按钮，入口是「选中一段」——先说一句，之后不再打扰 */
      if (!store.get('hlhint', false)) {
        store.set('hlhint', true);
        setTimeout(function () { toast('选中正文里的任意一段，就能划线收藏', 4200); }, 1700);
      }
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

    bindNotes();
  }

  WB.initRead = initRead;

  document.addEventListener('DOMContentLoaded', function () {
    initPaper();
    initTypo();
    initNavToggle();
    initNoteBadges();
    if (document.body.dataset.page === 'index') initIndex();
  });
})();
