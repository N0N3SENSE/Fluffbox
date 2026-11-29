import { extension_settings } from '../../../extensions.js';
import { saveSettingsDebounced } from '../../../../script.js';

const KEY = 'fontKeepalive';
const DEF = {
  fontEnabled: true,
  activeId: null,
  fonts: [],
  keepalive: false,
};

const S = () => extension_settings[KEY];
const save = () => saveSettingsDebounced();
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- 字体 ---------------- */

function applyFont() {
  let el = document.getElementById('fk-font-style');
  if (!el) {
    el = document.createElement('style');
    el.id = 'fk-font-style';
    document.head.appendChild(el);
  }
  const s = S();
  const f = s.fonts.find((x) => x.id === s.activeId);
  if (!s.fontEnabled || !f) {
    el.textContent = '';
    return;
  }
  const fam = `fk-${f.id}`;
  const url = f.url.replace(/'/g, '%27');
  el.textContent =
    `@font-face{font-family:'${fam}';src:url('${url}');font-display:swap}` +
    `:root{--mainFontFamily:'${fam}',sans-serif !important}`;
}

function renderList() {
  const s = S();
  const html = s.fonts
    .map(
      (f) => `<div class="fk-item" data-id="${f.id}">
        <span class="fk-iname">${esc(f.name)}${f.id === s.activeId ? '（使用中）' : ''}</span>
        <div class="menu_button fk-use">${f.id === s.activeId ? '取消' : '使用'}</div>
        <div class="menu_button fk-del">删除</div>
      </div>`,
    )
    .join('');
  $('#fk-list').html(html || '<div class="fk-empty">还没有字体</div>');
}

/* ---------------- 保活 ---------------- */

const ka = { on: false, audio: null, audioUrl: null, lock: null, worker: null, workerUrl: null };

function silentWavUrl() {
  const sr = 8000, n = sr; // 1 秒静音
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o, str) => [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

const replay = () => ka.audio?.play().catch(() => {});

function startKA() {
  if (ka.on) return;
  ka.on = true;

  ka.audioUrl = silentWavUrl();
  const a = new Audio(ka.audioUrl);
  a.loop = true;
  a.volume = 0.01;
  a.addEventListener('pause', () => ka.on && setTimeout(replay, 300));
  ka.audio = a;
  a.play().catch(() => {});

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: '酒馆', artist: '保活中' });
      ['play', 'pause'].forEach((t) => navigator.mediaSession.setActionHandler(t, replay));
    } catch {}
  }

  if (navigator.locks) {
    ka.lock = new AbortController();
    navigator.locks
      .request('fk-keepalive', { signal: ka.lock.signal }, () => new Promise(() => {}))
      .catch(() => {});
  }

  ka.workerUrl = URL.createObjectURL(
    new Blob(['setInterval(()=>postMessage(1),15000)'], { type: 'text/javascript' }),
  );
  ka.worker = new Worker(ka.workerUrl);
  ka.worker.onmessage = () => ka.audio?.paused && replay();
}

function stopKA() {
  if (!ka.on) return;
  ka.on = false;
  if (ka.audio) {
    ka.audio.pause();
    ka.audio.src = '';
    ka.audio = null;
  }
  ka.audioUrl && URL.revokeObjectURL(ka.audioUrl);
  ka.lock?.abort();
  ka.lock = null;
  ka.worker?.terminate();
  ka.worker = null;
  ka.workerUrl && URL.revokeObjectURL(ka.workerUrl);
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = null;
      ['play', 'pause'].forEach((t) => navigator.mediaSession.setActionHandler(t, null));
    } catch {}
  }
}

function toggleKA() {
  if (ka.on) {
    stopKA();
    S().keepalive = false;
  } else {
    startKA();
    S().keepalive = true;
  }
  save();
  refresh();
}

/* ---------------- 面板 ---------------- */

function refresh() {
  $('#fk-dot').toggleClass('on', ka.on);
  $('#fk-stext').text(ka.on ? '保活中' : S().keepalive ? '等待点击屏幕后启动' : '未开启');
  $('#fk-ka-btn').text(ka.on ? '停止保活' : '启动保活');
}

function buildPanel() {
  $('#extensions_settings2').append(`
  <div id="fk-panel" class="inline-drawer">
    <div class="inline-drawer-toggle inline-drawer-header">
      <b>Fluffbox</b>
      <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
    </div>
    <div class="inline-drawer-content">
      <div class="fk-tabs">
        <div class="menu_button fk-tab active" data-tab="font">字体</div>
        <div class="menu_button fk-tab" data-tab="ka">保活</div>
      </div>

      <div class="fk-page" data-page="font">
        <label class="checkbox_label"><input type="checkbox" id="fk-font-on"><span>启用字体功能</span></label>
        <div class="fk-add">
          <input class="text_pole" id="fk-name" placeholder="字体名称">
          <input class="text_pole" id="fk-url" placeholder="字体链接（ttf / otf / woff2）">
          <div class="menu_button" id="fk-add">添加字体</div>
        </div>
        <div id="fk-list"></div>
      </div>

      <div class="fk-page" data-page="ka" style="display:none">
        <div class="fk-status"><span id="fk-dot"></span><span id="fk-stext"></span></div>
        <div class="menu_button" id="fk-ka-btn"></div>
      </div>
    </div>
  </div>`);

  $('#fk-font-on').prop('checked', S().fontEnabled).on('change', function () {
    S().fontEnabled = this.checked; save(); applyFont();
  });

  $('#fk-panel .fk-tab').on('click', function () {
    const t = $(this).data('tab');
    $('#fk-panel .fk-tab').removeClass('active');
    $(this).addClass('active');
    $('#fk-panel .fk-page').hide().filter(`[data-page="${t}"]`).show();
  });

  $('#fk-add').on('click', () => {
    const name = String($('#fk-name').val()).trim();
    const url = String($('#fk-url').val()).trim();
    if (!name || !url) return toastr.warning('名称和链接都要填');
    const id = Date.now().toString(36);
    S().fonts.push({ id, name, url });
    S().activeId = id;
    save(); applyFont(); renderList();
    $('#fk-name, #fk-url').val('');
  });

  $('#fk-list')
    .on('click', '.fk-use', function () {
      const id = $(this).closest('.fk-item').data('id');
      S().activeId = S().activeId === id ? null : id;
      save(); applyFont(); renderList();
    })
    .on('click', '.fk-del', function () {
      const id = $(this).closest('.fk-item').data('id');
      S().fonts = S().fonts.filter((f) => f.id !== id);
      if (S().activeId === id) S().activeId = null;
      save(); applyFont(); renderList();
    });

  $('#fk-ka-btn').on('click', toggleKA);
  renderList();
}

/* ---------------- 启动 ---------------- */

jQuery(() => {
  const old = extension_settings[KEY] || {};
  extension_settings[KEY] = { ...DEF, ...old };

  buildPanel();
  applyFont();
  refresh();

  document.addEventListener('visibilitychange', () => {
    if (ka.on && document.visibilityState === 'visible' && ka.audio?.paused) replay();
  });

  // 上次是开着的：浏览器要求先有一次点击才能播放音频，等第一次点屏幕再启动
  if (S().keepalive) {
    const evs = ['pointerdown', 'touchstart', 'click'];
    const go = () => {
      startKA();
      refresh();
      evs.forEach((t) => document.removeEventListener(t, go, true));
    };
    evs.forEach((t) => document.addEventListener(t, go, true));
  }
});
