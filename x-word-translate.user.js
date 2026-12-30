// ==UserScript==
// @name         X 点词翻译（英译中）
// @namespace    xiaodangao.x-translate
// @version      1.0.0
// @description  在 X 上点英文单词或选中英文，弹出中文翻译、音标、朗读和生词本
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://mobile.twitter.com/*
// @grant        GM_xmlhttpRequest
// @connect      api.mymemory.translated.net
// @connect      api.dictionaryapi.dev
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const cache = new Map(JSON.parse(localStorage.getItem('xwt_cache') || '[]'));
  let vocab = JSON.parse(localStorage.getItem('xwt_vocab') || '[]');
  let tapMode = false;

  const style = document.createElement('style');
  style.textContent = `
    #xwt-btn{position:fixed;right:16px;bottom:88px;z-index:999999;width:48px;height:48px;border-radius:50%;
      border:none;background:#ff5c8a;color:#fff;font-size:18px;font-weight:700;box-shadow:0 4px 16px rgba(0,0,0,.35);cursor:pointer}
    #xwt-btn.on{background:#1d9bf0}
    #xwt-pop{position:fixed;z-index:1000000;max-width:min(340px,90vw);background:#fff;color:#222;border-radius:16px;
      box-shadow:0 10px 36px rgba(0,0,0,.35);padding:14px 16px;font-family:system-ui,-apple-system,'PingFang SC','Microsoft YaHei',sans-serif}
    #xwt-pop .w{font-size:22px;font-weight:800}
    #xwt-pop .ph{color:#888;font-size:14px;margin-left:8px}
    #xwt-pop .zh{font-size:19px;margin:8px 0 4px;line-height:1.45}
    #xwt-pop .def{color:#555;font-size:13px;line-height:1.5;margin-top:6px}
    #xwt-pop .row{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
    #xwt-pop button{border:1px solid #ffd3e0;background:#fff0f5;color:#d6336c;border-radius:999px;
      padding:6px 14px;font-size:13px;cursor:pointer}
    #xwt-pop .x{position:absolute;top:8px;right:12px;border:none;background:none;font-size:18px;color:#999;cursor:pointer}
    @media (prefers-color-scheme:dark){#xwt-pop{background:#1c1c22;color:#f2f2f2}#xwt-pop .def{color:#aaa}}
  `;
  document.head.appendChild(style);

  const btn = document.createElement('button');
  btn.id = 'xwt-btn';
  btn.textContent = '译';
  btn.title = '点词翻译开关：开启后点任意英文单词翻译，不会跳转';
  document.body.appendChild(btn);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    tapMode = !tapMode;
    btn.classList.toggle('on', tapMode);
    btn.textContent = tapMode ? '开' : '译';
    if (tapMode) showPop('点词翻译已开启', '现在点任意英文单词就会翻译，再点右下角按钮关闭。双击单词或选中一句话也可以翻译。', innerWidth / 2 - 150, innerHeight / 2 - 80);
    else closePop();
  });

  let pop = null;
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function showPop(word, zh, x, y, extra = {}) {
    closePop();
    pop = document.createElement('div');
    pop.id = 'xwt-pop';
    pop.innerHTML = `
      <button class="x">✕</button>
      <div><span class="w"></span><span class="ph"></span></div>
      <div class="zh"></div>
      <div class="def"></div>
      <div class="row">
        <button data-a="speak">🔊 朗读</button>
        <button data-a="save">⭐ 存生词</button>
        <button data-a="copy">📋 复制</button>
      </div>`;
    pop.querySelector('.w').textContent = word;
    pop.querySelector('.ph').textContent = extra.phonetic || '';
    pop.querySelector('.zh').textContent = zh;
    pop.querySelector('.def').textContent = extra.definition || '';
    pop.style.left = Math.max(8, Math.min(x, innerWidth - 356)) + 'px';
    pop.style.top = Math.max(8, Math.min(y + 14, innerHeight - 240)) + 'px';
    document.body.appendChild(pop);
    pop.querySelector('.x').onclick = closePop;
    pop.querySelector('[data-a=speak]').onclick = () => {
      const u = new SpeechSynthesisUtterance(word);
      u.lang = 'en-US'; speechSynthesis.speak(u);
    };
    pop.querySelector('[data-a=save]').onclick = (e) => {
      if (!vocab.some(v => v.word.toLowerCase() === word.toLowerCase())) {
        vocab.push({ word, zh, at: new Date().toISOString() });
        localStorage.setItem('xwt_vocab', JSON.stringify(vocab));
      }
      e.target.textContent = '✅ 已存（共' + vocab.length + '个）';
    };
    pop.querySelector('[data-a=copy]').onclick = (e) => {
      navigator.clipboard && navigator.clipboard.writeText(word + ' ' + zh);
      e.target.textContent = '✅ 已复制';
    };
  }

  function gmGet(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({ method: 'GET', url, timeout: 12000,
          onload: r => { try { resolve(JSON.parse(r.responseText)); } catch (e) { reject(e); } },
          onerror: reject, ontimeout: reject });
      } else {
        fetch(url).then(r => r.json()).then(resolve).catch(reject);
      }
    });
  }

  async function translate(text, x, y) {
    const q = text.trim().replace(/\s+/g, ' ');
    if (!q || !/[A-Za-z]/.test(q)) return;
    showPop(q, '翻译中…', x, y);
    try {
      let zh = cache.get(q.toLowerCase());
      if (!zh) {
        const data = await gmGet('https://api.mymemory.translated.net/get?q=' +
          encodeURIComponent(q) + '&langpair=en|zh-CN');
        zh = data && data.responseData && data.responseData.translatedText;
        if (!zh) throw new Error('empty');
        cache.set(q.toLowerCase(), zh);
        localStorage.setItem('xwt_cache', JSON.stringify([...cache].slice(-500)));
      }
      let extra = {};
      if (/^[A-Za-z][A-Za-z'-]*$/.test(q)) {
        try {
          const d = await gmGet('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(q.toLowerCase()));
          const entry = Array.isArray(d) && d[0];
          if (entry) {
            extra.phonetic = entry.phonetic || (entry.phonetics || []).map(p => p.text).find(Boolean) || '';
            const m = (entry.meanings || [])[0];
            if (m) extra.definition = m.partOfSpeech + '：' + ((m.definitions || [])[0] || {}).definition;
          }
        } catch (e) { /* 词典失败不影响翻译 */ }
      }
      showPop(q, zh, x, y, extra);
    } catch (e) {
      showPop(q, '翻译失败，检查网络后再点一次。', x, y);
    }
  }

  function wordAtPoint(x, y) {
    let range = null;
    if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(x, y);
    else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos) { range = document.createRange(); range.setStart(pos.offsetNode, pos.offset); }
    }
    if (!range || !range.startContainer || range.startContainer.nodeType !== 3) return '';
    const text = range.startContainer.textContent;
    let i = range.startOffset;
    if (i >= text.length) i = text.length - 1;
    if (!/[A-Za-z'-]/.test(text[i] || '')) return '';
    let a = i, b = i;
    while (a > 0 && /[A-Za-z'-]/.test(text[a - 1])) a--;
    while (b < text.length && /[A-Za-z'-]/.test(text[b])) b++;
    return text.slice(a, b).replace(/^[-']+|[-']+$/g, '');
  }

  // 开启点词模式后，单击单词翻译并阻止 X 跳转
  document.addEventListener('click', (e) => {
    if (!tapMode || e.target === btn || (pop && pop.contains(e.target))) return;
    const sel = String(window.getSelection() || '').trim();
    const word = sel && /[A-Za-z]/.test(sel) ? sel : wordAtPoint(e.clientX, e.clientY);
    if (word) { e.preventDefault(); e.stopPropagation(); translate(word, e.clientX, e.clientY); }
  }, true);

  // 不开模式时：双击单词翻译
  document.addEventListener('dblclick', (e) => {
    if (pop && pop.contains(e.target)) return;
    const sel = String(window.getSelection() || '').trim();
    const word = sel || wordAtPoint(e.clientX, e.clientY);
    if (word) translate(word, e.clientX, e.clientY);
  });

  // 选中一句话后松手翻译（长句）
  document.addEventListener('mouseup', (e) => {
    if (tapMode || (pop && pop.contains(e.target))) return;
    const sel = String(window.getSelection() || '').trim();
    if (sel && sel.includes(' ') && /[A-Za-z]/.test(sel)) translate(sel, e.clientX, e.clientY);
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
})();
