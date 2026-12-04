import { createBlock, createEmptySeedClone } from './defaultSeedContent.js';
import { resolvePublicUrl } from '../config/publicUrl.js';

const LOCAL_STORAGE_KEY = 'book_ocean_library_store_v1';

const BOOK_COVER_PALETTES = {
  emerald: { label: '深绿', hex: '#385042', ribbon: '#7d282b' },
  burgundy: { label: '酒红', hex: '#6c2e2c', ribbon: '#8d6c3c' },
  prussian: { label: '深蓝', hex: '#2e3c4e', ribbon: '#8d6c3c' },
  bronze: { label: '古铜', hex: '#6e4c32', ribbon: '#6d2326' },
  plum: { label: '暗紫', hex: '#523854', ribbon: '#9a7b4c' },
  celadon: { label: '青瓷', hex: '#6c867e', ribbon: '#8f473e' },
  vellum: { label: '羊皮白', hex: '#c6b89e', ribbon: '#863733' },
};

export { BOOK_COVER_PALETTES, createBlock };

function parseMarkdownToBlocks(mdText) {
  const normalized = String(mdText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks = [];
  const lines = normalized.split('\n');
  let paraBuffer = [];

  const flushPara = () => {
    const joined = paraBuffer.join('\n').trim();
    if (joined) {
      blocks.push(createBlock('paragraph', { align: 'left', text: joined }));
    }
    paraBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      flushPara();
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      flushPara();
      blocks.push(
        createBlock('heading', {
          level: headingMatch[1].length,
          align: headingMatch[1].length === 1 ? 'center' : 'left',
          text: headingMatch[2].trim(),
        }),
      );
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushPara();
      blocks.push(createBlock('divider', { style: 'single' }));
      continue;
    }

    if (trimmed.startsWith('>')) {
      flushPara();
      const quoteLines = [trimmed.replace(/^>\s?/, '')];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('>')) {
        i++;
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
      }
      const rawQuote = quoteLines.join('\n').trim();
      const parts = rawQuote.split(/\n—\s*|\n--\s*/);
      blocks.push(
        createBlock('quote', {
          text: parts[0].trim(),
          cite: parts[1] ? parts[1].trim() : '',
        }),
      );
      continue;
    }

    const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(trimmed);
    if (imgMatch) {
      flushPara();
      blocks.push(
        createBlock('image', {
          caption: imgMatch[1].trim(),
          url: imgMatch[2].trim(),
        }),
      );
      continue;
    }

    paraBuffer.push(trimmed);
  }
  flushPara();
  return blocks;
}

function extractTitleAndBlocksFromMarkdown(mdText, fallbackTitle = '') {
  const blocks = parseMarkdownToBlocks(mdText);
  let title = fallbackTitle;
  const hIdx = blocks.findIndex((b) => b.type === 'heading' && b.level === 1);
  if (hIdx >= 0 && blocks[hIdx].text) {
    title = blocks[hIdx].text;
  } else {
    const anyH = blocks.find((b) => b.type === 'heading' && b.text);
    if (anyH) title = anyH.text;
  }
  return { title: title || fallbackTitle || '未命名散页', blocks };
}

function splitMarkdownToBookPages(mdText, defaultPrefix = '第') {
  const normalized = String(mdText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // 先按显式分页符 `===` 或独立 `---` 段落切分，再对超长篇幅按 `## ` 或字数切分
  const explicitChunks = normalized
    .split(/\n\s*(?:={3,}|\\pagebreak)\s*\n/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const rawSections = [];
  for (const chunk of explicitChunks) {
    const subParts = chunk.split(/\n(?=#{1,2}\s+)/).map((s) => s.trim()).filter(Boolean);
    rawSections.push(...(subParts.length > 0 ? subParts : [chunk]));
  }

  const pages = [];
  for (const sec of rawSections) {
    const blocks = parseMarkdownToBlocks(sec);
    if (blocks.length === 0) continue;

    let chunkBlocks = [];
    let charCount = 0;
    const firstHeading = blocks.find((b) => b.type === 'heading' && b.text);
    const baseLabel = firstHeading ? firstHeading.text.slice(0, 14) : `${defaultPrefix} ${pages.length + 1} 页`;

    for (const blk of blocks) {
      const len = (blk.text || blk.caption || '').length + 40;
      if (chunkBlocks.length >= 2 && charCount + len > 620) {
        pages.push({
          id: `pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          chapterLabel: chunkBlocks === blocks ? baseLabel : `${baseLabel} 续`,
          blocks: chunkBlocks,
        });
        chunkBlocks = [];
        charCount = 0;
      }
      chunkBlocks.push(blk);
      charCount += len;
    }
    if (chunkBlocks.length > 0) {
      pages.push({
        id: `pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        chapterLabel: pages.length === 0 || chunkBlocks.length === blocks.length ? baseLabel : `${baseLabel}`,
        blocks: chunkBlocks,
      });
    }
  }
  return pages;
}

function hasNonEmptyBlocks(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return false;
  return blocks.some((b) => {
    if (!b || typeof b !== 'object') return false;
    if (b.type === 'image') return Boolean((b.url && b.url.trim()) || (b.caption && b.caption.trim()));
    if (b.type === 'divider') return true;
    return Boolean((b.text && b.text.trim()) || (b.cite && b.cite.trim()));
  });
}

export function getBlocksPlainSummary(blocks = [], maxLen = 46) {
  for (const b of blocks) {
    const txt = (b.text || b.caption || '').replace(/\s+/g, ' ').trim();
    if (txt) {
      return txt.length > maxLen ? `${txt.slice(0, maxLen)}...` : txt;
    }
  }
  return '';
}

function mergeWithSeedDefaults(loaded) {
  const seed = createEmptySeedClone();
  if (!loaded || typeof loaded !== 'object') return seed;

  const deletedBookSet = new Set(Array.isArray(loaded.deletedBookIds) ? loaded.deletedBookIds : []);
  const deletedSheetSet = new Set(Array.isArray(loaded.deletedSheetIds) ? loaded.deletedSheetIds : []);

  const mergedBooks = {};
  for (const [id, rec] of Object.entries(seed.booksContent)) {
    if (!deletedBookSet.has(id)) mergedBooks[id] = rec;
  }
  if (loaded.booksContent && typeof loaded.booksContent === 'object') {
    for (const [id, rec] of Object.entries(loaded.booksContent)) {
      if (!deletedBookSet.has(id) && rec) mergedBooks[id] = rec;
    }
  }

  const mergedSheets = {};
  for (const [id, rec] of Object.entries(seed.sheetsContent)) {
    if (!deletedSheetSet.has(id)) mergedSheets[id] = rec;
  }
  if (loaded.sheetsContent && typeof loaded.sheetsContent === 'object') {
    for (const [id, rec] of Object.entries(loaded.sheetsContent)) {
      if (!deletedSheetSet.has(id) && rec) mergedSheets[id] = rec;
    }
  }

  return {
    version: 1,
    updatedAt: loaded.updatedAt || seed.updatedAt,
    customBooks: Array.isArray(loaded.customBooks) ? loaded.customBooks : [],
    deletedBookIds: Array.from(deletedBookSet),
    customSheets: Array.isArray(loaded.customSheets) ? loaded.customSheets : [],
    deletedSheetIds: Array.from(deletedSheetSet),
    booksContent: mergedBooks,
    sheetsContent: mergedSheets,
  };
}

export class LibraryStore {
  constructor() {
    this.data = createEmptySeedClone();
    this.isWritableDev = false;
    this.canEdit = false;
    this.saveState = 'idle'; // 'idle' | 'saving' | 'saved' | 'local-only' | 'error'
    this.lastSavedAt = null;
    this._saveTimer = null;
    this._listeners = new Set();
    this._stage = null;
    this._bookFallbackMetaMap = new Map();
  }

  registerBookFallbackMeta(bookId, meta = {}) {
    if (!bookId) return;
    this._bookFallbackMetaMap.set(bookId, { ...meta });
  }

  async init() {
    let remoteLoaded = null;
    let statusOk = false;

    const isDevServer = Boolean(import.meta.env?.DEV);
    const [statusRes, jsonRes] = await Promise.all([
      isDevServer ? fetch('/__library_api/status', { cache: 'no-store' }).catch(() => null) : Promise.resolve(null),
      fetch(resolvePublicUrl('/data/library-content.json'), { cache: 'no-store' }).catch(() => null),
    ]);

    if (statusRes && statusRes.ok) {
      try {
        const statusJson = await statusRes.json();
        statusOk = Boolean(statusJson?.writable);
      } catch {
        statusOk = false;
      }
    }

    if (jsonRes && jsonRes.ok) {
      try {
        remoteLoaded = await jsonRes.json();
      } catch {
        remoteLoaded = null;
      }
    }

    let localLoaded = null;
    try {
      const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) localLoaded = JSON.parse(raw);
    } catch {
      localLoaded = null;
    }

    this.isWritableDev = statusOk;
    const params = new URLSearchParams(window.location.search);
    const hasEditQuery = params.get('edit') === '1' || params.get('admin') === '1';
    this.canEdit = this.isWritableDev || hasEditQuery;

    // 优先使用更新时间戳较新者：开发态默认信任磁盘 JSON；静态态如带本地缓存编辑则合并较新时间戳
    let chosen = remoteLoaded;
    if (localLoaded && (!remoteLoaded || (!this.isWritableDev && (localLoaded.updatedAt || '') > (remoteLoaded.updatedAt || '')))) {
      chosen = localLoaded;
    }

    this.data = mergeWithSeedDefaults(chosen);
    this.lastSavedAt = this.data.updatedAt || null;
    this._notify();
    return this.data;
  }

  bindStage(stage) {
    this._stage = stage;
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _notify(reason = 'update') {
    for (const fn of this._listeners) {
      try {
        fn(reason, this);
      } catch {
        // ignore subscriber errors
      }
    }
  }

  scheduleSave() {
    this.data.updatedAt = new Date().toISOString();
    this.saveState = 'saving';
    this._notify('saving');

    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore localStorage quota limits
    }

    if (this._saveTimer) window.clearTimeout(this._saveTimer);
    this._saveTimer = window.setTimeout(() => {
      this.flushSave();
    }, 360);
  }

  async flushSave() {
    if (this._saveTimer) {
      window.clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore
    }

    if (!this.isWritableDev) {
      this.saveState = 'local-only';
      this.lastSavedAt = this.data.updatedAt;
      this._notify('saved');
      return { ok: true, localOnly: true };
    }

    try {
      const res = await fetch('/__library_api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.data),
      });
      const out = await res.json();
      if (!res.ok || !out?.ok) throw new Error(out?.error || 'Persist failed');
      this.saveState = 'saved';
      this.lastSavedAt = out.savedAt || this.data.updatedAt;
      this._notify('saved');
      return out;
    } catch {
      this.saveState = 'error';
      this._notify('save-error');
      return { ok: false };
    }
  }

  async uploadImageFile(file) {
    if (!file) return null;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    if (this.isWritableDev) {
      try {
        const res = await fetch('/__library_api/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name || 'image.png', dataUrl }),
        });
        const out = await res.json();
        if (res.ok && out?.ok && out?.url) {
          return out.url;
        }
      } catch {
        // fallback to dataUrl below
      }
    }
    return dataUrl;
  }

  // ---------- 散页读写 ----------

  getSheetRecord(sheetId, fallbackMeta = {}) {
    const rec = this.data.sheetsContent[sheetId];
    if (rec) return rec;
    return {
      id: sheetId,
      title: fallbackMeta.title || '',
      subtitle: fallbackMeta.subtitle || '',
      skinId: fallbackMeta.skinId || '',
      blocks: [],
    };
  }

  hasSheetContent(sheetId) {
    const rec = this.data.sheetsContent[sheetId];
    if (!rec) return false;
    return Boolean((rec.title && rec.title.trim()) || hasNonEmptyBlocks(rec.blocks));
  }

  saveSheetRecord(sheetId, patch) {
    const prev = this.getSheetRecord(sheetId);
    const next = {
      ...prev,
      ...patch,
      id: sheetId,
      blocks: Array.isArray(patch.blocks) ? patch.blocks : prev.blocks || [],
    };
    this.data.sheetsContent[sheetId] = next;

    // 若属于自定义新增散页且修改了皮肤，同步更新 customSheets 与 3D 贴图
    const customItem = this.data.customSheets.find((c) => c.id === sheetId);
    if (customItem && patch.skinId && patch.skinId !== customItem.skinId) {
      customItem.skinId = patch.skinId;
    }
    if (patch.skinId && this._stage) {
      this._stage.updateSheetSkinById?.(sheetId, patch.skinId);
    }

    this.scheduleSave();
    this._notify('sheet-updated');
    return next;
  }

  // ---------- 书本读写 ----------

  getBookRecord(bookId, fallbackMeta = {}) {
    const reg = this._bookFallbackMetaMap.get(bookId) || {};
    const mergedFallback = { ...reg, ...fallbackMeta };
    const rec = this.data.booksContent[bookId];
    if (rec) {
      return {
        ...rec,
        id: bookId,
        title: rec.title || mergedFallback.title || `未命名藏书 (${bookId})`,
        subtitle: rec.subtitle ?? mergedFallback.subtitle ?? '',
        paletteKey: rec.paletteKey || mergedFallback.paletteKey || 'emerald',
        ribbonColor: rec.ribbonColor || mergedFallback.ribbonColor || '#7d282b',
        pages: Array.isArray(rec.pages) ? rec.pages : [],
      };
    }
    return {
      id: bookId,
      title: mergedFallback.title || `未命名藏书 (${bookId})`,
      subtitle: mergedFallback.subtitle || '',
      paletteKey: mergedFallback.paletteKey || 'emerald',
      ribbonColor: mergedFallback.ribbonColor || '#7d282b',
      pages: [],
    };
  }

  hasBookContent(bookId) {
    const rec = this.data.booksContent[bookId];
    if (!rec || !Array.isArray(rec.pages) || rec.pages.length === 0) return false;
    return rec.pages.some((p) => {
      if (hasNonEmptyBlocks(p?.blocks)) return true;
      const label = typeof p?.chapterLabel === 'string' ? p.chapterLabel.trim() : '';
      return Boolean(label && !/^第\s*\d+\s*页$/.test(label));
    });
  }

  saveBookMeta(bookId, patch) {
    const prev = this.getBookRecord(bookId);
    const next = { ...prev, ...patch, id: bookId };
    this.data.booksContent[bookId] = next;
    const customBook = this.data.customBooks.find((b) => b.id === bookId);
    if (customBook) {
      if (patch.paletteKey) customBook.paletteKey = patch.paletteKey;
      if (patch.ribbonColor) customBook.ribbonColor = patch.ribbonColor;
    }
    this.scheduleSave();
    this._notify('book-updated');
    return next;
  }

  saveBookPageBlocks(bookId, pageIdx, blocks) {
    const rec = this.getBookRecord(bookId);
    const pages = [...rec.pages];
    while (pages.length <= pageIdx) {
      pages.push({
        id: `pg_${Date.now().toString(36)}_${pages.length}`,
        chapterLabel: `第 ${pages.length + 1} 页`,
        blocks: [],
      });
    }
    pages[pageIdx] = { ...pages[pageIdx], blocks };
    rec.pages = pages;
    this.data.booksContent[bookId] = rec;
    this.scheduleSave();
    this._notify('book-updated');
    return rec;
  }

  saveBookPageLabel(bookId, pageIdx, chapterLabel) {
    const rec = this.getBookRecord(bookId);
    const pages = [...rec.pages];
    if (!pages[pageIdx]) return rec;
    pages[pageIdx] = { ...pages[pageIdx], chapterLabel };
    rec.pages = pages;
    this.data.booksContent[bookId] = rec;
    this.scheduleSave();
    this._notify('book-updated');
    return rec;
  }

  addBookPage(bookId, afterIdx = null, initialBlocks = null, chapterLabel = '') {
    const rec = this.getBookRecord(bookId);
    const pages = [...rec.pages];
    const newPage = {
      id: `pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      chapterLabel: chapterLabel || `第 ${pages.length + 1} 页`,
      blocks: initialBlocks || [createBlock('paragraph', { text: '' })],
    };
    const insertAt = afterIdx === null || afterIdx < 0 || afterIdx >= pages.length ? pages.length : afterIdx + 1;
    pages.splice(insertAt, 0, newPage);
    rec.pages = pages;
    this.data.booksContent[bookId] = rec;
    this.scheduleSave();
    this._notify('book-updated');
    return { record: rec, pageIndex: insertAt };
  }

  deleteBookPage(bookId, pageIdx) {
    const rec = this.getBookRecord(bookId);
    if (pageIdx < 0 || pageIdx >= rec.pages.length) return rec;
    const pages = [...rec.pages];
    pages.splice(pageIdx, 1);
    rec.pages = pages;
    this.data.booksContent[bookId] = rec;
    this.scheduleSave();
    this._notify('book-updated');
    return rec;
  }

  clearBookPages(bookId) {
    const rec = this.getBookRecord(bookId);
    rec.pages = [];
    this.data.booksContent[bookId] = rec;
    this.scheduleSave();
    this._notify('book-updated');
    return rec;
  }

  // ---------- 3D 书页与书本动态新增 / 删除 ----------

  createNewSheet({ skinId = '', title = '新建散页手稿', subtitle = '', blocks = null } = {}) {
    const id = `sheet-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const chosenBlocks =
      blocks && blocks.length > 0
        ? blocks
        : [
            createBlock('heading', { level: 2, align: 'left', text: title }),
            createBlock('paragraph', { align: 'left', text: '在此输入正文内容，或使用下方工具栏添加图片与引语积木。' }),
          ];

    const customSpec = { id, skinId, createdAt: new Date().toISOString() };
    this.data.customSheets.push(customSpec);
    this.data.sheetsContent[id] = {
      id,
      title,
      subtitle: subtitle || 'Custom Loose Leaf',
      skinId,
      blocks: chosenBlocks,
    };

    const created3D = this._stage?.addDynamicSheet?.(customSpec);
    if (created3D && !customSpec.skinId) {
      customSpec.skinId = created3D.skinId;
      this.data.sheetsContent[id].skinId = created3D.skinId;
    }

    this.scheduleSave();
    this._notify('sheets-list-changed');
    return { id, sheet3D: created3D };
  }

  addBlankSheetsBatch(specs = []) {
    if (!Array.isArray(specs) || specs.length === 0) return 0;
    let added = 0;
    const existingIds = new Set(this.data.customSheets.map((s) => s?.id).filter(Boolean));
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      if (!sp?.id || existingIds.has(sp.id)) continue;
      existingIds.add(sp.id);
      this.data.customSheets.push({
        id: sp.id,
        skinId: sp.skinId || '',
        x: Number.isFinite(Number(sp.x)) ? Number(Number(sp.x).toFixed(4)) : undefined,
        z: Number.isFinite(Number(sp.z)) ? Number(Number(sp.z).toFixed(4)) : undefined,
        rotY: Number.isFinite(Number(sp.rotY)) ? Number(Number(sp.rotY).toFixed(5)) : undefined,
        createdAt: sp.createdAt || new Date().toISOString(),
      });
      added++;
    }
    if (added > 0) {
      this.scheduleSave();
      this._notify('sheets-list-changed');
    }
    return added;
  }

  deleteSheet(sheetId) {
    const customIdx = this.data.customSheets.findIndex((s) => s.id === sheetId);
    if (customIdx >= 0) {
      this.data.customSheets.splice(customIdx, 1);
    } else if (!this.data.deletedSheetIds.includes(sheetId)) {
      this.data.deletedSheetIds.push(sheetId);
    }
    delete this.data.sheetsContent[sheetId];
    this._stage?.removeSheetById?.(sheetId);
    this.scheduleSave();
    this._notify('sheets-list-changed');
  }

  batchDeleteSheets(sheetIds = [], { skipStageRemove = false } = {}) {
    if (!sheetIds || sheetIds.length === 0) return 0;
    let count = 0;
    for (const id of sheetIds) {
      const customIdx = this.data.customSheets.findIndex((s) => s.id === id);
      if (customIdx >= 0) {
        this.data.customSheets.splice(customIdx, 1);
      } else if (!this.data.deletedSheetIds.includes(id)) {
        this.data.deletedSheetIds.push(id);
      }
      delete this.data.sheetsContent[id];
      if (!skipStageRemove) {
        this._stage?.removeSheetById?.(id);
      }
      count++;
    }
    this.scheduleSave();
    this._notify('sheets-list-changed');
    return count;
  }

  addBlankBooksBatch(specs = []) {
    if (!Array.isArray(specs) || specs.length === 0) return 0;
    let added = 0;
    const existingIds = new Set(this.data.customBooks.map((b) => b?.id).filter(Boolean));
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      if (!sp?.id || existingIds.has(sp.id)) continue;
      existingIds.add(sp.id);
      const paletteKey = BOOK_COVER_PALETTES[sp.paletteKey] ? sp.paletteKey : 'emerald';
      const pal = BOOK_COVER_PALETTES[paletteKey];
      const entry = {
        id: sp.id,
        paletteKey,
        variantId: sp.variantId || 'classic_ribbed',
        ribbonColor: sp.ribbonColor || pal.ribbon,
        initiallyOpen: false,
        spreadSeed: Number.isFinite(Number(sp.spreadSeed)) ? Math.floor(Number(sp.spreadSeed)) : i % 6,
        x: Number.isFinite(Number(sp.x)) ? Number(Number(sp.x).toFixed(4)) : undefined,
        z: Number.isFinite(Number(sp.z)) ? Number(Number(sp.z).toFixed(4)) : undefined,
        rot: Number.isFinite(Number(sp.rot)) ? Number(Number(sp.rot).toFixed(5)) : undefined,
      };
      if (Number.isFinite(Number(sp.width))) {
        entry.width = Number(Number(sp.width).toFixed(3));
      }
      if (Number.isFinite(Number(sp.height))) {
        entry.height = Number(Number(sp.height).toFixed(3));
      }
      if (Number.isFinite(Number(sp.thickness))) {
        entry.thickness = Number(Number(sp.thickness).toFixed(3));
      }
      if (typeof sp.stackedOnId === 'string' && sp.stackedOnId) {
        entry.stackedOnId = sp.stackedOnId;
      }
      this.data.customBooks.push(entry);
      added++;
    }
    if (added > 0) {
      this.scheduleSave();
      this._notify('books-list-changed');
    }
    return added;
  }

  batchDeleteBooks(bookIds = [], { skipStageRemove = false } = {}) {
    if (!bookIds || bookIds.length === 0) return 0;
    let count = 0;
    for (const id of bookIds) {
      if (!id) continue;
      const customIdx = this.data.customBooks.findIndex((b) => b.id === id);
      if (customIdx >= 0) {
        this.data.customBooks.splice(customIdx, 1);
      } else if (!this.data.deletedBookIds.includes(id)) {
        this.data.deletedBookIds.push(id);
      }
      delete this.data.booksContent[id];
      if (!skipStageRemove) {
        this._stage?.removeBookById?.(id);
      }
      count++;
    }
    if (count > 0) {
      this.scheduleSave();
      this._notify('books-list-changed');
    }
    return count;
  }

  createNewBook({
    title = '新建藏书卷册',
    subtitle = 'Custom Folio Volume',
    paletteKey = 'emerald',
    ribbonColor = '',
    initiallyOpen = false,
    addInitialSpread = true,
  } = {}) {
    const id = `book-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const pal = BOOK_COVER_PALETTES[paletteKey] || BOOK_COVER_PALETTES.emerald;
    const finalRibbon = ribbonColor || pal.ribbon;

    const customSpec = {
      id,
      paletteKey,
      ribbonColor: finalRibbon,
      initiallyOpen: Boolean(initiallyOpen),
      spreadSeed: Math.floor(Math.random() * 6),
    };

    this.data.customBooks.push(customSpec);
    this.data.booksContent[id] = {
      id,
      title,
      subtitle,
      paletteKey,
      ribbonColor: finalRibbon,
      pages: addInitialSpread
        ? [
            {
              id: `pg_${Date.now().toString(36)}_0`,
              chapterLabel: '卷首扉页',
              blocks: [
                createBlock('heading', { level: 1, align: 'center', text: title }),
                createBlock('paragraph', { align: 'left', text: '这是一本新装订的精装藏书，可在编辑模式中续写更多页或批量灌入文稿。' }),
              ],
            },
            {
              id: `pg_${Date.now().toString(36)}_1`,
              chapterLabel: '第二页',
              blocks: [
                createBlock('paragraph', { align: 'left', text: '双联右侧空白承接页。' }),
              ],
            },
          ]
        : [],
    };

    const created3D = this._stage?.addDynamicBook?.(customSpec);
    this.scheduleSave();
    this._notify('books-list-changed');
    return { id, book3D: created3D };
  }

  deleteBook(bookId) {
    const customIdx = this.data.customBooks.findIndex((b) => b.id === bookId);
    if (customIdx >= 0) {
      this.data.customBooks.splice(customIdx, 1);
    } else if (!this.data.deletedBookIds.includes(bookId)) {
      this.data.deletedBookIds.push(bookId);
    }
    delete this.data.booksContent[bookId];
    this._stage?.removeBookById?.(bookId);
    this.scheduleSave();
    this._notify('books-list-changed');
  }

  // ---------- 批量导入与 JSON 导出恢复 ----------

  batchImportToSheets(entries, { mode = 'fill-empty', defaultSkinId = '', availableSheetIds = [] } = {}) {
    const updatedIds = [];
    const createdIds = [];

    if (mode === 'fill-empty') {
      const emptyTargets = availableSheetIds.filter((id) => !this.hasSheetContent(id));
      let cursor = 0;
      for (const item of entries) {
        const parsed = extractTitleAndBlocksFromMarkdown(item.markdown, item.title);
        if (parsed.blocks.length === 0 && !parsed.title) continue;
        if (cursor < emptyTargets.length) {
          const targetId = emptyTargets[cursor++];
          this.saveSheetRecord(targetId, {
            title: parsed.title,
            subtitle: item.subtitle || 'Batch Imported Sheet',
            blocks: parsed.blocks,
          });
          updatedIds.push(targetId);
        } else {
          const { id } = this.createNewSheet({
            skinId: item.skinId || defaultSkinId,
            title: parsed.title,
            subtitle: item.subtitle || 'Batch Imported Sheet',
            blocks: parsed.blocks,
          });
          createdIds.push(id);
        }
      }
    } else {
      for (const item of entries) {
        const parsed = extractTitleAndBlocksFromMarkdown(item.markdown, item.title);
        if (parsed.blocks.length === 0 && !parsed.title) continue;
        const { id } = this.createNewSheet({
          skinId: item.skinId || defaultSkinId,
          title: parsed.title,
          subtitle: item.subtitle || 'Batch Imported Sheet',
          blocks: parsed.blocks,
        });
        createdIds.push(id);
      }
    }

    return { updatedIds, createdIds };
  }

  batchImportToBook(bookId, markdownTexts, { mode = 'append' } = {}) {
    const rec = this.getBookRecord(bookId);
    const newPages = [];
    for (const rawMd of markdownTexts) {
      const pages = splitMarkdownToBookPages(rawMd);
      newPages.push(...pages);
    }
    if (newPages.length === 0) return 0;

    rec.pages = mode === 'replace' ? newPages : [...rec.pages, ...newPages];
    this.data.booksContent[bookId] = rec;
    this.scheduleSave();
    this._notify('book-updated');
    return newPages.length;
  }

  exportFullJson() {
    return JSON.stringify(this.data, null, 2);
  }

  importFullJson(jsonString) {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('JSON 格式无效');
    }
    this.data = mergeWithSeedDefaults(parsed);
    this.scheduleSave();
    this._notify('full-import');
    return this.data;
  }
}
