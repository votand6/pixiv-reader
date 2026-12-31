// Đồng bộ truyện từ repo private về điện thoại. Nạp sau app.js (qua mobile.js).
(() => {
  const REPO = 'votand6/truyen-cua-toi';
  const TOKEN_KEY = 'sync_token';
  const USED_KEY = 'sync_used';

  const dbReady = new Promise((resolve, reject) => {
    const req = indexedDB.open('PixivReaderSync', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const run = async (mode, action) => {
    const db = await dbReady;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', mode);
      const req = action(tx.objectStore('files'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
    });
  };
  const get = name => run('readonly', s => s.get(name));
  const put = (name, value) => run('readwrite', s => s.put(value, name));
  const del = name => run('readwrite', s => s.delete(name));
  const names = () => run('readonly', s => s.getAllKeys());

  // Giả lập thư mục save để app.js dùng lại nguyên các hàm đọc, ghi
  const phoneFolder = {
    name: 'bộ nhớ điện thoại',
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    async *values() {
      for (const name of await names()) {
        const rec = await get(name);
        yield { kind: 'file', name, getFile: async () => ({ text: async () => rec.text }) };
      }
    },
    async getFileHandle(name) {
      return {
        async createWritable() {
          let text = '';
          return {
            write: async data => { text += data; },
            close: async () => { const old = await get(name); await put(name, { ...old, text }); }
          };
        }
      };
    },
    removeEntry: del
  };

  async function openPhoneFolder() {
    saveDirHandle = phoneFolder;
    onFolderConnected();
    await loadStoriesFromFolder();
  }

  async function api(path, token, accept) {
    const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: accept },
      cache: 'no-store'
    });
    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      throw new Error('Token sai hoặc hết hạn, bấm lại để nhập token mới');
    }
    if (!res.ok) throw new Error(`GitHub HTTP ${res.status} (kiểm tra quyền của token)`);
    return res;
  }

  async function sync() {
    let token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      token = (prompt('Dán token GitHub (chỉ quyền đọc repo truyện):') || '').trim();
      if (!token) return;
    }
    const list = await (await api('', token, 'application/vnd.github+json')).json();
    localStorage.setItem(TOKEN_KEY, token);
    const remote = list.filter(f => f.type === 'file' && f.name.endsWith('.json'));
    let changed = 0;
    for (const file of remote) {
      const old = await get(file.name);
      if (old && old.sha === file.sha) continue;
      let text = await (await api(encodeURIComponent(file.name), token, 'application/vnd.github.raw+json')).text();
      if (old && file.name !== '_meta.json') {
        try { // giữ chỗ đang nghe trên điện thoại
          const pos = JSON.parse(old.text).pos;
          if (pos) text = JSON.stringify({ ...JSON.parse(text), pos });
        } catch (_) {}
      }
      await put(file.name, { text, sha: file.sha });
      changed++;
    }
    // Xoá truyện đã bị xoá trên máy tính
    const keep = new Set(remote.map(f => f.name));
    for (const name of await names()) {
      if (!keep.has(name) && (await get(name)).sha) await del(name);
    }
    localStorage.setItem(USED_KEY, '1');
    stopTTS();
    resetEditor();
    await openPhoneFolder();
    showToast(`Đã đồng bộ, cập nhật ${changed} file`, 'success');
  }

  const noPicker = !('showDirectoryPicker' in window);
  if (!noPicker && !matchMedia('(max-width: 768px)').matches) return; // máy tính dùng thư mục thật

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-accent btn-full mt-8';
  button.textContent = '🔄 Đồng bộ truyện';
  document.getElementById('btn-open-folder').after(button);
  if (noPicker) document.getElementById('btn-open-folder').classList.add('hidden');
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Đang đồng bộ…';
    try { await sync(); }
    catch (e) { showToast(e.message, 'error'); }
    button.disabled = false;
    button.textContent = '🔄 Đồng bộ truyện';
  });

  if (localStorage.getItem(USED_KEY)) openPhoneFolder().catch(e => showToast(e.message, 'error'));
})();
