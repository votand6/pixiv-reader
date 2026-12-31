/* ═══════════════════════════════════════════════════
   Pixiv Story Reader — QuickTranslator
   Based on QuickTranslator (ngoctay@tangthuvien.vn)
═══════════════════════════════════════════════════ */

// ── STATE ────────────────────────────────────────────
const state = {
  stories: [],
  currentId: null,
  ttsParas: [],
  ttsIndex: 0,
  ttsPlaying: false,
  ttsRunId: 0,
  ttsChunks: [],
  ttsChunkIndex: 0,
  ttsStatus: 'idle',
  editMode: false,
  dirty: false,
  autoTimer: null,
  dragId: null,
  query: '',
  meta: { groups: [], order: [], storyGroup: {}, glossary: '', autoNext: false },
};

// ── QUICKTRANSLATOR DICTIONARY ENGINE ────────────────
const qtEngine = {
  names: new Map(),       // Names.txt
  vietPhrase: new Map(),  // VietPhrase.txt
  phienAm: new Map(),     // ChinesePhienAmWords.txt
  luatNhan: [],           // LuatNhan.txt [{pattern, replace, regex}]
  maxKeyLen: 1,           // Độ dài cụm từ dài nhất để tối ưu Longest-Match
  lookupIndex: null,
  loaded: { names: 0, vp: 0, pa: 0, ln: 0 }
};

let saveDirHandle = null;

// ── DOM REFS ─────────────────────────────────────────
const $ = id => document.getElementById(id);

const app = $('app');
const sidebar = $('sidebar');
const storyList = $('story-list');
const sourceContent = $('source-content');
const srcCharCount = $('src-char-count');
const btnTranslate = $('btn-translate');
const translateLabel = $('translate-btn-label');
const translateSpinner = $('translate-spinner');
const translatedDisplay = $('translated-display');
const translatedEdit = $('translated-edit');
const transCharCount = $('trans-char-count');
const transReadTime = $('trans-read-time');
const storyTitleInput = $('story-title-input');
const storyAuthorInput = $('story-author-input');
const btnOpenFolder = $('btn-open-folder');

// TTS
const voiceSelect = $('voice-select');
const speedRange = $('speed-range');
const speedLabel = $('speed-label');
const volRange = $('vol-range');
const volLabel = $('vol-label');
const pitchRange = $('pitch-range');
const pitchLabel = $('pitch-label');
const playIcon = $('play-icon');
const ttsWaveform = $('tts-waveform');
const ttsParaLabel = $('tts-para-label');
const ttsFill = $('tts-fill');

// ── INIT ──────────────────────────────────────────────
async function init() {
  loadTTSSettings();
  initVoices();
  bindEvents();
  await loadQtDictionariesFromIDB();
  await restoreSavedFolderHandle();
}

// ── SIDEBAR TOGGLE ────────────────────────────────────
$('btn-collapse-sidebar').addEventListener('click', () => {
  sidebar.classList.add('collapsed');
  $('btn-open-sidebar').classList.remove('hidden');
});
$('btn-open-sidebar').addEventListener('click', () => {
  sidebar.classList.remove('collapsed');
  $('btn-open-sidebar').classList.add('hidden');
});

// ── BIND EVENTS ───────────────────────────────────────
function bindEvents() {
  btnOpenFolder.addEventListener('click', pickOrReconnectFolder);
  $('btn-new-story').addEventListener('click', openNewModal);
  $('btn-pixiv-import').addEventListener('click', openPixivImport);
  $('pixiv-preview').addEventListener('click', previewPixivImport);
  $('pixiv-import-selected').addEventListener('click', importSelectedPixiv);
  $('pixiv-close').addEventListener('click', () => $('pixiv-import-modal').classList.add('hidden'));
  $('btn-save').addEventListener('click', saveCurrentStory);
  $('btn-download-txt').addEventListener('click', () => downloadFile('txt'));
  $('btn-download-json').addEventListener('click', () => downloadFile('json'));
  $('btn-clear-all').addEventListener('click', confirmClear);
  $('btn-paste-content').addEventListener('click', pasteFromClipboard);
  $('btn-copy-translation').addEventListener('click', copyTranslation);
  $('btn-edit-translation').addEventListener('click', toggleEditMode);
  $('btn-tts-quick').addEventListener('click', startTTSFromTranslation);
  $('btn-tts-play').addEventListener('click', toggleTTSPlayPause);
  $('btn-tts-stop').addEventListener('click', stopTTS);
  $('btn-tts-prev').addEventListener('click', () => moveTTSPara(-1));
  $('btn-tts-next').addEventListener('click', () => moveTTSPara(1));

  btnTranslate.addEventListener('click', handleTranslate);
  sourceContent.addEventListener('input', onSourceInput);

  // QuickTranslator Dictionary Modal Events
  $('btn-qt-dict').addEventListener('click', () => {
    updateQtDictStatusUI();
    $('qt-dict-modal').classList.remove('hidden');
  });
  $('btn-qt-dict-close').addEventListener('click', () => $('qt-dict-modal').classList.add('hidden'));
  $('btn-qt-clear-dict').addEventListener('click', clearQtDictionaries);
  $('btn-qt-benchmark').addEventListener('click', benchmarkQtTranslation);

  $('file-qt-names').addEventListener('change', e => handleDictUpload(e, 'names'));
  $('file-qt-vp').addEventListener('change', e => handleDictUpload(e, 'vp'));
  $('file-qt-pa').addEventListener('change', e => handleDictUpload(e, 'pa'));
  $('file-qt-ln').addEventListener('change', e => handleDictUpload(e, 'ln'));

  speedRange.addEventListener('input', () => {
    speedLabel.textContent = parseFloat(speedRange.value).toFixed(1) + '×';
    saveTTSSettings();
  });
  volRange.addEventListener('input', () => {
    volLabel.textContent = Math.round(volRange.value * 100) + '%';
    saveTTSSettings();
  });
  pitchRange.addEventListener('input', () => {
    pitchLabel.textContent = parseFloat(pitchRange.value).toFixed(1);
    saveTTSSettings();
  });
  voiceSelect.addEventListener('change', saveTTSSettings);
  document.querySelectorAll('[data-tts-rate]').forEach(button => {
    button.addEventListener('click', () => {
      speedRange.value = button.dataset.ttsRate;
      speedRange.dispatchEvent(new Event('input', { bubbles: true }));
      if (state.ttsPlaying) restartCurrentTTSChunk();
    });
  });

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveCurrentStory(); }
    if (e.key === ' ' && e.target === document.body) { e.preventDefault(); toggleTTSPlayPause(); }
  });

  $('modal-cancel').addEventListener('click', closeModal);
  $('btn-glossary').addEventListener('click', openGlossaryModal);
  $('btn-glossary-close').addEventListener('click', closeGlossaryModal);
  $('btn-glossary-save').addEventListener('click', saveGlossaryRules);

  $('btn-import-story').addEventListener('click', () => $('input-import-story').click());
  $('input-import-story').addEventListener('change', handleImportFile);
  bindLibrary();
}

// ── INDEXEDDB: LƯU HANDLE THƯ MỤC & TỪ ĐIỂN QT ────────
function openAppDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('PixivReaderQT_DB', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
      if (!db.objectStoreNames.contains('dicts')) db.createObjectStore('dicts');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, key, val) {
  const db = await openAppDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(val, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGet(storeName, key) {
  const db = await openAppDB();
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

// ── NẠP & PHÂN TÍCH TỪ ĐIỂN QUICKTRANSLATOR ───────────
// Hỗ trợ đọc cả UTF-8 và UTF-16LE (định dạng mặc định của QT Windows)
async function readDictFileText(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    return new TextDecoder('utf-16le').decode(buf);
  }
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    return new TextDecoder('utf-16be').decode(buf);
  }
  return new TextDecoder('utf-8').decode(buf);
}

function parseQtDictText(rawText, type) {
  const lines = rawText.split(/\r?\n/);
  if (type === 'ln') {
    const rules = [];
    for (const line of lines) {
      if (!line || line.startsWith('//') || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const src = line.slice(0, eq).trim();
      const dst = line.slice(eq + 1).trim();
      if (src && dst) {
        // Chuyển cú pháp {0} của Luật Nhân thành regex bắt cụm từ
        const escaped = src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{0\\\}/g, '(.+?)');
        const replaced = dst.replace(/\{0\}/g, '$1');
        try {
          rules.push({ src, regex: new RegExp(escaped, 'g'), replaced });
        } catch (e) { /* bỏ qua dòng lỗi regex */ }
      }
    }
    return rules;
  } else {
    const map = new Map();
    for (const line of lines) {
      if (!line || line.startsWith('//')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim();
      if (key && val) {
        map.set(key, val);
        if (key.length > qtEngine.maxKeyLen) {
          qtEngine.maxKeyLen = Math.min(key.length, 30); // Giới hạn độ dài cụm từ tối đa 30 ký tự
        }
      }
    }
    return map;
  }
}

async function handleDictUpload(e, type) {
  const file = e.target.files[0];
  if (!file) return;
  showToast(`Đang nạp ${file.name}...`, '');
  try {
    const text = await readDictFileText(file);
    await idbPut('dicts', `qt_${type}`, text);
    applyQtDictData(type, text);
    updateQtDictStatusUI();
    showToast(`Đã nạp xong ${file.name}! 📚`, 'success');
  } catch (err) {
    showToast('Lỗi đọc file từ điển: ' + err.message, 'error');
  }
  e.target.value = '';
}

function applyQtDictData(type, rawText) {
  if (!rawText) return;
  const parsed = parseQtDictText(rawText, type);
  qtEngine.lookupIndex = null;
  if (type === 'names') {
    qtEngine.names = parsed;
    qtEngine.loaded.names = parsed.size;
  } else if (type === 'vp') {
    qtEngine.vietPhrase = parsed;
    qtEngine.loaded.vp = parsed.size;
  } else if (type === 'pa') {
    qtEngine.phienAm = parsed;
    qtEngine.loaded.pa = parsed.size;
  } else if (type === 'ln') {
    qtEngine.luatNhan = parsed;
    qtEngine.loaded.ln = parsed.length;
  }
}

async function loadQtDictionariesFromIDB() {
  for (const type of ['names', 'vp', 'pa', 'ln']) {
    const raw = await idbGet('dicts', `qt_${type}`);
    if (raw) applyQtDictData(type, raw);
  }
  updateQtDictStatusUI();
}

async function clearQtDictionaries() {
  for (const type of ['names', 'vp', 'pa', 'ln']) {
    await idbPut('dicts', `qt_${type}`, null);
  }
  qtEngine.names.clear();
  qtEngine.vietPhrase.clear();
  qtEngine.phienAm.clear();
  qtEngine.luatNhan = [];
  qtEngine.lookupIndex = null;
  qtEngine.maxKeyLen = 1;
  qtEngine.loaded = { names: 0, vp: 0, pa: 0, ln: 0 };
  updateQtDictStatusUI();
  showToast('Đã xóa bộ nhớ từ điển QuickTranslator', 'success');
}

function updateQtDictStatusUI() {
  const { names, vp, pa, ln } = qtEngine.loaded;
  $('status-names').textContent = names ? `✅ Đã nạp ${names.toLocaleString()} mục` : 'Chưa nạp';
  $('status-vp').textContent = vp ? `✅ Đã nạp ${vp.toLocaleString()} mục` : 'Chưa nạp';
  $('status-pa').textContent = pa ? `✅ Đã nạp ${pa.toLocaleString()} chữ` : 'Chưa nạp';
  $('status-ln').textContent = ln ? `✅ Đã nạp ${ln.toLocaleString()} luật` : 'Chưa nạp';
  const total = names + vp + pa;
  $('btn-qt-dict').textContent = total > 0 ? `📚 Từ điển QT (${Math.round(total / 1000)}k)` : '📚 Từ điển QT';
}

// ── THUẬT TOÁN DỊCH QUICKTRANSLATOR (LONGEST-MATCH) ────
const CN_PUNCT_MAP = {
  '。': '. ', '，': ', ', '、': ', ', '；': '; ', '：': ': ',
  '？': '? ', '！': '! ', '“': ' "', '”': '" ', '‘': " '", '’': "' ",
  '（': ' (', '）': ') ', '【': ' [', '】': '] ', '《': ' «', '》': '» ',
  '—': ' - ', '…': '...', ' ': ' '
};

const PARTICLES_SET = new Set(['的', '了', '着', '之', '乎', '者', '也', '矣', '焉', '哉']);

function buildPersonalNamesMap() {
  const map = new Map();
  const raw = state.meta.glossary || '';
  for (const line of raw.split('\n')) {
    const eq = line.indexOf('=');
    if (eq > 0) {
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      if (k && v) map.set(k, v);
    }
  }
  return map;
}

// Shared trie: personal Names > Names.txt > VietPhrase.txt.
function buildQtLookupIndex(personalNames = buildPersonalNamesMap()) {
  const root = { children: new Map() };
  let maxLen = 15;
  let entryCount = 0;
  const insert = (key, type, value, maxKeyLength = 30) => {
    if (!key || key.length > maxKeyLength) return;
    let node = root;
    for (let i = 0; i < key.length; i++) {
      const ch = key[i];
      let next = node.children.get(ch);
      if (!next) {
        next = { children: new Map() };
        node.children.set(ch, next);
      }
      node = next;
    }
    node[type] = value;
    maxLen = Math.max(maxLen, key.length);
    entryCount++;
  };
  for (const [key, value] of qtEngine.vietPhrase) insert(key, 'vpValue', value);
  for (const [key, value] of qtEngine.names) insert(key, 'namesValue', value);
  for (const [key, value] of personalNames) insert(key, 'personalValue', value, 120);
  return { root, maxLen, entryCount, personalCount: personalNames.size };
}

function getQtLookupIndex() {
  if (!qtEngine.lookupIndex) qtEngine.lookupIndex = buildQtLookupIndex();
  return qtEngine.lookupIndex;
}

function findQtTrieMatches(text, start, index, limit = index.maxLen) {
  let node = index.root;
  let personal = null, names = null, vietPhrase = null;
  const end = Math.min(text.length, start + limit);
  for (let i = start; i < end; i++) {
    node = node.children.get(text[i]);
    if (!node) break;
    const length = i - start + 1;
    if (node.personalValue !== undefined) personal = { length, value: node.personalValue };
    if (node.namesValue !== undefined) names = { length, value: node.namesValue };
    if (node.vpValue !== undefined) vietPhrase = { length, value: node.vpValue };
  }
  return { personal, names, vietPhrase };
}

function translateWithQuickTranslator(rawText) {
  const mode = $('qt-mode-select').value;
  const dropParticles = $('qt-drop-particles').checked;
  const index = getQtLookupIndex();
  return rawText.split(/\r?\n/).map(line => line.trim() ? translateSingleLineQT(line, mode, dropParticles, index) : '').join('\n');
}

function translateSingleLineQT(line, mode, dropParticles, index) {
  const tokens = [];
  let i = 0;
  const len = line.length;
  while (i < len) {
    const ch = line[i];
    if (CN_PUNCT_MAP[ch]) {
      tokens.push({ text: CN_PUNCT_MAP[ch], isWord: false });
      i++;
      continue;
    }
    if (!/[\u4e00-\u9fa5]/.test(ch)) {
      let nonCn = '';
      while (i < len && !/[\u4e00-\u9fa5]/.test(line[i]) && !CN_PUNCT_MAP[line[i]]) nonCn += line[i++];
      tokens.push({ text: nonCn, isWord: false });
      continue;
    }
    if (mode === 'hanviet') {
      tokens.push({ text: qtEngine.phienAm.get(ch) || ch, isWord: true, at: i, len: 1 });
      i++;
      continue;
    }

    const limit = Math.min(index.maxLen, len - i);
    let matches = findQtTrieMatches(line, i, index, limit);
    if (!matches.personal) {
      for (let offset = 1; offset < limit; offset++) {
        if (findQtTrieMatches(line, i + offset, index, index.maxLen).personal) {
          matches = findQtTrieMatches(line, i, index, offset);
          break;
        }
      }
    }

    let chosen = null;
    if (matches.personal) chosen = { ...matches.personal, type: 'personal' };
    else if (matches.names && (!matches.vietPhrase || matches.names.length >= matches.vietPhrase.length)) chosen = { ...matches.names, type: 'names' };
    else if (matches.vietPhrase) chosen = { ...matches.vietPhrase, type: 'vp' };

    if (chosen) {
      const key = line.slice(i, i + chosen.length);
      if (chosen.type === 'vp' && chosen.length === 1 && dropParticles && PARTICLES_SET.has(key)) {
        i++;
        continue;
      }
      let value = chosen.value;
      if (chosen.type !== 'personal') {
        value = mode === 'vietphrase_all' && chosen.type === 'vp' && value.includes('/')
          ? '[' + value + ']'
          : value.split('/')[0];
      }
      tokens.push({ text: value, isWord: true, at: i, len: chosen.length });
      i += chosen.length;
      continue;
    }
    if (dropParticles && PARTICLES_SET.has(ch)) {
      i++;
      continue;
    }
    tokens.push({ text: qtEngine.phienAm.get(ch) || ch, isWord: true, at: i, len: 1 });
    i++;
  }

  lastTokens = tokens;
  let result = '';
  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k];
    const prev = k > 0 ? tokens[k - 1] : null;
    if (prev && cur.isWord && (prev.isWord || /[,.;:!?)\]»"']$/.test(prev.text.trim()))) result += ' ';
    result += cur.text;
  }
  for (const rule of qtEngine.luatNhan) result = result.replace(rule.regex, rule.replaced);
  return formatVietnameseCase(result);
}

function benchmarkQtTranslation() {
  if (!qtEngine.loaded.names && !qtEngine.loaded.vp && !state.meta.glossary) {
    showToast('Hãy nạp Names.txt hoặc VietPhrase.txt trước khi benchmark.', 'error');
    return;
  }
  const output = $('qt-benchmark-result');
  output.textContent = 'Đang đo...';
  const buildStart = performance.now();
  qtEngine.lookupIndex = null;
  const index = getQtLookupIndex();
  const buildMs = performance.now() - buildStart;
  const keys = [...qtEngine.names.keys(), ...qtEngine.vietPhrase.keys()];
  const seed = keys.length ? keys.slice(0, 120).join('，') : '修仙世界主角朋友師父';
  const repeatTo = target => {
    let value = '';
    while (value.length < target) value += seed;
    return value.slice(0, target);
  };
  const matchHeavy = keys.length ? keys.slice(0, 300).join('') : '修仙世界主角朋友師父';
  const workloads = [
    { label: 'Truyện ngắn', text: repeatTo(1200) },
    { label: 'Truyện dài', text: repeatTo(30000) },
    { label: 'Tra cứu dày (nhiều key từ điển)', text: repeatTo(30000) + matchHeavy.slice(0, 10000) }
  ];
  const results = workloads.map(item => {
    const start = performance.now();
    const translated = translateWithQuickTranslator(item.text);
    const elapsed = Math.max(0.01, performance.now() - start);
    return item.label + ': ' + elapsed.toFixed(2) + ' ms | ' +
      item.text.length.toLocaleString() + ' ký tự | ' +
      Math.round(item.text.length / (elapsed / 1000)).toLocaleString() + ' ký tự/giây';
  });
  output.textContent = 'Chỉ mục: ' + index.entryCount.toLocaleString() +
    ' mục | Names cá nhân: ' + index.personalCount.toLocaleString() +
    '\nDựng Trie: ' + buildMs.toFixed(2) + ' ms\n\n' + results.join('\n');
}

function formatVietnameseCase(str) {
  let clean = str
    .replace(/\s+([,.;:!?)\]»])/g, '$1') // Xóa khoảng trắng thừa trước dấu câu
    .replace(/([([«])\s+/g, '$1')       // Xóa khoảng trắng thừa sau dấu mở ngoặc
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Viết hoa chữ cái đầu dòng và sau dấu . ! ? "
  clean = clean.replace(/(^|[.!?]\s+|["“«]\s*)([a-zàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ])/g,
    (m, p1, p2) => p1 + p2.toUpperCase()
  );

  return clean;
}

// ── HANDLE TRANSLATE BUTTON ───────────────────────────
function handleTranslate() {
  const text = sourceContent.value.trim();
  if (!text) {
    showToast('Vui lòng nhập văn bản tiếng Trung cần dịch!', 'error');
    return;
  }

  if (!state.currentId) { openNewModal(); return; }

  const totalDict = qtEngine.loaded.names + qtEngine.loaded.vp + qtEngine.loaded.pa;
  if (totalDict === 0 && !state.meta.glossary) {
    showToast('⚠️ Bạn chưa nạp từ điển QT! Hãy bấm nút "📚 Từ điển QT" ở góc trên để nạp file VietPhrase / Names.', 'error');
    return;
  }

  setTranslating(true);
  setTimeout(() => {
    try {
      const translated = translateWithQuickTranslator(text);
      renderTranslation(translated);
      updateTransStats(translated);
      if (state.currentId && saveDirHandle) saveCurrentStory({ silent: true });
      showToast('Đã dịch xong bằng QuickTranslator! ⚡', 'success');
    } catch (err) {
      console.error(err);
      showToast('Lỗi khi dịch: ' + err.message, 'error');
    }
    setTranslating(false);
  }, 10);
}

function setTranslating(on) {
  translateLabel.classList.toggle('hidden', on);
  translateSpinner.classList.toggle('hidden', !on);
  btnTranslate.disabled = on;
}

// ── FOLDER ACCESS (FILE SYSTEM ACCESS API) ────────────
async function restoreSavedFolderHandle() {
  if (!('showDirectoryPicker' in window)) {
    showToast('Trình duyệt không hỗ trợ mở thư mục trực tiếp. Hãy dùng Chrome hoặc Edge!', 'error');
    return;
  }
  const savedHandle = await idbGet('handles', 'saveDir');
  if (!savedHandle) return;

  saveDirHandle = savedHandle;
  const perm = await saveDirHandle.queryPermission({ mode: 'readwrite' });
  if (perm === 'granted') {
    onFolderConnected();
    await loadStoriesFromFolder();
  } else {
    btnOpenFolder.textContent = `🔄 Mở lại thư mục: ${saveDirHandle.name}`;
    storyList.innerHTML = `<div class="story-list__empty">Bấm nút <strong>"Mở lại thư mục: ${escapeHtml(saveDirHandle.name)}"</strong> ở trên để tải truyện</div>`;
  }
}

async function pickOrReconnectFolder() {
  if (!('showDirectoryPicker' in window)) {
    showToast('Trình duyệt không hỗ trợ! Hãy dùng Chrome hoặc Edge.', 'error');
    return;
  }
  try {
    if (saveDirHandle) {
      const perm = await saveDirHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        const req = await saveDirHandle.requestPermission({ mode: 'readwrite' });
        if (req === 'granted') {
          onFolderConnected();
          await loadStoriesFromFolder();
          showToast(`Đã tải truyện từ "${saveDirHandle.name}"! 📂`, 'success');
          return;
        }
      }
    }

    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    saveDirHandle = dirHandle;
    await idbPut('handles', 'saveDir', saveDirHandle);
    onFolderConnected();
    await loadStoriesFromFolder();
    showToast(`Đã kết nối thư mục "${saveDirHandle.name}"! 📂`, 'success');
  } catch (err) {
    if (err.name !== 'AbortError') {
      showToast('Không thể mở thư mục: ' + err.message, 'error');
    }
  }
}

function onFolderConnected() {
  btnOpenFolder.textContent = `📁 Đang dùng: ${saveDirHandle.name}`;
  btnOpenFolder.classList.remove('btn-accent');
  btnOpenFolder.classList.add('btn-ghost');
  btnOpenFolder.title = 'Click để đổi sang thư mục khác';
}

async function loadStoriesFromFolder() {
  if (!saveDirHandle) return;
  const loaded = [];
  let loadedMeta = {};
  const draft = state.stories.find(s => s.id === state.currentId && s.draft);

  try {
    for await (const entry of saveDirHandle.values()) {
      if (entry.kind === 'file' && entry.name.endsWith('.json')) {
        const file = await entry.getFile();
        const text = await file.text();
        try {
          const data = JSON.parse(text);
          if (entry.name === '_meta.json') {
            loadedMeta = data;
          } else {
            if (!data.id) data.id = entry.name.replace(/\.json$/i, '');
            if (!data.title) data.title = data.id;
            if (!data.date && data.exported) data.date = data.exported;
            loaded.push(data);
          }
        } catch (e) {
          console.warn('Lỗi đọc file JSON:', entry.name, e);
        }
      }
    }
  } catch (err) {
    showToast('Lỗi đọc thư mục save: ' + err.message, 'error');
    return;
  }

  loaded.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  state.stories = loaded;
  state.meta = { groups: [], order: [], storyGroup: {}, glossary: '', autoNext: false, ...loadedMeta };
  normalizeMeta();
  $('auto-next').checked = !!state.meta.autoNext;
  autoGroup();
  renderSidebar();
  if (draft) { delete draft.draft; await saveCurrentStory({ silent: true }); }
}

async function writeJsonToFolder(filename, data) {
  if (!saveDirHandle) throw new Error('Bạn chưa bấm "Chọn thư mục save"!');
  const perm = await saveDirHandle.queryPermission({ mode: 'readwrite' });
  if (perm !== 'granted') {
    const req = await saveDirHandle.requestPermission({ mode: 'readwrite' });
    if (req !== 'granted') throw new Error('Chưa cấp quyền ghi vào thư mục save');
  }
  const fileHandle = await saveDirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(JSON.stringify(data, null, 2));
  await writable.close();
}

async function deleteFileFromFolder(filename) {
  if (!saveDirHandle) throw new Error('Chưa kết nối thư mục save!');
  try {
    await saveDirHandle.removeEntry(filename);
  } catch (err) {
    if (err.name !== 'NotFoundError') throw err;
  }
}

// ── SOURCE INPUT STATS ────────────────────────────────
function onSourceInput() {
  const chars = sourceContent.value.length;
  srcCharCount.textContent = chars.toLocaleString() + ' ký tự';
}

function renderTranslation(text) {
  const paras = text.split(/\n+/).filter(p => p.trim());
  if (!paras.length) { translatedDisplay.innerHTML = ''; state.ttsParas = []; updateTTSProgress(); return; }

  translatedDisplay.innerHTML = paras.map((p, i) =>
    `<div class="para-block" data-index="${i}" title="Click để nghe từ đoạn này">${escapeHtml(p)}</div>`
  ).join('');

  translatedDisplay.querySelectorAll('.para-block').forEach(el => {
    el.addEventListener('click', () => {
      if (String(getSelection())) return; // đang bôi đen thì không phát
      state.ttsIndex = parseInt(el.dataset.index);
      speakCurrentPara();
    });
  });

  state.ttsParas = paras;
  state.ttsIndex = 0;
  updateTTSProgress();
}

function updateTransStats(text) {
  const chars = text.length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const mins = Math.ceil(words / 150);
  transCharCount.textContent = chars.toLocaleString() + ' ký tự';
  transReadTime.textContent = `~${mins} phút đọc`;
}

// ── EDIT MODE ─────────────────────────────────────────
function toggleEditMode() {
  state.editMode = !state.editMode;
  if (state.editMode) {
    translatedEdit.value = state.ttsParas.join('\n\n');
    translatedDisplay.classList.add('hidden');
    translatedEdit.classList.remove('hidden');
    $('btn-edit-translation').textContent = '✅ Xong';
  } else {
    const newText = translatedEdit.value;
    renderTranslation(newText);
    updateTransStats(newText);
    markDirty();
    translatedDisplay.classList.remove('hidden');
    translatedEdit.classList.add('hidden');
    $('btn-edit-translation').textContent = '✏️ Sửa';
  }
}

// ── COPY & PASTE ──────────────────────────────────────
async function copyTranslation() {
  const text = state.ttsParas.join('\n\n');
  if (!text) { showToast('Không có nội dung để copy', 'error'); return; }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Đã copy bản dịch! 📋', 'success');
  } catch { showToast('Không thể copy', 'error'); }
}

async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText();
    sourceContent.value = text;
    onSourceInput();
    markDirty();
    updateUI();
    showToast('Đã dán nội dung!', 'success');
  } catch { showToast('Không thể dán — thử Ctrl+V trực tiếp', 'error'); }
}

// ── TTS ───────────────────────────────────────────────
// ── BROWSER TTS SETTINGS ─────────────────────────────
const TTS_SETTINGS_KEY = 'pixiv_reader_tts_settings_v2';

function loadTTSSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(TTS_SETTINGS_KEY) || '{}') || {}; } catch (_) {}
  if (saved.rate != null) speedRange.value = String(Math.min(5, Math.max(0.5, Number(saved.rate) || 1)));
  if (saved.volume != null) volRange.value = String(Math.min(1, Math.max(0, Number(saved.volume))));
  if (saved.pitch != null) pitchRange.value = String(Math.min(2, Math.max(0.5, Number(saved.pitch) || 1)));
  speedLabel.textContent = parseFloat(speedRange.value).toFixed(1) + '×';
  volLabel.textContent = Math.round(Number(volRange.value) * 100) + '%';
  pitchLabel.textContent = parseFloat(pitchRange.value).toFixed(1);
}
function saveTTSSettings() {
  const opt = voiceSelect.options[voiceSelect.selectedIndex];
  try { localStorage.setItem(TTS_SETTINGS_KEY, JSON.stringify({
    voiceURI: opt?.dataset.voiceURI || '',
    rate: Number(speedRange.value), volume: Number(volRange.value), pitch: Number(pitchRange.value)
  })); } catch (_) {}
}
function splitTTSChunks(text, maxLength = 220) {
  const parts = String(text || '').match(/[^。！？.!?；;]+[。！？.!?；;]*|[。！？.!?；;]+/g) || [String(text || '')];
  const chunks = [];
  let current = '';
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (current && current.length + part.length + 1 > maxLength) { chunks.push(current); current = ''; }
    if (part.length > maxLength) {
      if (current) { chunks.push(current); current = ''; }
      for (let i = 0; i < part.length; i += maxLength) chunks.push(part.slice(i, i + maxLength));
    } else current += (current ? ' ' : '') + part;
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [String(text || '')];
}

function initVoices() {
  const populate = () => {
    const voices = speechSynthesis.getVoices();
    let preferred = '';
    try { preferred = JSON.parse(localStorage.getItem(TTS_SETTINGS_KEY) || '{}').voiceURI || ''; } catch (_) {}
    const selected = voiceSelect.options[voiceSelect.selectedIndex]?.dataset.voiceURI || preferred;
    const sorted = [...voices.filter(v => v.lang.toLowerCase().startsWith('vi')), ...voices.filter(v => !v.lang.toLowerCase().startsWith('vi'))];
    voiceSelect.innerHTML = '';
    if (!sorted.length) {
      voiceSelect.add(new Option('Trình duyệt mặc định (chưa tải giọng)', ''));
      voiceSelect.disabled = true;
      return;
    }
    voiceSelect.disabled = false;
    sorted.forEach((voice, i) => {
      const opt = new Option(`${voice.lang.toLowerCase().startsWith('vi') ? '🇻🇳 ' : ''}${voice.name} (${voice.lang})`, String(i));
      opt.dataset.voiceURI = voice.voiceURI || voice.name;
      opt.dataset.voiceIndex = String(voices.indexOf(voice));
      voiceSelect.add(opt);
    });
    const match = sorted.findIndex(v => (v.voiceURI || v.name) === selected);
    const vi = sorted.findIndex(v => v.lang.toLowerCase().startsWith('vi'));
    voiceSelect.selectedIndex = match >= 0 ? match : (vi >= 0 ? vi : 0);
    saveTTSSettings();
  };
  populate();
  if ('onvoiceschanged' in speechSynthesis) speechSynthesis.onvoiceschanged = populate;
}

function getSelectedVoice() {
  const opt = voiceSelect.options[voiceSelect.selectedIndex];
  if (!opt || opt.dataset.voiceIndex === undefined) return null;
  const index = Number.parseInt(opt.dataset.voiceIndex, 10);
  return Number.isInteger(index) ? speechSynthesis.getVoices()[index] || null : null;
}

function startTTSFromTranslation() {
  if (!state.ttsParas.length) { showToast('Chưa có bản dịch để nghe!', 'error'); return; }
  state.ttsRunId++;
  speechSynthesis.cancel();
  state.ttsIndex = 0;
  state.ttsChunks = splitTTSChunks(state.ttsParas[0]);
  state.ttsChunkIndex = 0;
  speakCurrentTTSChunk();
}

function speakCurrentPara() {
  if (state.ttsIndex >= state.ttsParas.length) { stopTTS(); return; }
  state.ttsChunks = splitTTSChunks(state.ttsParas[state.ttsIndex]);
  state.ttsChunkIndex = 0;
  speakCurrentTTSChunk();
}

function speakCurrentTTSChunk() {
  if (state.ttsIndex >= state.ttsParas.length) { stopTTS(); return; }
  if (state.ttsChunkIndex >= state.ttsChunks.length) {
    state.ttsIndex++;
    if (state.ttsIndex < state.ttsParas.length) {
      state.ttsChunks = splitTTSChunks(state.ttsParas[state.ttsIndex]);
      state.ttsChunkIndex = 0;
      rememberPos(state.ttsIndex);
      updateTTSProgress();
      speakCurrentTTSChunk();
    } else {
      rememberPos(0);
      if (!playNextStory()) stopTTS();
    }
    return;
  }
  const runId = ++state.ttsRunId;
  clearTimeout(state.ttsStartGuard);
  speechSynthesis.cancel();
  const voice = getSelectedVoice();
  const utterance = new SpeechSynthesisUtterance(state.ttsChunks[state.ttsChunkIndex]);
  if (voice) utterance.voice = voice;
  utterance.rate = Number(speedRange.value);
  utterance.volume = Number(volRange.value);
  utterance.pitch = Number(pitchRange.value);
  utterance.lang = voice?.lang || 'vi-VN';
  let started = false;
  utterance.onstart = () => {
    if (runId !== state.ttsRunId) return;
    started = true;
    state.ttsPlaying = true;
    state.ttsStatus = 'playing';
    playIcon.textContent = '⏸';
    ttsWaveform.classList.add('playing');
    highlightPara(state.ttsIndex);
    updateTTSProgress();
    rememberPos(state.ttsIndex);
  };
  utterance.onend = () => {
    if (runId !== state.ttsRunId) return;
    state.ttsChunkIndex++;
    speakCurrentTTSChunk();
  };
  utterance.onerror = event => {
    if (runId !== state.ttsRunId || ['canceled', 'interrupted'].includes(event.error)) return;
    state.ttsPlaying = false;
    state.ttsStatus = 'error';
    playIcon.textContent = '▶';
    ttsWaveform.classList.remove('playing');
    showToast('Lỗi giọng đọc: ' + (event.error || 'không xác định') + '. Thử chọn giọng khác nhé.', 'error');
  };
  state.ttsUtterance = utterance;
  state.ttsPlaying = true;
  state.ttsStatus = 'starting';
  speechSynthesis.speak(utterance);
  state.ttsStartGuard = setTimeout(() => {
    if (runId === state.ttsRunId && !started && !speechSynthesis.speaking) {
      state.ttsPlaying = false;
      state.ttsStatus = 'error';
      playIcon.textContent = '▶';
      ttsWaveform.classList.remove('playing');
      showToast('Trình duyệt chưa khởi động được giọng đọc. Hãy thử giọng khác.', 'error');
    }
  }, 2500);
}
function restartCurrentTTSChunk() {
  if (!state.ttsPlaying) return;
  state.ttsRunId++;
  speechSynthesis.cancel();
  speakCurrentTTSChunk();
}

function toggleTTSPlayPause() {
  if (!state.ttsParas.length) { showToast('Chưa có bản dịch để nghe!', 'error'); return; }
  if (state.ttsPlaying) {
    speechSynthesis.pause();
    state.ttsPlaying = false;
    state.ttsStatus = 'paused';
    playIcon.textContent = '▶';
    ttsWaveform.classList.remove('playing');
  } else if (speechSynthesis.paused && state.ttsStatus === 'paused') {
    speechSynthesis.resume();
    state.ttsPlaying = true;
    state.ttsStatus = 'playing';
    playIcon.textContent = '⏸';
    ttsWaveform.classList.add('playing');
  } else {
    if (!state.ttsChunks.length || state.ttsChunkIndex >= state.ttsChunks.length) speakCurrentPara();
    else speakCurrentTTSChunk();
  }
}

function stopTTS() {
  state.ttsRunId++;
  clearTimeout(state.ttsStartGuard);
  speechSynthesis.cancel();
  state.ttsPlaying = false;
  state.ttsStatus = 'idle';
  state.ttsChunks = [];
  state.ttsChunkIndex = 0;
  playIcon.textContent = '▶';
  ttsWaveform.classList.remove('playing');
  clearParaHighlight();
  updateTTSProgress();
}

function moveTTSPara(delta) {
  const next = state.ttsIndex + delta;
  if (next < 0 || next >= state.ttsParas.length) return;
  const wasPlaying = state.ttsPlaying || speechSynthesis.speaking;
  state.ttsRunId++;
  clearTimeout(state.ttsStartGuard);
  speechSynthesis.cancel();
  state.ttsIndex = next;
  state.ttsChunks = splitTTSChunks(state.ttsParas[next]);
  state.ttsChunkIndex = 0;
  updateTTSProgress();
  if (wasPlaying) speakCurrentTTSChunk();
  else highlightPara(next);
}

function highlightPara(index) {
  document.querySelectorAll('.para-block').forEach((el, i) => {
    el.classList.toggle('reading-active', i === index);
  });
  const active = document.querySelector('.para-block.reading-active');
  if (active) active.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function clearParaHighlight() {
  document.querySelectorAll('.para-block').forEach(el => el.classList.remove('reading-active'));
}

function updateTTSProgress() {
  const total = state.ttsParas.length;
  const cur = total ? Math.min(state.ttsIndex + 1, total) : 0;
  ttsParaLabel.textContent = `Đoạn ${cur} / ${total}`;
  ttsFill.style.width = total ? `${Math.min(100, state.ttsIndex / total * 100)}%` : '0%';
}

// ── META & SAVE LOGIC ─────────────────────────────────
function normalizeMeta() {
  const m = state.meta, ids = new Set(state.stories.map(s => s.id));
  m.order = m.order.filter(id => ids.has(id));
  const known = new Set(m.order);
  m.order = [...state.stories.filter(s => !known.has(s.id)).map(s => s.id), ...m.order];
  const gids = new Set(m.groups.map(g => g.id));
  for (const id in m.storyGroup) if (!ids.has(id) || !gids.has(m.storyGroup[id])) delete m.storyGroup[id];
}

let metaTimer;
function saveMeta() {
  clearTimeout(metaTimer);
  metaTimer = setTimeout(() => {
    if (!saveDirHandle) return;
    writeJsonToFolder('_meta.json', state.meta).catch(e => showToast('Không lưu được bố cục: ' + e.message, 'error'));
  }, 300);
}

function markDirty() {
  state.dirty = true;
  clearTimeout(state.autoTimer);
  if (state.currentId && saveDirHandle) {
    state.autoTimer = setTimeout(() => saveCurrentStory({ silent: true }), 1500);
  }
}

function flushDirty() {
  clearTimeout(state.autoTimer);
  if (state.dirty && state.currentId && saveDirHandle) saveCurrentStory({ silent: true });
}

function leaveEditMode() { if (state.editMode) toggleEditMode(); }
function getTranslatedText() {
  return state.editMode ? translatedEdit.value : state.ttsParas.join('\n\n');
}

async function saveCurrentStory({ silent = false } = {}) {
  if (!storyTitleInput.value.trim() && !state.currentId) {
    if (!silent) openNewModal();
    return;
  }

  const title = storyTitleInput.value.trim() || 'Truyện chưa đặt tên';
  const author = storyAuthorInput.value.trim();
  const source = sourceContent.value;
  const translated = getTranslatedText();

  if (!source && !translated && !state.currentId) { if (!silent) showToast('Không có nội dung để lưu!', 'error'); return; }

  const date = new Date().toISOString();
  let id = state.currentId, story;
  const idx = id ? state.stories.findIndex(s => s.id === id) : -1;
  if (idx !== -1) {
    story = { ...state.stories[idx], title, author, source, translated, date };
    state.stories[idx] = story;
  } else {
    if (!id) { id = Date.now().toString(); state.currentId = id; }
    story = { id, title, author, source, translated, date };
    state.stories.unshift(story);
    state.meta.order.unshift(id);
    saveMeta();
  }

  if (!saveDirHandle) {
    renderSidebar();
    if (!silent) showToast('Chưa lưu ra máy. Hãy chọn thư mục save.', 'error');
    return;
  }
  state.dirty = false;
  try {
    await writeJsonToFolder(`${story.id}.json`, story);
    if (!silent) showToast(`Đã lưu vào thư mục ${saveDirHandle.name} 💾`, 'success');
  } catch (e) {
    state.dirty = true;
    showToast('Lưu thất bại: ' + e.message, 'error');
  }
  renderSidebar();
}

// ── LIBRARY: nhóm, kéo thả, tìm kiếm ──────────────────
function orderedStories() {
  const map = new Map(state.stories.map(s => [s.id, s]));
  return state.meta.order.map(id => map.get(id)).filter(Boolean);
}

function flatQueue() {
  const all = orderedStories(), sg = state.meta.storyGroup;
  return [...state.meta.groups.flatMap(g => all.filter(s => sg[s.id] === g.id)), ...all.filter(s => !sg[s.id])];
}

function storyItemHtml(s, draggable) {
  const id = escapeHtml(s.id);
  return `
    <div class="story-item ${s.id === state.currentId ? 'active' : ''}" data-id="${id}" draggable="${draggable}">
      <span class="story-item__grip" title="Kéo để di chuyển">⋮⋮</span>
      <div class="story-item__info">
        <div class="story-item__title">${escapeHtml(s.title)}</div>
        <div class="story-item__meta">${s.author ? escapeHtml(s.author) + ' · ' : ''}${formatDate(s.date)}</div>
      </div>
      <div class="story-item__tools">
        <button data-act="up" title="Lên">▲</button>
        <button data-act="down" title="Xuống">▼</button>
        <button data-act="del" class="del" title="Xoá">✕</button>
      </div>
    </div>`;
}

function renderSidebar() {
  const m = state.meta, all = orderedStories(), sg = m.storyGroup;
  if (!all.length && !m.groups.length) {
    storyList.innerHTML = saveDirHandle
      ? '<div class="story-list__empty">Thư mục trống, chưa có truyện nào</div>'
      : '<div class="story-list__empty">Hãy bấm "Chọn thư mục save" ở trên để tải truyện</div>';
    return;
  }
  const q = state.query.trim().toLowerCase();
  let html = '';
  if (q) {
    const hits = flatQueue().filter(s => (s.title + ' ' + (s.author || '')).toLowerCase().includes(q));
    html = hits.length ? hits.map(s => storyItemHtml(s, false)).join('') : '<div class="story-list__empty">Không tìm thấy</div>';
  } else {
    for (const g of m.groups) {
      const items = all.filter(s => sg[s.id] === g.id);
      html += `
        <div class="group">
          <div class="group__head" data-gid="${g.id}">
            <span class="group__caret">${g.collapsed ? '▸' : '▾'}</span>
            <span class="group__name" title="Nhấp đúp để đổi tên">${escapeHtml(g.name)}</span>
            <span class="group__count">${items.length}</span>
            <button class="group__del" data-gdel="${g.id}" title="Xoá nhóm">✕</button>
          </div>
          ${g.collapsed ? '' : items.map(s => storyItemHtml(s, true)).join('') || '<div class="group__empty">Kéo truyện vào đây</div>'}
        </div>`;
    }
    const loose = all.filter(s => !sg[s.id]);
    const looseHtml = loose.map(s => storyItemHtml(s, true)).join('');
    html += m.groups.length
      ? `<div class="group"><div class="group__head" data-gid=""><span class="group__caret">▾</span><span class="group__name">Chưa phân nhóm</span><span class="group__count">${loose.length}</span></div>${looseHtml}</div>`
      : looseHtml;
  }
  storyList.innerHTML = html;
}

function placeStory(id, targetId, pos, gid) {
  const m = state.meta;
  m.order = m.order.filter(x => x !== id);
  if (targetId) {
    const t = m.order.indexOf(targetId);
    m.order.splice(pos === 'before' ? t : t + 1, 0, id);
  } else m.order.push(id);
  if (gid) m.storyGroup[id] = gid; else delete m.storyGroup[id];
  saveMeta();
  renderSidebar();
}

function moveStep(id, dir) {
  const sg = state.meta.storyGroup, g = sg[id] || '';
  const sib = orderedStories().filter(s => (sg[s.id] || '') === g).map(s => s.id);
  const i = sib.indexOf(id), j = i + dir;
  if (j < 0 || j >= sib.length) return;
  placeStory(id, sib[j], dir < 0 ? 'before' : 'after', g);
}

function newGroup() {
  const name = prompt('Tên nhóm mới:');
  if (!name || !name.trim()) return;
  state.meta.groups.push({ id: 'g' + Date.now().toString(36), name: name.trim().slice(0, 40), collapsed: false });
  saveMeta(); renderSidebar();
}

function renameGroup(gid) {
  const g = state.meta.groups.find(x => x.id === gid);
  if (!g) return;
  const name = prompt('Đổi tên nhóm:', g.name);
  if (!name || !name.trim()) return;
  g.name = name.trim().slice(0, 40);
  saveMeta(); renderSidebar();
}

function confirmDeleteGroup(gid) {
  const g = state.meta.groups.find(x => x.id === gid);
  if (!g) return;
  $('modal-title').textContent = '🗑️ Xoá nhóm';
  $('modal-body').textContent = `Xoá nhóm "${g.name}"? Truyện trong nhóm vẫn được giữ lại.`;
  $('modal-overlay').classList.remove('hidden');
  $('modal-ok').onclick = () => {
    state.meta.groups = state.meta.groups.filter(x => x.id !== gid);
    for (const id in state.meta.storyGroup) if (state.meta.storyGroup[id] === gid) delete state.meta.storyGroup[id];
    saveMeta(); renderSidebar(); closeModal();
  };
}

function clearDropMarks() {
  storyList.querySelectorAll('.drop-before,.drop-after,.drop-into').forEach(el => el.classList.remove('drop-before', 'drop-after', 'drop-into'));
}

function bindLibrary() {
  $('btn-new-group').addEventListener('click', newGroup);
  $('story-search').addEventListener('input', e => { state.query = e.target.value; renderSidebar(); });
  $('auto-next').addEventListener('change', e => { state.meta.autoNext = e.target.checked; saveMeta(); });

  storyList.addEventListener('click', e => {
    const item = e.target.closest('.story-item');
    const act = e.target.closest('[data-act]');
    if (act && item) {
      if (act.dataset.act === 'del') confirmDelete(item.dataset.id);
      else moveStep(item.dataset.id, act.dataset.act === 'up' ? -1 : 1);
      return;
    }
    const gdel = e.target.closest('[data-gdel]');
    if (gdel) { confirmDeleteGroup(gdel.dataset.gdel); return; }
    const head = e.target.closest('.group__head');
    if (head && head.dataset.gid) {
      const g = state.meta.groups.find(x => x.id === head.dataset.gid);
      if (g) { g.collapsed = !g.collapsed; saveMeta(); renderSidebar(); }
      return;
    }
    if (item) loadStory(item.dataset.id);
  });
  storyList.addEventListener('dblclick', e => {
    const head = e.target.closest('.group__head');
    if (head && head.dataset.gid) renameGroup(head.dataset.gid);
  });

  storyList.addEventListener('dragstart', e => {
    const it = e.target.closest('.story-item');
    if (!it) return;
    state.dragId = it.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', state.dragId);
    it.classList.add('dragging');
  });
  document.addEventListener('dragend', () => {
    state.dragId = null; clearDropMarks();
    storyList.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
  });
  storyList.addEventListener('dragover', e => {
    if (!state.dragId) return;
    const it = e.target.closest('.story-item'), head = e.target.closest('.group__head');
    if (!it && !head) return;
    e.preventDefault(); clearDropMarks();
    if (it) {
      if (it.dataset.id === state.dragId) return;
      const r = it.getBoundingClientRect();
      it.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
    } else head.classList.add('drop-into');
  });
  storyList.addEventListener('drop', e => {
    const id = state.dragId;
    if (!id) return;
    e.preventDefault();
    const it = e.target.closest('.story-item'), head = e.target.closest('.group__head');
    state.dragId = null;
    if (it) {
      if (it.dataset.id === id) return clearDropMarks();
      const r = it.getBoundingClientRect(), tid = it.dataset.id;
      placeStory(id, tid, e.clientY < r.top + r.height / 2 ? 'before' : 'after', state.meta.storyGroup[tid] || '');
    } else if (head) placeStory(id, null, null, head.dataset.gid);
  });

  [storyTitleInput, storyAuthorInput, sourceContent, translatedEdit].forEach(el => el.addEventListener('input', markDirty));
}

function playNextStory() {
  if (!state.meta.autoNext) return false;
  const q = flatQueue(), i = q.findIndex(s => s.id === state.currentId);
  const next = i < 0 ? null : q.slice(i + 1).find(s => s.translated);
  if (!next) return false;
  loadStory(next.id, { silent: true });
  startTTSFromTranslation();
  return true;
}

function loadStory(id, { silent = false } = {}) {
  const story = state.stories.find(s => s.id === id);
  if (!story) return;
  leaveEditMode();
  flushDirty();
  state.currentId = id;
  state.dirty = false;

  storyTitleInput.value = story.title;
  storyAuthorInput.value = story.author || '';
  sourceContent.value = story.source || '';
  onSourceInput();

  if (story.translated) {
    renderTranslation(story.translated);
    updateTransStats(story.translated);
  } else {
    translatedDisplay.innerHTML = `<div class="trans-placeholder"><div class="trans-placeholder__icon">⚡</div><p>Nhấn <strong>Dịch QuickTranslator</strong> để dịch truyện này</p></div>`;
    state.ttsParas = [];
  }

  restorePos(story);
  renderSidebar();
  const active = storyList.querySelector('.story-item.active');
  if (active) active.scrollIntoView({ block: 'nearest' });
  if (!silent) showToast(`Đã mở: ${story.title}`, 'success');
}

function resetEditor() {
  leaveEditMode();
  flushDirty();
  state.currentId = null;
  state.dirty = false;
  state.ttsParas = [];
  stopTTS();
  storyTitleInput.value = '';
  storyAuthorInput.value = '';
  sourceContent.value = '';
  onSourceInput();
  translatedDisplay.innerHTML = `
    <div class="trans-placeholder">
      <div class="trans-placeholder__icon">⚡</div>
      <p>QuickTranslator Mod (ngoctay@tangthuvien.vn)</p>
      <p class="trans-placeholder__hint">Dán nội dung tiếng Trung và nhấn <strong>Dịch QuickTranslator</strong></p>
    </div>`;
  transCharCount.textContent = '0 ký tự';
  transReadTime.textContent = '~0 phút đọc';
  updateTTSProgress();
  renderSidebar();
}

function confirmDelete(id) {
  const story = state.stories.find(s => s.id === id);
  if (!story) return;
  $('modal-title').textContent = '🗑️ Xoá truyện';
  $('modal-body').textContent = `Xoá "${story.title}"? File trong thư mục save cũng bị xoá, không thể hoàn tác.`;
  $('modal-overlay').classList.remove('hidden');
  $('modal-ok').onclick = () => { deleteStory(id); closeModal(); };
}

async function deleteStory(id) {
  if (state.currentId === id) { clearTimeout(state.autoTimer); state.dirty = false; }
  try {
    await deleteFileFromFolder(`${id}.json`);
  } catch (e) {
    showToast('Không xoá được file: ' + e.message, 'error');
    return;
  }
  state.stories = state.stories.filter(s => s.id !== id);
  state.meta.order = state.meta.order.filter(x => x !== id);
  delete state.meta.storyGroup[id];
  saveMeta();
  if (state.currentId === id) { state.currentId = null; resetEditor(); }
  renderSidebar();
  showToast('Đã xoá truyện', 'success');
}

function confirmClear() {
  $('modal-title').textContent = 'Đóng truyện';
  $('modal-body').textContent = 'Đóng truyện này? Truyện đã lưu vẫn còn trong thư viện.';
  $('modal-overlay').classList.remove('hidden');
  $('modal-ok').onclick = () => { resetEditor(); closeModal(); };
}

function closeModal() {
  $('modal-overlay').classList.add('hidden');
  $('modal-ok').className = 'btn btn-danger';
  $('modal-ok').textContent = 'Xác nhận';
  $('modal-cancel').textContent = 'Huỷ';
}

// ── DOWNLOAD ──────────────────────────────────────────
function downloadFile(type) {
  const title = storyTitleInput.value.trim() || 'truyen-pixiv';
  const author = storyAuthorInput.value.trim();
  const source = sourceContent.value;
  const translated = state.ttsParas.join('\n\n');

  if (!source && !translated) { showToast('Không có nội dung để tải!', 'error'); return; }

  let content, mime, ext;

  if (type === 'txt') {
    content = [
      `=== ${title} ===`,
      author ? `Tác giả: ${author}` : '',
      `Ngày lưu: ${new Date().toLocaleDateString('vi-VN')}`,
      '',
      '── BẢN DỊCH TIẾNG VIỆT ──',
      '',
      translated || '(Chưa có bản dịch)',
      '',
      '── NỘI DUNG GỐC ──',
      '',
      source || '(Không có nội dung gốc)',
    ].filter(l => l !== undefined).join('\n');
    mime = 'text/plain;charset=utf-8';
    ext = 'txt';
  } else {
    content = JSON.stringify({ title, author, source, translated, exported: new Date().toISOString() }, null, 2);
    mime = 'application/json';
    ext = 'json';
  }

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[^a-z0-9]/gi, '_')}.${ext}`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Đã tải file .${ext}! ⬇️`, 'success');
}

// ── PERSONAL NAMES MODAL ──────────────────────────────
function openGlossaryModal() {
  $('glossary-rules').value = state.meta.glossary || '';
  $('glossary-modal').classList.remove('hidden');
}

function closeGlossaryModal() {
  $('glossary-modal').classList.add('hidden');
}

function saveGlossaryRules() {
  state.meta.glossary = $('glossary-rules').value;
  qtEngine.lookupIndex = null;
  saveMeta();
  showToast('Đã lưu danh sách Names cá nhân! 🏷️', 'success');
  closeGlossaryModal();
}

// ── HELPERS ───────────────────────────────────────────
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function showToast(msg, type = '') {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  $('toast-container').appendChild(t);
  setTimeout(() => t.remove(), 3200);
}


// ── PIXIV PUBLIC LINK IMPORT ─────────────────────────
let pixivPreview = null;
function openPixivImport() {
  if (!saveDirHandle) {
    showToast('Hãy kết nối thư mục save trước khi nhập truyện Pixiv.', 'error');
    return;
  }
  $('pixiv-worker-url').value = localStorage.getItem('pixiv_reader_worker_url') || '';
  $('pixiv-import-status').textContent = '';
  $('pixiv-chapter-list').innerHTML = '';
  $('pixiv-import-selected').disabled = true;
  pixivPreview = null;
  $('pixiv-import-modal').classList.remove('hidden');
  $('pixiv-url').focus();
}
function pixivWorkerBase() {
  const raw = $('pixiv-worker-url').value.trim().replace(/\/$/, '');
  let u;
  try { u = new URL(raw); } catch { throw new Error('Nhập địa chỉ Cloudflare Worker hợp lệ trước.'); }
  if (u.protocol !== 'https:') throw new Error('Worker phải dùng HTTPS.');
  localStorage.setItem('pixiv_reader_worker_url', raw);
  return raw;
}
async function pixivRequest(url, action, ids = []) {
  const base = pixivWorkerBase();
  const params = new URLSearchParams({ url, action });
  if (ids.length) params.set('ids', ids.join(','));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(base + '/api/pixiv?' + params.toString(), { signal: controller.signal });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || ('Worker HTTP ' + response.status));
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Hết thời gian chờ. Thử lại với ít chương hơn.');
    throw error;
  } finally { clearTimeout(timer); }
}
async function previewPixivImport() {
  const link = $('pixiv-url').value.trim();
  if (!link) { $('pixiv-import-status').textContent = 'Dán link Pixiv trước.'; return; }
  const button = $('pixiv-preview');
  button.disabled = true;
  $('pixiv-import-status').textContent = 'Đang kiểm tra link công khai…';
  $('pixiv-chapter-list').innerHTML = '';
  $('pixiv-import-selected').disabled = true;
  pixivPreview = null;
  try {
    const data = await pixivRequest(link, 'preview');
    if (!Array.isArray(data.chapters) || !data.chapters.length) throw new Error('Không tìm thấy chương có thể hiển thị.');
    pixivPreview = { link, data };
    const heading = data.kind === 'series'
      ? '<strong>' + escapeHtml(data.title || 'Series') + '</strong><br>' + data.chapters.length + ' chương được liệt kê. Chọn tối đa 20 chương để nhập.'
      : '<strong>' + escapeHtml(data.title || 'Truyện đơn') + '</strong><br>Tác giả: ' + escapeHtml(data.author || 'Không rõ');
    $('pixiv-import-status').innerHTML = heading;
    $('pixiv-chapter-list').innerHTML = data.chapters.map((chapter, index) =>
      '<label class="pixiv-chapter"><input type="checkbox" value="' + escapeHtml(chapter.id) + '" ' + (data.kind === 'single' ? 'checked' : '') + '><span>' + escapeHtml((index + 1) + '. ' + chapter.title) + '</span></label>'
    ).join('');
    $('pixiv-import-selected').disabled = false;
  } catch (error) {
    $('pixiv-import-status').textContent = 'Không thể kiểm tra: ' + error.message;
  } finally { button.disabled = false; }
}
async function importSelectedPixiv() {
  if (!pixivPreview) return;
  const ids = [...$('pixiv-chapter-list').querySelectorAll('input:checked')].map(el => el.value);
  if (!ids.length || ids.length > 20) {
    $('pixiv-import-status').textContent = 'Chọn từ 1 đến 20 chương mỗi lần.';
    return;
  }
  const button = $('pixiv-import-selected');
  button.disabled = true;
  $('pixiv-import-status').textContent = 'Đang tải và xác minh quyền truy cập từng chương…';
  try {
    const result = await pixivRequest(pixivPreview.link, 'import', ids);
    if (!Array.isArray(result.novels) || !result.novels.length) throw new Error('Pixiv không trả về chương hợp lệ.');
    flushDirty();
    const imported = [];
    for (const novel of result.novels) {
      let title = String(novel.title || 'Pixiv novel').trim().slice(0, 120);
      const base = title;
      let suffix = 2;
      while (state.stories.some(s => s.title.toLocaleLowerCase() === title.toLocaleLowerCase())) {
        title = (base.slice(0, 110) + ' (' + suffix++ + ')').slice(0, 120);
      }
      const story = {
        id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 7),
        title,
        author: String(novel.author || '').slice(0, 60),
        source: String(novel.content || ''),
        translated: '',
        date: new Date().toISOString()
      };
      state.stories.unshift(story);
      state.meta.order.unshift(story.id);
      await writeJsonToFolder(story.id + '.json', story);
      imported.push(story);
    }
    saveMeta();
    if (imported.length) {
      loadStory(imported[0].id, { silent: true });
      updateUI();
    }
    $('pixiv-import-status').textContent = 'Đã nhập ' + imported.length + ' chương vào thư viện. Bấm “Dịch QuickTranslator” để dịch.';
    $('pixiv-chapter-list').innerHTML = '';
    pixivPreview = null;
    showToast('Đã nhập ' + imported.length + ' chương Pixiv.', 'success');
  } catch (error) {
    $('pixiv-import-status').textContent = 'Nhập chưa hoàn tất: ' + error.message;
    renderSidebar();
  } finally { button.disabled = false; }
}

// ── IMPORT STORY FROM JSON FILE ──────────────────────
async function handleImportFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (!saveDirHandle) {
    showToast('⚠️ Hãy bấm "Chọn thư mục save" trước khi nhập file!', 'error');
    e.target.value = '';
    return;
  }
  try {
    const data = JSON.parse(await file.text());
    const isArray = Array.isArray(data);
    const list = (isArray ? data : [data]).filter(x => x && x.title && (x.source || x.translated));
    if (!list.length) { showToast('Định dạng file lưu không đúng!', 'error'); e.target.value = ''; return; }

    let last = null, count = 0;
    for (const item of list) {
      item.id = String(item.id || '').replace(/[^\w-]/g, '') || (Date.now().toString() + '_' + Math.random().toString(36).slice(2, 7));
      item.date = item.date || new Date().toISOString();
      const idx = state.stories.findIndex(s => s.id === item.id || (s.title === item.title && s.author === item.author));
      if (idx !== -1) {
        if (isArray) continue;
        item.id = state.stories[idx].id;
        state.stories[idx] = item;
      } else {
        state.stories.unshift(item);
        state.meta.order.unshift(item.id);
      }
      await writeJsonToFolder(`${item.id}.json`, item);
      last = item.id; count++;
    }
    autoGroup();
    saveMeta();
    renderSidebar();
    if (last) loadStory(last, { silent: true });
    showToast(`Đã nhập ${count} truyện vào thư mục ${saveDirHandle.name} 📂`, 'success');
  } catch (err) {
    console.error(err);
    showToast('Không thể đọc/lưu file: ' + err.message, 'error');
  }
  e.target.value = '';
}

// ── TRUYỆN MỚI: đặt tên trước ─────────────────────────
function openNewModal() {
  $('new-title').value = state.currentId ? '' : storyTitleInput.value;
  $('new-author').value = state.currentId ? '' : storyAuthorInput.value;
  $('new-group').innerHTML = '<option value="">Chưa phân nhóm</option>' +
    state.meta.groups.map(g => `<option value="${g.id}">${escapeHtml(g.name)}</option>`).join('');
  $('new-msg').textContent = saveDirHandle ? '' : 'Chưa chọn thư mục save, truyện sẽ mất khi tải lại trang.';
  $('new-modal').classList.remove('hidden');
  $('new-title').focus();
}

async function createStory(e) {
  e.preventDefault();
  const title = $('new-title').value.trim();
  if (!title) { $('new-msg').textContent = 'Hãy nhập tên truyện.'; $('new-title').focus(); return; }
  if (state.stories.some(s => s.title.toLowerCase() === title.toLowerCase())) {
    const info = splitTitle(title);
    const max = Math.max(1, ...state.stories.map(s => splitTitle(s.title)).filter(x => x.key === info.key).map(x => x.num));
    $('new-title').value = `${info.base} - Chương ${max + 1}`;
    $('new-msg').textContent = 'Tên đã có. Mình gợi ý chương tiếp theo, bấm "Tạo truyện" lần nữa để đồng ý.';
    return;
  }
  // Giữ văn bản đã dán khi chưa có truyện nào đang mở
  const keep = state.currentId ? '' : sourceContent.value;
  resetEditor();
  const story = { id: Date.now().toString(), title, author: $('new-author').value.trim(), source: keep, translated: '', date: new Date().toISOString() };
  if (!saveDirHandle) story.draft = true;
  state.stories.unshift(story);
  state.meta.order.unshift(story.id);
  if ($('new-group').value) state.meta.storyGroup[story.id] = $('new-group').value;
  $('new-modal').classList.add('hidden');
  if (!$('new-group').value) autoGroup();
  loadStory(story.id, { silent: true });
  saveMeta();
  await saveCurrentStory({ silent: true });
  sourceContent.focus();
  updateUI();
}

// ── GOM TRUYỆN CÙNG TÊN ───────────────────────────────
// "Kiếm Lai - Chương 2", "Kiếm Lai (3)", "Kiếm Lai 第4章" đều có tên gốc "Kiếm Lai"
const WORD_NUM = /(?:[\s\-–—_:|,([【（]+(?:chương|chuong|chapter|chap|ch|phần|phan|part|tập|tap|quyển|hồi|ep)\.?\s*|\s*第\s*)(\d+).*$/i;
const END_NUM = /(?:\s*[([【（#]\s*|[\s\-–—_]+)(\d+|上|中|下)\s*[)\]】）]?$/;

function splitTitle(title) {
  let t = String(title || '').normalize('NFC').trim();
  let pre = null;
  const p = t.match(/^[#№]\s*(\d+)\s*[.:)\-–—]*\s*/); // "#3 Tên truyện"
  if (p && t.length > p[0].length) { pre = Number(p[1]); t = t.slice(p[0].length); }
  const m = t.match(WORD_NUM) || t.match(END_NUM);
  let base = m ? t.slice(0, m.index).replace(/[\s\-–—_:|,]+$/, '') : t;
  if (!base) base = t;
  const num = pre ?? (m ? ({ '上': 1, '中': 2, '下': 3 }[m[1]] || Number(m[1])) : 1);
  const words = base.toLowerCase().split(/[\s:,.;|!?\-–—]+/).filter(Boolean);
  const fuzzy = words.length >= 3 ? words.slice(0, 3).join(' ') : '';
  return { base, num, key: base.toLowerCase(), fuzzy, fuzzyBase: base.split(/\s+/).slice(0, 3).join(' ') };
}

// Chỉ chuyển truyện chưa có nhóm, không đụng cách bạn đã tự sắp xếp.
// Lượt 1: cùng tên gốc. Lượt 2: chưa có nhóm mà cùng 3 từ đầu (vd "Vua Hải Tặc: ..." và "Vua Hải Tặc tác phẩm...")
function autoGroup() {
  const m = state.meta;
  let moved = 0;
  for (const fuzzy of [false, true]) {
    const clusters = new Map();
    for (const s of state.stories) {
      const info = splitTitle(s.title);
      const key = fuzzy ? info.fuzzy : info.key;
      if (!key) continue;
      if (!clusters.has(key)) clusters.set(key, []);
      clusters.get(key).push({ id: s.id, num: info.num, base: fuzzy ? info.fuzzyBase : info.base });
    }
    for (const [key, list] of clusters) {
      let group = m.groups.find(g => g.key === key || splitTitle(g.name)[fuzzy ? 'fuzzy' : 'key'] === key);
      const loose = list.filter(x => !m.storyGroup[x.id]);
      if (!loose.length || (!group && loose.length < 2)) continue;
      if (!group) {
        group = { id: 'g' + Date.now().toString(36) + m.groups.length, name: list[0].base.slice(0, 40), key, collapsed: false };
        m.groups.push(group);
      }
      loose.forEach(x => { m.storyGroup[x.id] = group.id; });
      moved += loose.length;
      const ids = list.filter(x => m.storyGroup[x.id] === group.id).sort((x, y) => x.num - y.num).map(x => x.id);
      m.order = [...m.order.filter(id => !ids.includes(id)), ...ids];
    }
  }
  if (moved) saveMeta();
  return moved;
}

$('btn-auto-group').addEventListener('click', () => {
  const n = autoGroup();
  renderSidebar();
  showToast(n ? `Đã gom ${n} truyện vào nhóm` : 'Không có truyện cùng tên nào cần gom', n ? 'success' : '');
});

// ── NHỚ CHỖ ĐANG ĐỌC ──────────────────────────────────
const posTimers = new Map();
function rememberPos(index) {
  const story = state.stories.find(s => s.id === state.currentId);
  if (!story || story.pos === index) return;
  story.pos = index;
  showResume(index);
  clearTimeout(posTimers.get(story.id));
  posTimers.set(story.id, setTimeout(() => {
    const latest = state.stories.find(s => s.id === story.id); // đã xoá thì không ghi lại
    if (latest && saveDirHandle) writeJsonToFolder(`${latest.id}.json`, latest).catch(console.warn);
  }, 1500));
}

function showResume(index) {
  $('btn-resume').classList.toggle('hidden', !(index > 0));
  $('btn-resume').textContent = `Đọc tiếp đoạn ${index + 1}`;
}

function restorePos(story) {
  const pos = story.pos > 0 && story.pos < state.ttsParas.length && story.translated ? story.pos : 0;
  showResume(pos);
  translatedDisplay.scrollTop = 0;
  if (!pos) return;
  state.ttsIndex = pos;
  updateTTSProgress();
  highlightPara(pos);
}

$('btn-resume').addEventListener('click', () => {
  const story = state.stories.find(s => s.id === state.currentId);
  if (!story) return;
  state.ttsIndex = story.pos || 0;
  speakCurrentPara();
});

// Chỉ ghi nhận khi người đọc tự cuộn
let scrollTimer;
['wheel', 'touchmove'].forEach(type => translatedDisplay.addEventListener(type, () => {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    if (state.ttsPlaying) return;
    const top = translatedDisplay.getBoundingClientRect().top;
    const i = [...translatedDisplay.querySelectorAll('.para-block')].findIndex(el => el.getBoundingClientRect().bottom > top + 8);
    if (i >= 0) { state.ttsIndex = i; updateTTSProgress(); rememberPos(i); }
  }, 600);
}, { passive: true }));

// ── BÔI ĐEN ĐỂ SỬA TÊN ────────────────────────────────
let lastTokens = [];
let picked = null;

function sourceLines() {
  return [...sourceContent.value.matchAll(/[^\r\n]+/g)].filter(m => m[0].trim()).map(m => ({ text: m[0], start: m.index }));
}

// Từ chữ Việt đã bôi đen, dò ra vị trí chữ Hán tương ứng trong bản gốc
function findRange(paraIndex, selected) {
  const ln = sourceLines()[paraIndex];
  if (!ln) return null;
  translateSingleLineQT(ln.text, $('qt-mode-select').value, $('qt-drop-particles').checked, buildPersonalNamesMap());
  const words = lastTokens.filter(t => t.isWord);
  const want = selected.toLowerCase();
  let best = null;
  for (let a = 0; a < words.length; a++) {
    for (let b = a; b < words.length; b++) {
      if (!words.slice(a, b + 1).map(t => t.text).join(' ').toLowerCase().includes(want)) continue;
      if (!best || b - a < best[1] - best[0]) best = [a, b];
      break;
    }
  }
  return best ? { s: ln.start + words[best[0]].at, e: ln.start + words[best[1]].at + words[best[1]].len } : null;
}

let nameRange = null, viTouched = false;

function suggestVi() {
  const cn = $('name-cn').value.trim();
  if (!cn || viTouched) return;
  const out = translateSingleLineQT(cn, $('qt-mode-select').value, false, new Map()).replace(/[\s.,，。]+$/, '');
  $('name-vi').value = out.replace(/(^|\s)\S/g, c => c.toUpperCase());
}

function syncRangeFromInput() {
  const cn = $('name-cn').value.trim(), v = sourceContent.value;
  if (!cn) { nameRange = null; return; }
  const from = nameRange ? nameRange.s : 0;
  let best = -1, i = -1;
  while ((i = v.indexOf(cn, i + 1)) !== -1) if (best < 0 || Math.abs(i - from) < Math.abs(best - from)) best = i;
  nameRange = best < 0 ? null : { s: best, e: best + cn.length };
}

function openNameModal(range, vi) {
  nameRange = range;
  viTouched = false;
  $('name-cn').value = range ? sourceContent.value.slice(range.s, range.e) : '';
  suggestVi();
  if (vi && !$('name-vi').value) $('name-vi').value = vi;
  const current = getTranslatedText().replace(/\n+/g, '\n').trim();
  const machine = translateWithQuickTranslator(sourceContent.value.trim()).replace(/\n+/g, '\n').trim();
  $('name-msg').textContent = current !== machine ? 'Lưu ý: dịch lại sẽ ghi đè phần bạn đã sửa tay.' : '';
  $('btn-fix-name').classList.add('hidden');
  getSelection().removeAllRanges();
  $('name-modal').classList.remove('hidden');
  $('name-vi').focus();
  $('name-vi').select();
}

// Bôi đen ở bản dịch (chữ Việt) hoặc ở bản gốc (chữ Hán)
document.addEventListener('selectionchange', () => {
  if (document.activeElement === sourceContent) return;
  const sel = getSelection();
  const text = String(sel).trim();
  const para = sel.anchorNode?.parentElement?.closest('.para-block');
  const ok = text && text.length <= 40 && para && para.contains(sel.focusNode);
  if (ok) picked = { text, index: Number(para.dataset.index) };
  $('btn-fix-name').classList.toggle('hidden', !ok);
});

function checkSourceSelection() {
  let s = sourceContent.selectionStart, e = sourceContent.selectionEnd;
  const t = sourceContent.value.slice(s, e);
  s += t.length - t.trimStart().length; e -= t.length - t.trimEnd().length;
  const piece = sourceContent.value.slice(s, e);
  const ok = e > s && e - s <= 20 && /[\u3400-\u9fff]/.test(piece) && !/[\r\n]/.test(piece);
  if (ok) picked = { range: { s, e } };
  $('btn-fix-name').classList.toggle('hidden', !ok);
}
['mouseup', 'keyup', 'touchend'].forEach(ev => sourceContent.addEventListener(ev, () => setTimeout(checkSourceSelection, 0)));

$('btn-fix-name').addEventListener('pointerdown', e => e.preventDefault()); // giữ vùng bôi đen
$('btn-fix-name').addEventListener('click', () => {
  if (!picked) return;
  if (picked.range) openNameModal(picked.range, '');
  else openNameModal(findRange(picked.index, picked.text), picked.text);
});

$('name-cn').addEventListener('input', () => { syncRangeFromInput(); suggestVi(); });
$('name-vi').addEventListener('input', () => { viTouched = true; });
document.querySelectorAll('.range-btns button').forEach(btn => btn.addEventListener('click', () => {
  if (!nameRange) syncRangeFromInput();
  if (!nameRange) { $('name-msg').textContent = 'Chữ Hán này không có trong bản gốc.'; return; }
  const v = sourceContent.value, r = { ...nameRange }, d = btn.dataset.r;
  const canGrow = i => i >= 0 && i < v.length && !/[\r\n]/.test(v[i]);
  if (d === 'ls' && canGrow(r.s - 1)) r.s--;
  if (d === 'rs' && canGrow(r.e)) r.e++;
  if (d === 'lm' && r.e - r.s > 1) r.s++;
  if (d === 'rm' && r.e - r.s > 1) r.e--;
  nameRange = r;
  $('name-cn').value = v.slice(r.s, r.e);
  $('name-msg').textContent = '';
  suggestVi();
}));
$('name-cancel').addEventListener('click', () => $('name-modal').classList.add('hidden'));

$('name-form').addEventListener('submit', e => {
  e.preventDefault();
  const cn = $('name-cn').value.trim(), vi = $('name-vi').value.trim();
  if (!cn || !vi) { $('name-msg').textContent = 'Hãy nhập cả chữ Hán và nghĩa đúng.'; return; }
  if (!sourceContent.value.includes(cn)) { $('name-msg').textContent = 'Không thấy chữ Hán này trong bản gốc.'; return; }
  const others = (state.meta.glossary || '').split('\n').filter(l => l.trim() && l.split('=')[0].trim() !== cn);
  state.meta.glossary = [...others, `${cn} = ${vi}`].join('\n');
  saveMeta();
  const index = state.ttsIndex, scroll = translatedDisplay.scrollTop;
  stopTTS();
  const out = translateWithQuickTranslator(sourceContent.value.trim());
  renderTranslation(out);
  updateTransStats(out);
  state.ttsIndex = Math.min(index, state.ttsParas.length - 1);
  updateTTSProgress();
  translatedDisplay.scrollTop = scroll;
  markDirty();
  $('name-modal').classList.add('hidden');
  showToast(`Đã lưu ${cn} = ${vi} và dịch lại`, 'success');
});

// ── TRẠNG THÁI LƯU ───────────────────────────────────
function updateUI() {
  $('save-status').textContent = !state.currentId ? '' : !saveDirHandle ? 'Chưa lưu ra máy' : state.dirty ? 'Đang lưu…' : 'Đã lưu';
}

$('new-form').addEventListener('submit', createStory);
$('new-cancel').addEventListener('click', () => $('new-modal').classList.add('hidden'));
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); handleTranslate(); }
  if (e.key === 'Escape') document.querySelectorAll('.modal-overlay').forEach(m => m.classList.add('hidden'));
});
document.addEventListener('click', e => {
  const more = document.querySelector('.more');
  if (!e.target.closest('.more summary')) more.open = false;
});
// Nhớ giọng đọc và tuỳ chọn dịch
['speed-range', 'vol-range', 'pitch-range', 'qt-mode-select', 'qt-drop-particles'].forEach(id => {
  const el = $(id), prop = el.type === 'checkbox' ? 'checked' : 'value';
  try {
    const v = JSON.parse(localStorage.getItem(id));
    if (v !== null) { el[prop] = v; el.dispatchEvent(new Event('input')); }
  } catch { /* bỏ qua */ }
  el.addEventListener('change', () => localStorage.setItem(id, JSON.stringify(el[prop])));
});
setInterval(updateUI, 500);

// ── START ─────────────────────────────────────────────
init();