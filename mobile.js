// Giao diện điện thoại. Nạp sau app.js.
(() => {
  const q = s => document.querySelector(s);
  const phone = () => matchMedia('(max-width: 768px)').matches;
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'mobile.css' });
  document.head.appendChild(css);
  q('meta[name="viewport"]').content = 'width=device-width, initial-scale=1, viewport-fit=cover';

  const workspace = q('.workspace');
  const tabs = document.createElement('nav');
  tabs.className = 'pane-tabs';
  tabs.innerHTML = '<button type="button" data-pane="zh">Bản gốc</button><button type="button" data-pane="vi">Bản dịch</button>';
  workspace.before(tabs);
  const show = name => {
    workspace.dataset.show = name;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.pane === name));
  };
  tabs.addEventListener('click', e => { if (e.target.dataset.pane) show(e.target.dataset.pane); });
  const display = q('#translated-display');
  new MutationObserver(() => show(display.querySelector('.para-block') ? 'vi' : 'zh'))
    .observe(display, { childList: true });
  show('zh');

  const more = document.createElement('button');
  more.type = 'button';
  more.id = 'btn-tts-more';
  more.className = 'btn btn-ghost';
  more.textContent = '⚙ Giọng đọc';
  q('.tts-settings').before(more);
  more.addEventListener('click', () => q('#tts-bar').classList.toggle('open'));

  const close = () => { if (phone()) q('#btn-collapse-sidebar').click(); };
  q('#story-list').addEventListener('click', e => {
    if (e.target.closest('.story-item') && !e.target.closest('[data-act]')) close();
  });
  close();

  const loadScript = src => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Không tải được ' + src));
    document.body.appendChild(script);
  });
  Promise.resolve(window.pixivAppReady).then(() => loadScript('sync.js')).then(() => loadScript('library.js')).catch(err => console.error('Lỗi nạp module:', err));
})();
