// Trang thư viện (#thu-vien): bộ sưu tập bìa truyện và mô tả.
(() => {
  document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'library.css' }));
  const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
  const page = el(`<section class="lib hidden">
    <header class="lib__head"><button type="button" class="btn btn-ghost" data-back>‹ Quay lại</button><div class="lib__heading"><span>YOUR COLLECTION</span><h2></h2></div>
      <input type="search" class="lib__search" placeholder="⌕  Tìm truyện…"></header>
    <div class="lib__body"></div></section>`);
  const listenPage = el(`<section class="lib-listen hidden">
    <header class="lib-listen__head"><button type="button" class="btn btn-ghost" data-listen-back>‹ Thư viện</button><div><span>LISTENING ROOM</span><h2 data-listen-title>Đang nghe</h2></div><button type="button" class="btn btn-ghost" data-listen-next>Chương tiếp →</button></header>
    <div class="lib-listen__hero"><div class="lib-listen__art" data-listen-art>♫</div><div class="lib-listen__meta"><span>NOW PLAYING</span><h3 data-listen-story></h3><p>Chế độ nghe truyện · Tự chuyển chương</p></div></div>
    <div class="lib-listen__player" data-player-host></div>
    <div class="lib-listen__foot">Chế độ nghe chỉ hiển thị trình phát, không hiển thị văn bản tiếng Trung.</div>
  </section>`);
  document.body.append(page, listenPage);
  const q = s => page.querySelector(s), search = q('.lib__search'), body = q('.lib__body');
  const lq = s => listenPage.querySelector(s), playerHost = lq('[data-player-host]');
  const ttsBar = document.getElementById('tts-bar'), ttsHome = ttsBar.parentNode;
  let listenGroupIds = [];
  // Chỉ đăng ký Media Session trong phòng nghe; các trang khác không chiếm điều khiển media.
  const mediaSession = 'mediaSession' in navigator ? navigator.mediaSession : null;
  function setListenMediaState(state) {
    if (!mediaSession || !document.body.classList.contains('library-listen-mode')) return;
    try { mediaSession.playbackState = state; } catch (_) {}
  }
  function clearListenMediaSession() {
    if (!mediaSession) return;
    try {
      mediaSession.playbackState = 'none';
      mediaSession.metadata = null;
      ['play','pause','stop','previoustrack','nexttrack','seekbackward','seekforward'].forEach(action => {
        try { mediaSession.setActionHandler(action, null); } catch (_) {}
      });
    } catch (_) {}
  }
  function setupListenMediaSession(story, group) {
    if (!mediaSession) return;
    try {
      mediaSession.metadata = new MediaMetadata({
        title: titleVi(story),
        artist: group?.title || 'Thư viện truyện',
        album: 'Đang nghe truyện'
      });
      mediaSession.setActionHandler('play', () => {
        if (!state.ttsPlaying) toggleTTSPlayPause();
        setListenMediaState('playing');
      });
      mediaSession.setActionHandler('pause', () => {
        if (state.ttsPlaying) toggleTTSPlayPause();
        setListenMediaState('paused');
      });
      mediaSession.setActionHandler('stop', () => { stopTTS(); setListenMediaState('paused'); });
      mediaSession.setActionHandler('previoustrack', () => moveTTSPara(-1));
      mediaSession.setActionHandler('nexttrack', () => moveTTSPara(1));
      mediaSession.setActionHandler('seekbackward', () => moveTTSPara(-1));
      mediaSession.setActionHandler('seekforward', () => moveTTSPara(1));
      setListenMediaState('playing');
    } catch (err) { console.warn('Media Session không khả dụng:', err); }
  }
  const open = el('<button type="button" class="btn btn-ghost btn-full mt-8">🖼️ Trang thư viện</button>');
  document.querySelector('.sidebar__sep').before(open);

  const books = () => {
    const all = orderedStories(), sg = state.meta.storyGroup;
    const groups = state.meta.groups.map(g => ({ key:g.id, title:g.nameVi || displayVi(g.name), data:g, group:true, items:all.filter(s => sg[s.id] === g.id) })).filter(b => b.items.length);
    return [...groups, ...all.filter(s => !sg[s.id]).map(s => ({ key:s.id, title:s.title, data:s, items:[s] }))];
  };
  const hasChinese = value => /[\u3400-\u9fff]/.test(value || '');
  const displayVi = value => {
    const text = String(value || '');
    if (!hasChinese(text) || typeof window.translateWithQuickTranslator !== 'function') return text;
    try { return window.translateWithQuickTranslator(text) || text; } catch (err) { console.warn('Dịch nội dung thư viện thất bại:', err); return text; }
  };
  const titleVi = story => story.titleVi || displayVi(story.title);
  const rawDescOf = b => b.data.desc || b.data.description || (b.items[0].description || b.items[0].introduction || '').trim() || (b.items[0].translated || '').replace(/\s+/g,' ').slice(0,180) || 'Chưa có mô tả cho truyện này.';
  const descOf = b => b.data.descVi || (hasChinese(rawDescOf(b)) ? displayVi(rawDescOf(b)) : rawDescOf(b));
  const safeCover = value => /^data:image\/(?:png|jpeg|webp|gif);base64,[\w+/=]+$/.test(value || '') || /^image\/[a-zA-Z0-9_.-]+$/.test(value || '');
  const cover = b => safeCover(b.data.cover)
    ? `<img ${b.data.cover.startsWith('data:') ? `src="${b.data.cover}"` : `data-local-cover="${escapeHtml(b.data.cover)}"`} alt="">`
    : `<span style="--h:${[...b.title].reduce((n,c)=>n+c.charCodeAt(0),0)%360}">${escapeHtml(b.title)}</span>`;
  async function hydrateCoverImages(root = body) {
    for (const img of root.querySelectorAll('img[data-local-cover]')) {
      const path = img.dataset.localCover;
      const url = await window.pixivResolveCoverImage?.(path);
      if (url && img.isConnected && img.dataset.localCover === path) {
        img.src = url;
        img.removeAttribute('data-local-cover');
      }
    }
  }
  const card = (b, cls='') => `<article class="lib__card ${cls}" data-key="${escapeHtml(b.key)}">
    <button type="button" class="lib__open"><div class="lib__cover">${cover(b)}</div><div class="lib__card-copy">
      <strong>${escapeHtml(b.group ? b.title : titleVi(b.items[0]))}</strong><small>${b.group ? b.items.length+' chương' : 'Truyện lẻ'}</small><p>${escapeHtml(descOf(b))}</p>
    </div></button></article>`;
  const route = () => location.hash.match(/^#thu-vien(?:\/(.+))?$/);
  function render() {
    const m=route(); page.classList.toggle('hidden',!m); if(!m) return;
    const list=books(), book=m[1] && list.find(b=>b.key===decodeURIComponent(m[1]));
    q('h2').textContent=book ? book.title : 'Thư viện';
    search.classList.toggle('hidden',!!book);
    if(book) {
      const chapters = typeof sortChapterStories === 'function' ? sortChapterStories(book.items) : book.items.slice().sort((a,b)=>a.title.localeCompare(b.title,'vi',{numeric:true}));
      body.innerHTML = `<section class="lib__detail">
        <button type="button" class="lib__detail-cover" data-read-first aria-label="Đọc truyện">${cover(book)}<span class="lib__play-cover">▶ NGHE TRUYỆN</span></button>
        <div class="lib__detail-info"><h3>${escapeHtml(book.group ? book.title : titleVi(book.items[0]))}</h3><button type="button" class="btn btn-primary lib__listen-start" data-listen-first>🎧 Nghe truyện</button></div>
      </section>
      <section class="lib__description"><div class="lib__description-head"><span class="lib__chapter-head">GIỚI THIỆU</span><button type="button" class="btn btn-ghost lib__edit-desc" data-edit-desc>✏️ Sửa mô tả</button></div><p data-desc-text>${escapeHtml(descOf(book))}</p><div class="lib__desc-editor hidden"><textarea data-desc-input maxlength="5000" aria-label="Mô tả truyện">${escapeHtml(book.data.descVi || descOf(book))}</textarea><div class="lib__desc-actions"><button type="button" class="btn btn-ghost" data-desc-cancel>Hủy</button><button type="button" class="btn btn-primary" data-desc-save>Lưu mô tả</button></div></div></section>
      ${chapters.length > 1 ? '<div class="lib__chapter-head lib__chapter-title">DANH SÁCH CHƯƠNG · '+chapters.length+'</div><div class="lib__chapters">'+chapters.map(s=>`<button type="button" data-story="${escapeHtml(s.id)}"><span>${escapeHtml(titleVi(s))}</span><i>Đọc chương →</i></button>`).join('')+'</div>' : ''}`;
      hydrateCoverImages(body);
      return;
    }
    const term=search.value.trim().toLowerCase(), hits=list.filter(b=>(b.title+' '+(b.group?'':titleVi(b.items[0]))).toLowerCase().includes(term));
    body.innerHTML=hits.length ? `<div class="lib__intro"><span>LIBRARY / COLLECTION</span><p>${hits.length} mục trong thư viện</p></div><div class="lib__grid">${hits.map(b=>card(b)).join('')}</div>` : '<p class="lib__empty">Chưa có truyện hoặc không tìm thấy kết quả.</p>';
    hydrateCoverImages(body);
  }
  const read=id=>{history.pushState(null,'',location.pathname+location.search);render();loadStory(id);};
  body.addEventListener('paste', async e => {
    if (!e.target.closest('.lib__detail-cover')) return;
    const item = Array.from(e.clipboardData?.items || []).find(x => x.type.startsWith('image/'));
    const file = item?.getAsFile();
    if (!file) return;
    e.preventDefault();
    const match = route();
    const book = match?.[1] && books().find(x => x.key === decodeURIComponent(match[1]));
    if (!book) return;
    try {
      const path = await window.pixivSaveCoverImage(book.group ? 'group' : 'story', book.key, file);
      book.data.cover = path;
      render();
      showToast('Đã lưu ảnh bìa vào thư mục image/.', 'success');
    } catch (err) {
      showToast('Không lưu được ảnh: ' + err.message, 'error');
    }
  });
  body.addEventListener('click', async e=>{
    const editDesc=e.target.closest('[data-edit-desc]');
    if(editDesc){const section=editDesc.closest('.lib__description');section.querySelector('[data-desc-text]').classList.add('hidden');section.querySelector('.lib__desc-editor').classList.remove('hidden');section.querySelector('[data-desc-input]').focus();return;}
    if(e.target.closest('[data-desc-cancel]')){render();return;}
    if(e.target.closest('[data-desc-save]')){const m=route(),book=m?.[1]&&books().find(x=>x.key===decodeURIComponent(m[1]));if(!book)return;const section=e.target.closest('.lib__description');const value=section.querySelector('[data-desc-input]').value.trim();try{book.data.descVi=value;if(book.group)saveMeta();else await writeJsonToFolder(book.data.id+'.json',book.data);render();showToast('Đã lưu mô tả truyện.','success');}catch(err){showToast('Không lưu được mô tả: '+err.message,'error');}return;}
    const chapter=e.target.closest('[data-story]'); if(chapter) return startListen(chapter.dataset.story);
    if(e.target.closest('[data-listen-first]')) { const m=route(), b=m?.[1] && books().find(x=>x.key===decodeURIComponent(m[1])); if(b?.items.length) { const first = typeof sortChapterStories === 'function' ? sortChapterStories(b.items)[0] : b.items.slice().sort((a,b)=>a.title.localeCompare(b.title,'vi',{numeric:true}))[0]; return startListen(first.id); } }
    if(e.target.closest('[data-read-first]')) { const m=route(), b=m?.[1] && books().find(x=>x.key===decodeURIComponent(m[1])); if(b?.items[0]) return startListen(b.items[0].id); }
    const node=e.target.closest('.lib__card'); if(node){const b=books().find(x=>x.key===node.dataset.key);if(b) location.hash='thu-vien/'+encodeURIComponent(b.key);}
  });
  window.__libraryListenStoryChanged = story => { lq('[data-listen-story]').textContent=titleVi(story); if (document.body.classList.contains('library-listen-mode') && mediaSession) { try { mediaSession.metadata = new MediaMetadata({ title: titleVi(story), artist: 'Đang nghe truyện', album: 'Thư viện truyện' }); } catch (_) {} } };
  function startListen(id) {
    const group=books().find(b=>b.items.some(x=>x.id===id));
    const orderedItems = group ? (typeof sortChapterStories === 'function' ? sortChapterStories(group.items) : group.items.slice().sort((a,b)=>a.title.localeCompare(b.title,'vi',{numeric:true}))) : [state.stories.find(x=>x.id===id)].filter(Boolean);
    listenGroupIds=orderedItems.map(x=>x.id);
    window.__libraryListenGroupIds=listenGroupIds;
    const story=state.stories.find(x=>x.id===id); if(!story?.translated){showToast('Chương này chưa có bản dịch để nghe.','error');return;}
    loadStory(id,{silent:true});
    lq('[data-listen-title]').textContent=group?.title||titleVi(story);
    lq('[data-listen-story]').textContent=titleVi(story);
    lq('[data-listen-art]').innerHTML=cover(group||{title:story.title,data:story});
    hydrateCoverImages(listenPage);
    page.classList.add('hidden'); listenPage.classList.remove('hidden');
    playerHost.append(ttsBar); document.body.classList.add('library-listen-mode');
    setupListenMediaSession(story, group);
    startTTSFromTranslation();
  }
  function closeListen() {
    stopTTS(); clearListenMediaSession(); ttsHome.append(ttsBar); document.body.classList.remove('library-listen-mode');
    window.__libraryListenGroupIds=null; listenPage.classList.add('hidden'); location.hash='thu-vien';
  }
  lq('[data-listen-back]').addEventListener('click',closeListen);
  lq('[data-listen-next]').addEventListener('click',()=>{
    const i=listenGroupIds.indexOf(state.currentId), next=listenGroupIds.slice(i+1).map(id=>state.stories.find(x=>x.id===id)).find(x=>x?.translated);
    if(next){loadStory(next.id,{silent:true});lq('[data-listen-story]').textContent=titleVi(next);const group=books().find(b=>b.items.some(x=>x.id===next.id));lq('[data-listen-art]').innerHTML=cover(group||{title:next.title,data:next});hydrateCoverImages(listenPage);startTTSFromTranslation();}
    else showToast('Đã đến chương cuối của bộ truyện.','info');
  });
  open.addEventListener('click',()=>{if(matchMedia('(max-width: 768px)').matches) document.getElementById('btn-collapse-sidebar').click();location.hash='thu-vien';});
  q('[data-back]').addEventListener('click',()=>{ location.hash=''; page.classList.add('hidden'); });
  search.addEventListener('input',render);
  addEventListener('hashchange',render); addEventListener('popstate',render);
  new MutationObserver(render).observe(document.getElementById('story-list'),{childList:true});
  render();
})();