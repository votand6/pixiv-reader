// Đồng bộ truyện và ảnh từ repo private về điện thoại. Nạp sau app.js.
(() => {
  const REPO = 'votand6/truyen-cua-toi', TOKEN_KEY = 'sync_token', USED_KEY = 'sync_used';
  const dbReady = new Promise((resolve, reject) => {
    const req = indexedDB.open('PixivReaderSync', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
  const run = async (mode, action) => {
    const db = await dbReady;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', mode), req = action(tx.objectStore('files'));
      tx.oncomplete = () => resolve(req.result); tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction bị hủy'));
    });
  };
  const get = name => run('readonly', s => s.get(name));
  const put = (name, value) => run('readwrite', s => s.put(value, name));
  const del = name => run('readwrite', s => s.delete(name));
  const names = () => run('readonly', s => s.getAllKeys());
  const fileEntry = (path, name) => ({
    kind: 'file', name,
    getFile: async () => {
      const rec = await get(path);
      if (!rec) throw new Error('Không tìm thấy file ' + path);
      return rec.blob ? new File([rec.blob], name, {type:rec.type || rec.blob.type || 'application/octet-stream'}) : new File([rec.text || ''], name, {type:'application/json'});
    }
  });
  const makeDirectory = prefix => ({
    async *values() {
      const seen = new Set();
      for (const key of await names()) {
        const path = String(key), rest = path.startsWith(prefix) ? path.slice(prefix.length) : '';
        if (rest && !rest.includes('/') && !seen.has(rest)) { seen.add(rest); yield fileEntry(path, rest); }
      }
    },
    async getFileHandle(name) {
      const path = prefix + name;
      return {
        async createWritable() {
          let value = null;
          return {
            write: async data => { value = data; },
            close: async () => {
              const old = await get(path) || {};
              if (value instanceof Blob) await put(path, {...old,blob:value,text:'',type:value.type,sha:old.sha || null});
              else await put(path, {...old,text:String(value ?? ''),blob:null,sha:old.sha || null});
            }
          };
        },
        getFile: async () => fileEntry(path, name).getFile()
      };
    },
    removeEntry: name => del(prefix + name)
  });
  const phoneFolder = {
    name:'bộ nhớ điện thoại', queryPermission:async()=> 'granted', requestPermission:async()=> 'granted',
    async *values(){ yield* makeDirectory('').values(); },
    getDirectoryHandle(name){ return makeDirectory(name.replace(/\/$/,'') + '/'); },
    getFileHandle(name){ return makeDirectory('').getFileHandle(name); },
    removeEntry:del
  };
  async function openPhoneFolder(){ window.saveDirHandle=phoneFolder; onFolderConnected(); await loadStoriesFromFolder(); }
  async function api(path, token, accept='application/vnd.github+json') {
    const encoded=path.split('/').map(encodeURIComponent).join('/');
    const res=await fetch('https://api.github.com/repos/'+REPO+'/contents/'+encoded,{headers:{Authorization:'Bearer '+token,Accept:accept},cache:'no-store'});
    if(res.status===401){localStorage.removeItem(TOKEN_KEY);throw new Error('Token sai hoặc hết hạn, bấm lại để nhập token mới');}
    if(!res.ok){let detail='';try{detail=(await res.clone().json()).message||'';}catch(_){}throw new Error('GitHub HTTP '+res.status+' tại '+(path||'/')+(detail?': '+detail:'')+' (kiểm tra token và quyền Contents: Read-only)');}
    return res;
  }
  async function walk(path,token){
    const list=await (await api(path,token)).json();
    if(!Array.isArray(list))throw new Error('GitHub không trả về danh sách file tại '+(path||'thư mục gốc'));
    const out=[];
    for(const item of list){
      if(path==='' && item.type==='dir' && (item.name==='truyen'||item.name==='image')) out.push(...await walk(item.path,token));
      else if(path!=='' && item.type==='file') out.push(item);
      else if(path!=='' && item.type==='dir') out.push(...await walk(item.path,token));
    }
    return out;
  }
  async function sync(){
    let token=localStorage.getItem(TOKEN_KEY);
    if(!token){token=(prompt('Dán token GitHub (chỉ quyền đọc repo truyện):')||'').trim();if(!token)return;}
    const remote=await walk('',token);
    const storyFiles=remote.filter(file=>file.path.startsWith('truyen/') && /\\.json$/i.test(file.path));
    const imageFiles=remote.filter(file=>file.path.startsWith('image/'));
    if(!storyFiles.length) throw new Error('Đã kết nối GitHub nhưng không tìm thấy file JSON trong thư mục truyen/. Kiểm tra nhánh main và cấu trúc thư mục.');
    localStorage.setItem(TOKEN_KEY,token);let changed=0;
    for(const file of remote){
      const old=await get(file.path);if(old&&old.sha===file.sha)continue;
      if(file.path.startsWith('image/')){
        const blob=await (await api(file.path,token,'application/vnd.github.raw')).blob();
        await put(file.path,{blob,type:blob.type,sha:file.sha});
      }else{
        let content=await (await api(file.path,token,'application/vnd.github.raw')).text();
        if(old?.text&&file.path!=='truyen/_meta.json'){
          try{const pos=JSON.parse(old.text).pos;if(pos)content=JSON.stringify({...JSON.parse(content),pos});}catch(_){}
        }
        await put(file.path,{text:content,sha:file.sha});
      }
      changed++;
    }
    const keep=new Set(remote.map(f=>f.path));
    for(const name of await names()){const rec=await get(name);if(rec?.sha&&!keep.has(name))await del(name);}
    localStorage.setItem(USED_KEY,'1');stopTTS();resetEditor();await openPhoneFolder();
    showToast('Đã tìm thấy '+storyFiles.length+' file truyện và '+imageFiles.length+' ảnh; cập nhật '+changed+' file.','success');
  }
  const noPicker= !('showDirectoryPicker' in window);
  if(!noPicker&&!matchMedia('(max-width: 768px)').matches)return;
  const button=document.createElement('button');button.type='button';button.className='btn btn-accent btn-full mt-8';button.textContent='🔄 Đồng bộ truyện';
  document.getElementById('btn-open-folder').after(button);
  if(noPicker)document.getElementById('btn-open-folder').classList.add('hidden');
  button.addEventListener('click',async()=>{button.disabled=true;button.textContent='Đang đồng bộ…';try{await sync();}catch(e){showToast(e.message,'error');}button.disabled=false;button.textContent='🔄 Đồng bộ truyện';});
  if(localStorage.getItem(USED_KEY))openPhoneFolder().catch(e=>showToast(e.message,'error'));
})();