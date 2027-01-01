// Trang thư viện (#thu-vien): bộ sưu tập bìa truyện và mô tả.
(() => {
  document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'library.css' }));
  const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
  const page = el(`<section class="lib hidden">
    <header class="lib__head"><button type="button" class="btn btn-ghost" data-back>‹ Quay lại</button><div class="lib__heading"><span>YOUR COLLECTION</span><h2></h2></div>
      <input type="search" class="lib__search" placeholder="⌕  Tìm truyện…"></header>
    <div class="lib__body"></div></section>`);
  document.body.append(page);
  const q = s => page.querySelector(s), search = q('.lib__search'), body = q('.lib__body');
  const open = el('<button type="button" class="btn btn-ghost btn-full mt-8">🖼️ Trang thư viện</button>');
  document.querySelector('.sidebar__sep').before(open);

  const books = () => {
    const all = orderedStories(), sg = state.meta.storyGroup;
    const groups = state.meta.groups.map(g => ({ key:g.id, title:g.name, data:g, group:true, items:all.filter(s => sg[s.id] === g.id) })).filter(b => b.items.length);
    return [...groups, ...all.filter(s => !sg[s.id]).map(s => ({ key:s.id, title:s.title, data:s, items:[s] }))];
  };
  const descOf = b => b.data.desc || (b.items[0].translated || '').replace(/\\s+/g,' ').slice(0,180) || 'Chưa có mô tả cho truyện này.';
  const safeCover = c => /^data:image\\/(?:png|jpeg|webp|gif);base64,[\\w+/=]+$/.test(c || '') ? c : '';
  const cover = b => safeCover(b.data.cover) ? `<img src="${b.data.cover}" alt="">` : `<span style="--h:${[...b.title].reduce((n,c)=>n+c.charCodeAt(0),0)%360}">${escapeHtml(b.title)}</span>`;
  const card = (b, cls='') => `<article class="lib__card ${cls}" data-key="${escapeHtml(b.key)}">
    <button type="button" class="lib__open"><div class="lib__cover">${cover(b)}</div><div class="lib__card-copy">
      <strong>${escapeHtml(b.title)}</strong><small>${b.group ? b.items.length+' chương' : 'Truyện lẻ'}</small><p>${escapeHtml(descOf(b))}</p>
    </div></button></article>`;
  const route = () => location.hash.match(/^#thu-vien(?:\\/(.+))?$/);
  function render() {
    const m=route(); page.classList.toggle('hidden',!m); if(!m) return;
    const list=books(), book=m[1] && list.find(b=>b.key===decodeURIComponent(m[1]));
    q('h2').textContent=book ? book.title : 'Thư viện';
    search.classList.toggle('hidden',!!book);
    if(book) {
      body.innerHTML = `<section class="lib__detail">
        <div class="lib__detail-cover" data-cover-drop tabindex="0">${cover(book)}<div class="lib__cover-hint"><b>＋ Thay ảnh bìa</b><span>Copy ảnh rồi Ctrl + V tại đây, hoặc chọn tệp</span><label class="lib__file-label">Chọn ảnh<input type="file" accept="image/*" data-cover-file></label></div></div>
        <div class="lib__detail-info"><span class="lib__kicker">${book.group?'COLLECTION':'STORY'}</span><h3>${escapeHtml(book.title)}</h3><p>${escapeHtml(descOf(book))}</p><small>${book.group?book.items.length+' chương':'Truyện lẻ'}</small></div>
      </section>
      ${book.group ? '<div class="lib__chapter-head">DANH SÁCH CHƯƠNG</div><div class="lib__chapters">'+book.items.slice().sort((a,b)=>a.title.localeCompare(b.title,'vi',{numeric:true})).map(s=>`<button type="button" data-story="${escapeHtml(s.id)}"><span>${escapeHtml(s.title)}</span><i>Đọc chương →</i></button>`).join('')+'</div>' : ''}`;
      return;
    }
    const term=search.value.trim().toLowerCase(), hits=list.filter(b=>b.title.toLowerCase().includes(term));
    body.innerHTML=hits.length ? `<div class="lib__intro"><span>LIBRARY / COLLECTION</span><p>${hits.length} mục trong thư viện</p></div><div class="lib__grid">${hits.map(b=>card(b)).join('')}</div>` : '<p class="lib__empty">Chưa có truyện hoặc không tìm thấy kết quả.</p>';
  }
  const read=id=>{history.pushState(null,'',location.pathname+location.search);render();loadStory(id);};
  body.addEventListener('click',e=>{
    const chapter=e.target.closest('[data-story]'); if(chapter) return read(chapter.dataset.story);
    const node=e.target.closest('.lib__card'); if(node){const b=books().find(x=>x.key===node.dataset.key);if(b) location.hash='thu-vien/'+encodeURIComponent(b.key);}
  });
  async function shrink(file) {
    if(!file || !file.type.startsWith('image/')) throw new Error('Hãy chọn một tệp ảnh hợp lệ.');
    const img=await createImageBitmap(file), w=Math.min(520,img.width), c=document.createElement('canvas');
    c.width=w;c.height=Math.round(img.height*w/img.width);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',0.84);
  }
  async function saveCover(file) {
    const m=route(), list=books(), b=m && m[1] && list.find(x=>x.key===decodeURIComponent(m[1]));
    if(!b || !file) return;
    try {
      const image=await shrink(file), target=(b.group?state.meta.groups:state.stories).find(x=>x.id===b.key)||b.data;
      target.cover=image;
      if(!saveDirHandle) throw new Error('Chưa chọn thư mục save — ảnh chưa được lưu ra máy.');
      if(b.group) await saveMeta(); else await writeJsonToFolder(`${target.id}.json`,target);
      showToast('Đã cập nhật ảnh bìa','success'); render();
    } catch(err) { showToast('Không thể cập nhật ảnh: '+err.message,'error'); }
  }
  body.addEventListener('change',e=>{if(e.target.matches('[data-cover-file]')) saveCover(e.target.files[0]);});
  body.addEventListener('paste',e=>{
    if(!route()?.[1]) return;
    const item=[...(e.clipboardData?.items||[])].find(x=>x.type.startsWith('image/'));
    if(item){e.preventDefault();saveCover(item.getAsFile());}
  });
  body.addEventListener('keydown',e=>{if(e.target.matches('[data-cover-drop]') && (e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.querySelector('[data-cover-file]').click();}});
  open.addEventListener('click',()=>{if(matchMedia('(max-width: 768px)').matches) document.getElementById('btn-collapse-sidebar').click();location.hash='thu-vien';});
  q('[data-back]').addEventListener('click',()=>history.back());
  search.addEventListener('input',render);
  addEventListener('hashchange',render); addEventListener('popstate',render);
  new MutationObserver(render).observe(document.getElementById('story-list'),{childList:true});
  render();
})();