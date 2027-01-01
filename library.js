// Trang thư viện (#thu-vien): lưới truyện có ảnh bìa và mô tả. Nạp sau app.js.
(() => {
  document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'library.css' }));
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
  const page = el(`<section class="lib hidden">
    <header class="lib__head"><button type="button" class="btn btn-ghost" data-back>‹ Quay lại</button><h2></h2>
      <input type="search" class="lib__search" placeholder="Tìm truyện…"></header>
    <div class="lib__body"></div></section>`);
  const dialog = el(`<dialog class="lib__dialog"><form method="dialog">
    <label>Ảnh bìa<input type="file" accept="image/*"></label>
    <label>Mô tả<textarea rows="5" maxlength="600"></textarea></label>
    <div><button class="btn btn-primary" value="save">Lưu</button> <button class="btn btn-ghost" value="cancel">Huỷ</button></div>
  </form></dialog>`);
  document.body.append(page, dialog);
  const q = s => page.querySelector(s);
  const search = q('.lib__search'), body = q('.lib__body');
  const open = el('<button type="button" class="btn btn-ghost btn-full mt-8">🖼️ Trang thư viện</button>');
  document.querySelector('.sidebar__sep').before(open);

  // Mỗi nhóm là một bộ truyện, truyện lẻ đứng riêng
  const books = () => {
    const all = orderedStories(), sg = state.meta.storyGroup;
    const groups = state.meta.groups.map(g => ({ key: g.id, title: g.name, data: g, group: true, items: all.filter(s => sg[s.id] === g.id) }))
      .filter(b => b.items.length);
    return [...groups, ...all.filter(s => !sg[s.id]).map(s => ({ key: s.id, title: s.title, data: s, items: [s] }))];
  };
  const descOf = b => b.data.desc || (b.items[0].translated || '').replace(/\s+/g, ' ').slice(0, 160) || 'Chưa có mô tả';
  const safeCover = c => /^data:image\/[\w+]+;base64,[\w+/=]+$/.test(c || '') ? c : '';
  const cover = b => safeCover(b.data.cover)
    ? `<img src="${b.data.cover}" alt="">`
    : `<span style="--h:${[...b.title].reduce((n, c) => n + c.charCodeAt(0), 0) % 360}">${escapeHtml(b.title)}</span>`;
  const card = (b, cls = '') => `<article class="lib__card ${cls}" data-key="${escapeHtml(b.key)}">
    <button type="button" class="lib__open"><div class="lib__cover">${cover(b)}</div>
      <strong>${escapeHtml(b.title)}</strong>
      <small>${escapeHtml([b.items[0].author, b.group && b.items.length + ' chương'].filter(Boolean).join(' · '))}</small>
      <p>${escapeHtml(descOf(b))}</p></button>
    <button type="button" class="btn btn-xs btn-ghost lib__edit">✏️ Sửa bìa, mô tả</button></article>`;

  const route = () => location.hash.match(/^#thu-vien(?:\/(.+))?$/);
  function render() {
    const m = route();
    page.classList.toggle('hidden', !m);
    if (!m) return;
    const list = books();
    const book = m[1] && list.find(b => b.key === decodeURIComponent(m[1]));
    q('h2').textContent = book ? book.title : 'Thư viện';
    search.classList.toggle('hidden', !!book);
    if (book) {
      body.innerHTML = card(book, 'lib__card--detail') + '<div class="lib__chapters">' +
        book.items.slice().sort((a, b) => a.title.localeCompare(b.title, 'vi', { numeric: true }))
          .map(s => `<button type="button" data-story="${escapeHtml(s.id)}">${escapeHtml(s.title)}</button>`).join('') + '</div>';
      return;
    }
    const term = search.value.trim().toLowerCase();
    const hits = list.filter(b => (b.title + ' ' + (b.items[0].author || '')).toLowerCase().includes(term));
    body.innerHTML = hits.length ? `<div class="lib__grid">${hits.map(b => card(b)).join('')}</div>`
      : `<p class="lib__empty">${list.length ? 'Không tìm thấy' : 'Chưa có truyện. Quay lại để chọn thư mục save hoặc đồng bộ.'}</p>`;
  }

  const read = id => { history.pushState(null, '', location.pathname + location.search); render(); loadStory(id); };
  let editing;
  body.addEventListener('click', e => {
    const chapter = e.target.closest('[data-story]');
    if (chapter) return read(chapter.dataset.story);
    const node = e.target.closest('.lib__card');
    const book = node && books().find(b => b.key === node.dataset.key);
    if (!book) return;
    if (e.target.closest('.lib__edit')) {
      editing = book;
      dialog.querySelector('form').reset();
      dialog.querySelector('textarea').value = book.data.desc || '';
      dialog.returnValue = '';
      dialog.showModal();
    } else if (e.target.closest('.lib__open')) {
      if (!book.group) read(book.key);
      else if (!node.classList.contains('lib__card--detail')) location.hash = 'thu-vien/' + encodeURIComponent(book.key);
    }
  });

  // Thu nhỏ ảnh để file .json không bị nặng
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const w = Math.min(360, img.width), c = document.createElement('canvas');
    c.width = w; c.height = Math.round(img.height * w / img.width);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }
  dialog.addEventListener('close', async () => {
    if (dialog.returnValue !== 'save') return;
    const { data, group, key } = editing;
    try {
      const file = dialog.querySelector('input').files[0];
      const image = file && await shrink(file);
      // Lấy lại đối tượng mới nhất, phòng khi truyện vừa được tự lưu
      const target = (group ? state.meta.groups : state.stories).find(x => x.id === key) || data;
      if (image) target.cover = image;
      target.desc = dialog.querySelector('textarea').value.trim();
      if (!saveDirHandle) throw new Error('chưa chọn thư mục save');
      if (group) saveMeta(); else await writeJsonToFolder(`${target.id}.json`, target);
      showToast('Đã lưu bìa và mô tả', 'success');
    } catch (err) { showToast('Không lưu được: ' + err.message, 'error'); }
    render();
  });

  open.addEventListener('click', () => {
    if (matchMedia('(max-width: 768px)').matches) document.getElementById('btn-collapse-sidebar').click();
    location.hash = 'thu-vien';
  });
  q('[data-back]').addEventListener('click', () => history.back());
  search.addEventListener('input', render);
  addEventListener('hashchange', render);
  addEventListener('popstate', render);
  // Danh sách bên sidebar đổi (tải xong, đồng bộ) thì vẽ lại trang
  new MutationObserver(render).observe(document.getElementById('story-list'), { childList: true });
  render();
})();
