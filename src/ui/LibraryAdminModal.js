import {
  BOOK_COVER_PALETTES,
  getBlocksPlainSummary,
} from '../content/LibraryStore.js';
import { createEmblemSvg, createMiniGlyphSvg } from './subpageIcons.js';

const SHEETS_PER_PAGE = 24;

function makeMiniBtn({ glyph, title, className = 'lib-pill-icon-btn', active = false, armed = false, disabled = false, onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `${className}${active ? ' is-active' : ''}${armed ? ' is-armed' : ''}`;
  btn.setAttribute('aria-label', title);
  btn.title = title;
  btn.disabled = Boolean(disabled);
  btn.appendChild(createMiniGlyphSvg(glyph));
  if (onClick) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick(e);
    });
  }
  return btn;
}

function makeEmblemBtn({ emblem, title, className = 'subpage-emblem-btn', active = false, armed = false, onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `${className}${active ? ' is-active' : ''}${armed ? ' is-armed' : ''}`;
  btn.setAttribute('aria-label', title);
  btn.title = title;
  btn.appendChild(createEmblemSvg(emblem));
  if (onClick) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick(e);
    });
  }
  return btn;
}

export class LibraryAdminModal {
  constructor(mountRoot, { store, stage, onOpenSheet, onOpenBook, onModalOpenChange }) {
    this.mountRoot = mountRoot;
    this.store = store;
    this.stage = stage;
    this.onOpenSheet = onOpenSheet;
    this.onOpenBook = onOpenBook;
    this.onModalOpenChange = onModalOpenChange;

    this.isOpen = false;
    this.activeTab = 'books'; // 'books' | 'sheets' | 'import'
    this.searchQuery = '';
    this.statusFilter = 'all'; // 'all' | 'filled' | 'empty' | 'portal'
    this.skinFilter = 'all';
    this.pageIndex = 0;
    this.selectedSheetIds = new Set();
    this.armedAction = null;
    this.feedbackMessage = '';

    // 书籍视图状态
    this.createBookTitle = '';
    this.createBookPalette = 'emerald';
    this.createBookMode = 'spread'; // 'spread' | 'empty'
    this.showShelfBooks = false;

    // 散页视图状态
    this.createSheetTitle = '';
    this.createSheetSkinId = '';
    this.showCreateSkinPopover = false;

    // 导入区状态
    this.pendingSheetFiles = [];
    this.pendingBookFiles = [];
    this.importSheetMode = 'fill-empty';
    this.importSheetSkinId = '';
    this.showImportSkinPopover = false;
    this.importBookMode = 'append';

    this._modalEl = null;
    this._saveUnsub = null;
    this._onKeyDown = (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.showCreateSkinPopover || this.showImportSkinPopover) {
          this.showCreateSkinPopover = false;
          this.showImportSkinPopover = false;
          this._render();
        } else {
          this.close();
        }
      }
    };
  }

  open(defaultTab = null) {
    if (defaultTab) this.activeTab = defaultTab;
    this.isOpen = true;
    this.armedAction = null;
    this.showCreateSkinPopover = false;
    this.showImportSkinPopover = false;
    if (!this.createSheetSkinId) {
      const catalog = this.stage?.textures?.skinCatalog || [];
      this.createSheetSkinId = catalog[4]?.skinId || catalog[0]?.skinId || '';
    }
    this.onModalOpenChange?.(true);
    window.addEventListener('keydown', this._onKeyDown);
    if (this._saveUnsub) this._saveUnsub();
    this._saveUnsub = this.store.subscribe((reason) => {
      if (reason === 'saving' || reason === 'saved' || reason === 'save-error') {
        this._syncSavePip();
      }
    });
    this._render();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.armedAction = null;
    this.showCreateSkinPopover = false;
    this.showImportSkinPopover = false;
    window.removeEventListener('keydown', this._onKeyDown);
    if (this._saveUnsub) {
      this._saveUnsub();
      this._saveUnsub = null;
    }
    this.mountRoot.innerHTML = '';
    this.mountRoot.classList.add('hidden');
    this.mountRoot.setAttribute('aria-hidden', 'true');
    this._modalEl = null;
    this.onModalOpenChange?.(false);
  }

  _setArmOrExecute(key, fn) {
    if (this.armedAction === key) {
      this.armedAction = null;
      fn();
      return;
    }
    this.armedAction = key;
    this._render();
  }

  _syncSavePip() {
    if (!this._modalEl) return;
    const pip = this._modalEl.querySelector('.subpage-save-pip');
    if (!pip) return;
    pip.classList.remove('is-saving', 'is-saved', 'is-local', 'is-error');
    if (this.store.saveState === 'saving') {
      pip.classList.add('is-saving');
      pip.title = '保存中';
    } else if (this.store.saveState === 'saved') {
      pip.classList.add('is-saved');
      pip.title = '已保存';
    } else if (this.store.saveState === 'local-only') {
      pip.classList.add('is-local');
      pip.title = '本地存储';
    } else if (this.store.saveState === 'error') {
      pip.classList.add('is-error');
      pip.title = '保存失败';
    } else {
      pip.title = this.store.isWritableDev ? '就绪' : '本地存储';
    }
  }

  _collectBookEntries({ includeAllShelf = false } = {}) {
    const entries = [];
    const seenIds = new Set();

    const floorBooks = this.stage?.tableProps?.books || [];
    for (let i = 0; i < floorBooks.length; i++) {
      const b = floorBooks[i];
      if (!b?.id || seenIds.has(b.id)) continue;
      seenIds.add(b.id);
      const wing =
        b.sourceShelfBook?.shelf?.id === 'shelf-nw'
          ? '抽自西架'
          : b.sourceShelfBook?.shelf?.id === 'shelf-ne'
            ? '抽自东架'
            : '';
      entries.push({ obj: b, locationTag: wing, isShelf: false });
    }

    const shelves = this.stage?.bookshelves || [];
    for (let s = 0; s < shelves.length; s++) {
      const shelf = shelves[s];
      const wingName = shelf.id === 'shelf-nw' ? '西翼书架' : '东翼书架';
      for (let i = 0; i < shelf.shelfBooks.length; i++) {
        const sb = shelf.shelfBooks[i];
        if (sb.isExtracted || sb.isDeleted || seenIds.has(sb.id)) continue;
        const shouldInclude = includeAllShelf || Boolean(sb.originFloorSpec) || this.store.hasBookContent(sb.id);
        if (!shouldInclude) continue;
        seenIds.add(sb.id);
        entries.push({ obj: sb, locationTag: wingName, isShelf: true });
      }
    }

    return entries;
  }

  _getFilteredSheets() {
    const sheets = this.stage?.sheets || [];
    const q = this.searchQuery.trim().toLowerCase();

    return sheets.filter((s) => {
      const id = s.sheetKey || String(s.id);
      const rec = this.store.getSheetRecord(id, { skinId: s.skinId });
      const hasContent = this.store.hasSheetContent(id);
      const activeSkinId = rec.skinId || s.skinId || '';

      if (this.statusFilter === 'filled' && !hasContent) return false;
      if (this.statusFilter === 'empty' && hasContent) return false;
      if (this.statusFilter === 'portal' && !s.isSpecialEntry) return false;
      if (this.skinFilter !== 'all' && activeSkinId !== this.skinFilter) return false;

      if (q) {
        const preview = getBlocksPlainSummary(rec.blocks, 80);
        const hay = `${id} ${rec.title || ''} ${rec.subtitle || ''} ${s.skinLabel || ''} ${preview}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  _buildSkinPickerPopover({ selectedSkinId, allowAuto = false, onSelect }) {
    const skinCatalog = this.stage?.textures?.skinCatalog || [];
    const popover = document.createElement('div');
    popover.className = 'admin-skin-popover';
    popover.addEventListener('click', (e) => e.stopPropagation());

    if (allowAuto) {
      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = `admin-skin-thumb-btn${!selectedSkinId ? ' is-current' : ''}`;
      autoBtn.setAttribute('aria-label', '自动样式');
      autoBtn.title = '自动样式';
      autoBtn.appendChild(createMiniGlyphSvg('filterAll'));
      autoBtn.addEventListener('click', () => onSelect(''));
      popover.appendChild(autoBtn);
    }

    for (let i = 0; i < skinCatalog.length; i++) {
      const sk = skinCatalog[i];
      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = `admin-skin-thumb-btn${sk.skinId === selectedSkinId ? ' is-current' : ''}`;
      thumbBtn.setAttribute('aria-label', sk.skinLabel || sk.skinId);
      thumbBtn.title = sk.skinLabel || sk.skinId;

      const img = document.createElement('img');
      img.src = sk.stationeryDataUrl || sk.skinDataUrl;
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      thumbBtn.appendChild(img);
      thumbBtn.addEventListener('click', () => onSelect(sk.skinId));
      popover.appendChild(thumbBtn);
    }
    return popover;
  }

  _renderBooksTab(body) {
    const bookEntries = this._collectBookEntries({ includeAllShelf: this.showShelfBooks });

    // 1. 顶部紧凑添书案条（全图形交互，零文字按钮）
    const createBar = document.createElement('section');
    createBar.className = 'admin-card admin-card--toolbar';

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'admin-underline-input admin-input--grow';
    titleInput.placeholder = '题写新藏书卷名...';
    titleInput.value = this.createBookTitle;
    titleInput.addEventListener('input', () => {
      this.createBookTitle = titleInput.value;
    });

    const swatchRail = document.createElement('div');
    swatchRail.className = 'admin-swatch-rail';
    for (const [k, info] of Object.entries(BOOK_COVER_PALETTES)) {
      const swatchBtn = document.createElement('button');
      swatchBtn.type = 'button';
      swatchBtn.className = `admin-leather-dot${this.createBookPalette === k ? ' is-active' : ''}`;
      swatchBtn.style.setProperty('--swatch-color', info.hex);
      swatchBtn.setAttribute('aria-label', info.label);
      swatchBtn.title = info.label;
      swatchBtn.addEventListener('click', () => {
        this.createBookPalette = k;
        this._render();
      });
      swatchRail.appendChild(swatchBtn);
    }

    const modeBtn = makeMiniBtn({
      glyph: this.createBookMode === 'spread' ? 'filterInk' : 'filterBlank',
      title: this.createBookMode === 'spread' ? '含初始两页' : '空白书',
      className: 'admin-circle-btn',
      active: this.createBookMode === 'spread',
      onClick: () => {
        this.createBookMode = this.createBookMode === 'spread' ? 'empty' : 'spread';
        this._render();
      },
    });

    const addBookBtn = makeMiniBtn({
      glyph: 'bookAdd',
      title: '新增书籍',
      className: 'admin-circle-btn admin-circle-btn--primary',
      onClick: () => {
        const title = this.createBookTitle.trim() || `新藏书卷 ${bookEntries.length + 1}`;
        this.store.createNewBook({
          title,
          paletteKey: this.createBookPalette,
          addInitialSpread: this.createBookMode === 'spread',
        });
        this.createBookTitle = '';
        this.feedbackMessage = `已添置「${title}」`;
        this._render();
      },
    });

    const divider = document.createElement('span');
    divider.className = 'admin-toolbar-sep';
    divider.setAttribute('aria-hidden', 'true');

    const shelfFilterBtn = makeMiniBtn({
      glyph: 'shelfToggle',
      title: this.showShelfBooks ? '隐藏书架书籍' : '显示书架书籍',
      className: 'admin-circle-btn',
      active: this.showShelfBooks,
      onClick: () => {
        this.showShelfBooks = !this.showShelfBooks;
        this._render();
      },
    });

    createBar.append(titleInput, swatchRail, modeBtn, addBookBtn, divider, shelfFilterBtn);

    // 2. 典籍目录清单
    const listWrap = document.createElement('section');
    listWrap.className = 'admin-ledger-list';

    bookEntries.forEach(({ obj: book, locationTag }) => {
      const rec = this.store.getBookRecord(book.id, {
        title: book.title || '',
        paletteKey: book.paletteKey || 'emerald',
        ribbonColor: book.ribbonColor || '',
      });
      const pal = BOOK_COVER_PALETTES[rec.paletteKey || book.paletteKey] || BOOK_COVER_PALETTES.emerald;
      const pageCount = rec.pages?.length || 0;
      const hasContent = this.store.hasBookContent(book.id);

      const row = document.createElement('div');
      row.className = `admin-row admin-row--book${hasContent ? ' is-filled' : ''}`;

      const spineBadge = document.createElement('span');
      spineBadge.className = 'admin-book-swatch';
      spineBadge.style.setProperty('--spine-hex', pal.hex);
      spineBadge.style.setProperty('--ribbon-hex', rec.ribbonColor || pal.ribbon);
      spineBadge.setAttribute('aria-hidden', 'true');

      const info = document.createElement('div');
      info.className = 'admin-row__info admin-row__info--clickable';
      info.title = '打开';
      info.addEventListener('click', () => {
        this.close();
        this.onOpenBook?.(book);
      });

      const nameLine = document.createElement('div');
      nameLine.className = 'admin-row__title';
      nameLine.textContent = rec.title || book.id;

      const subLine = document.createElement('div');
      subLine.className = 'admin-row__meta';
      const metaParts = [pal.label, hasContent ? `${pageCount}p` : '留白'];
      if (locationTag) metaParts.push(locationTag);
      subLine.textContent = metaParts.join(' · ');

      info.append(nameLine, subLine);

      const acts = document.createElement('div');
      acts.className = 'admin-row__actions';

      const openBtn = makeMiniBtn({
        glyph: 'openBook',
        title: '打开',
        className: 'admin-circle-btn admin-circle-btn--primary',
        onClick: () => {
          this.close();
          this.onOpenBook?.(book);
        },
      });

      const locateBtn = makeMiniBtn({
        glyph: 'compass',
        title: '定位',
        className: 'admin-circle-btn',
        onClick: () => {
          this.close();
          this.stage?.locateBook?.(book.id);
        },
      });

      const clearKey = `clear-book-${book.id}`;
      const clearBtn = makeMiniBtn({
        glyph: 'eraser',
        title: this.armedAction === clearKey ? '确认清空' : '清空内容',
        className: 'admin-circle-btn',
        armed: this.armedAction === clearKey,
        disabled: !hasContent,
        onClick: () => {
          this._setArmOrExecute(clearKey, () => {
            this.store.clearBookPages(book.id);
            this.feedbackMessage = `已清空「${rec.title || book.id}」`;
            this._render();
          });
        },
      });

      const delKey = `del-book-${book.id}`;
      const delBtn = makeMiniBtn({
        glyph: 'trash',
        title: this.armedAction === delKey ? '确认删除' : '删除',
        className: 'admin-circle-btn admin-circle-btn--danger',
        armed: this.armedAction === delKey,
        onClick: () => {
          this._setArmOrExecute(delKey, () => {
            this.store.deleteBook(book.id);
            this.feedbackMessage = `已移除「${rec.title || book.id}」`;
            this._render();
          });
        },
      });

      acts.append(openBtn, locateBtn, clearBtn, delBtn);
      row.append(spineBadge, info, acts);
      listWrap.appendChild(row);
    });

    body.append(createBar, listWrap);
  }

  _renderSheetsTab(body) {
    const skinCatalog = this.stage?.textures?.skinCatalog || [];
    const skinMap = this.stage?.textures?.skinMap || {};
    const activeSkin = skinMap[this.createSheetSkinId] || skinCatalog[4] || skinCatalog[0];

    // 1. 顶部新建散页条 + 纸纹缩略图选择器（零文字按钮）
    const createBar = document.createElement('section');
    createBar.className = 'admin-card admin-card--toolbar admin-card--relative';

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'admin-underline-input admin-input--grow';
    titleInput.placeholder = '题写新散页标题...';
    titleInput.value = this.createSheetTitle;
    titleInput.addEventListener('input', () => {
      this.createSheetTitle = titleInput.value;
    });

    const skinAnchor = document.createElement('div');
    skinAnchor.className = 'admin-skin-anchor';

    const skinBtn = document.createElement('button');
    skinBtn.type = 'button';
    skinBtn.className = `admin-skin-trigger${this.showCreateSkinPopover ? ' is-active' : ''}`;
    skinBtn.setAttribute('aria-label', activeSkin?.skinLabel || '纸张样式');
    skinBtn.title = activeSkin?.skinLabel || '纸张样式';
    if (activeSkin?.stationeryDataUrl || activeSkin?.skinDataUrl) {
      const thumbImg = document.createElement('img');
      thumbImg.src = activeSkin.stationeryDataUrl || activeSkin.skinDataUrl;
      thumbImg.alt = '';
      thumbImg.setAttribute('aria-hidden', 'true');
      skinBtn.appendChild(thumbImg);
    }
    skinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.showCreateSkinPopover = !this.showCreateSkinPopover;
      this.showImportSkinPopover = false;
      this._render();
    });
    skinAnchor.appendChild(skinBtn);

    if (this.showCreateSkinPopover) {
      skinAnchor.appendChild(
        this._buildSkinPickerPopover({
          selectedSkinId: this.createSheetSkinId,
          allowAuto: false,
          onSelect: (nextId) => {
            this.createSheetSkinId = nextId;
            this.showCreateSkinPopover = false;
            this._render();
          },
        }),
      );
    }

    const addSheetBtn = makeMiniBtn({
      glyph: 'leafAdd',
      title: '新增纸张',
      className: 'admin-circle-btn admin-circle-btn--primary',
      onClick: () => {
        const title = this.createSheetTitle.trim() || '新建手稿单页';
        this.store.createNewSheet({
          skinId: this.createSheetSkinId,
          title,
        });
        this.createSheetTitle = '';
        this.showCreateSkinPopover = false;
        this.feedbackMessage = `已落置「${title}」`;
        this._render();
      },
    });

    createBar.append(titleInput, skinAnchor, addSheetBtn);

    // 2. 检视与筛选栏
    const filterCard = document.createElement('section');
    filterCard.className = 'admin-card';

    const fRow = document.createElement('div');
    fRow.className = 'admin-filter-bar';

    const searchWrap = document.createElement('div');
    searchWrap.className = 'admin-search-wrap';
    searchWrap.appendChild(createMiniGlyphSvg('searchLens'));

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'admin-underline-input admin-search-input';
    searchInput.placeholder = '检索题名、墨迹摘要或纸纹...';
    searchInput.value = this.searchQuery;
    searchInput.addEventListener('input', () => {
      this.searchQuery = searchInput.value;
      this.pageIndex = 0;
      this._renderSheetsListOnly(listMount);
    });
    searchWrap.appendChild(searchInput);

    const statusBtnsWrap = document.createElement('div');
    statusBtnsWrap.className = 'admin-icon-group';
    for (const [val, glyph, tip] of [
      ['all', 'filterAll', '全部'],
      ['filled', 'filterInk', '已写'],
      ['empty', 'filterBlank', '空白'],
      ['portal', 'filterPortal', '入口'],
    ]) {
      statusBtnsWrap.appendChild(
        makeMiniBtn({
          glyph,
          title: tip,
          className: 'admin-circle-btn',
          active: this.statusFilter === val,
          onClick: () => {
            this.statusFilter = val;
            this.pageIndex = 0;
            this._renderSheetsListOnly(listMount);
            Array.from(statusBtnsWrap.children).forEach((el, idx) => {
              const keys = ['all', 'filled', 'empty', 'portal'];
              el.classList.toggle('is-active', keys[idx] === val);
            });
          },
        }),
      );
    }

    const batchGroup = document.createElement('div');
    batchGroup.className = 'admin-batch-group';

    if (this.selectedSheetIds.size > 0) {
      const selCountBadge = document.createElement('span');
      selCountBadge.className = 'admin-badge-count';
      selCountBadge.textContent = String(this.selectedSheetIds.size);
      batchGroup.appendChild(selCountBadge);
    }

    const bKey = 'batch-del-sheets';
    const batchDelBtn = makeMiniBtn({
      glyph: 'trash',
      title:
        this.armedAction === bKey
          ? `确认删除 (${this.selectedSheetIds.size})`
          : `删除选中 (${this.selectedSheetIds.size})`,
      className: 'admin-circle-btn admin-circle-btn--danger',
      armed: this.armedAction === bKey,
      disabled: this.selectedSheetIds.size === 0,
      onClick: () => {
        if (this.selectedSheetIds.size === 0) return;
        this._setArmOrExecute(bKey, () => {
          const cnt = this.store.batchDeleteSheets(Array.from(this.selectedSheetIds));
          this.selectedSheetIds.clear();
          this.feedbackMessage = `已移除 ${cnt} 张散页`;
          this._render();
        });
      },
    });
    batchGroup.appendChild(batchDelBtn);

    fRow.append(searchWrap, statusBtnsWrap, batchGroup);

    const listMount = document.createElement('div');
    listMount.className = 'admin-sheets-mount';
    filterCard.append(fRow, listMount);

    this._renderSheetsListOnly(listMount);
    body.append(createBar, filterCard);
  }

  _renderSheetsListOnly(listMount) {
    listMount.innerHTML = '';
    const skinMap = this.stage?.textures?.skinMap || {};
    const filtered = this._getFilteredSheets();
    const totalPages = Math.max(1, Math.ceil(filtered.length / SHEETS_PER_PAGE));
    this.pageIndex = Math.min(this.pageIndex, totalPages - 1);

    const start = this.pageIndex * SHEETS_PER_PAGE;
    const slice = filtered.slice(start, start + SHEETS_PER_PAGE);

    const summaryBar = document.createElement('div');
    summaryBar.className = 'admin-list-summary';
    summaryBar.textContent = `${filtered.length}`;
    listMount.appendChild(summaryBar);

    const gridWrap = document.createElement('div');
    gridWrap.className = 'admin-sheets-grid';

    if (slice.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'admin-empty';
      empty.textContent = '空';
      gridWrap.appendChild(empty);
    }

    slice.forEach((sheet) => {
      const id = sheet.sheetKey || String(sheet.id);
      const rec = this.store.getSheetRecord(id, { skinId: sheet.skinId });
      const activeSkinId = rec.skinId || sheet.skinId || '';
      const skinInfo = skinMap[activeSkinId];
      const hasContent = this.store.hasSheetContent(id);
      const preview = getBlocksPlainSummary(rec.blocks, 36);

      const card = document.createElement('div');
      card.className = `admin-sheet-card${hasContent ? ' is-filled' : ''}`;

      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'admin-checkbox';
      check.checked = this.selectedSheetIds.has(id);
      check.addEventListener('change', () => {
        if (check.checked) this.selectedSheetIds.add(id);
        else this.selectedSheetIds.delete(id);
        this.armedAction = null;
        this._render();
      });

      const thumb = document.createElement('img');
      thumb.className = 'admin-skin-thumb admin-skin-thumb--lg';
      thumb.alt = '';
      thumb.setAttribute('aria-hidden', 'true');
      const thumbSrc = skinInfo?.stationeryDataUrl || skinInfo?.skinDataUrl;
      if (thumbSrc) thumb.src = thumbSrc;

      const info = document.createElement('div');
      info.className = 'admin-row__info admin-row__info--clickable';
      info.title = '打开';
      info.addEventListener('click', () => {
        this.close();
        this.onOpenSheet?.(sheet);
      });

      const titleLine = document.createElement('div');
      titleLine.className = 'admin-row__title';
      titleLine.textContent = rec.title || id;

      const metaLine = document.createElement('div');
      metaLine.className = 'admin-row__meta';
      metaLine.textContent = preview || skinInfo?.skinLabel || sheet.skinLabel || '';

      info.append(titleLine, metaLine);

      const acts = document.createElement('div');
      acts.className = 'admin-row__actions';

      const openBtn = makeMiniBtn({
        glyph: 'openBook',
        title: '打开',
        className: 'admin-circle-btn admin-circle-btn--primary',
        onClick: () => {
          this.close();
          this.onOpenSheet?.(sheet);
        },
      });

      const locBtn = makeMiniBtn({
        glyph: 'compass',
        title: '定位',
        className: 'admin-circle-btn',
        onClick: () => {
          this.close();
          this.stage?.locateSheet?.(id);
        },
      });

      const dKey = `del-sheet-${id}`;
      const delBtn = makeMiniBtn({
        glyph: 'trash',
        title: this.armedAction === dKey ? '确认删除' : '删除',
        className: 'admin-circle-btn admin-circle-btn--danger',
        armed: this.armedAction === dKey,
        onClick: () => {
          this._setArmOrExecute(dKey, () => {
            this.selectedSheetIds.delete(id);
            this.store.deleteSheet(id);
            this.feedbackMessage = `已移除 ${id}`;
            this._render();
          });
        },
      });

      acts.append(openBtn, locBtn, delBtn);
      card.append(check, thumb, info, acts);
      gridWrap.appendChild(card);
    });

    listMount.appendChild(gridWrap);

    if (totalPages > 1) {
      const pager = document.createElement('div');
      pager.className = 'admin-pager';

      const prevBtn = makeMiniBtn({
        glyph: 'chevronLeft',
        title: '上一页',
        className: 'admin-circle-btn',
        disabled: this.pageIndex <= 0,
        onClick: () => {
          this.pageIndex--;
          this._renderSheetsListOnly(listMount);
        },
      });

      const pageSpan = document.createElement('span');
      pageSpan.className = 'admin-pager__label';
      pageSpan.textContent = `${this.pageIndex + 1} / ${totalPages}`;

      const nextBtn = makeMiniBtn({
        glyph: 'chevronRight',
        title: '下一页',
        className: 'admin-circle-btn',
        disabled: this.pageIndex >= totalPages - 1,
        onClick: () => {
          this.pageIndex++;
          this._renderSheetsListOnly(listMount);
        },
      });

      pager.append(prevBtn, pageSpan, nextBtn);
      listMount.appendChild(pager);
    }
  }

  _renderImportTab(body) {
    const skinMap = this.stage?.textures?.skinMap || {};
    const bookEntries = this._collectBookEntries({ includeAllShelf: this.showShelfBooks });
    const vaultGrid = document.createElement('div');
    vaultGrid.className = 'admin-vault-grid';

    // 1. 散页手稿导入卡片
    const sheetCard = document.createElement('section');
    sheetCard.className = 'admin-card admin-card--relative';

    const sHead = document.createElement('div');
    sHead.className = 'admin-card__head';
    const sTitle = document.createElement('h3');
    sTitle.className = 'admin-card__title';
    sTitle.textContent = '散页文稿灌入';
    const sFileCount = document.createElement('span');
    sFileCount.className = 'admin-file-hint';
    sFileCount.textContent = this.pendingSheetFiles.length > 0 ? `${this.pendingSheetFiles.length} 文件` : '';
    sHead.append(sTitle, sFileCount);

    const sToolbar = document.createElement('div');
    sToolbar.className = 'admin-filter-bar';

    const sFileInput = document.createElement('input');
    sFileInput.type = 'file';
    sFileInput.multiple = true;
    sFileInput.accept = '.md,.markdown,.txt,text/plain,text/markdown';
    sFileInput.hidden = true;
    sFileInput.addEventListener('change', async () => {
      const files = Array.from(sFileInput.files || []);
      const loaded = [];
      for (const f of files) {
        loaded.push({ title: f.name.replace(/\.[^.]+$/, ''), markdown: await f.text() });
      }
      this.pendingSheetFiles = loaded;
      sFileCount.textContent = loaded.length > 0 ? `${loaded.length} 文件` : '';
    });

    const sPickBtn = makeMiniBtn({
      glyph: 'folderOpen',
      title: '选择文件',
      className: 'admin-circle-btn',
      onClick: () => sFileInput.click(),
    });

    const sModeBtn = makeMiniBtn({
      glyph: this.importSheetMode === 'fill-empty' ? 'filterInk' : 'leafAdd',
      title: this.importSheetMode === 'fill-empty' ? '填入空白' : '全部新建',
      className: 'admin-circle-btn',
      active: this.importSheetMode === 'fill-empty',
      onClick: () => {
        this.importSheetMode = this.importSheetMode === 'fill-empty' ? 'create-new' : 'fill-empty';
        this._render();
      },
    });

    const importSkinAnchor = document.createElement('div');
    importSkinAnchor.className = 'admin-skin-anchor';
    const curImportSkin = this.importSheetSkinId ? skinMap[this.importSheetSkinId] : null;
    const importSkinBtn = document.createElement('button');
    importSkinBtn.type = 'button';
    importSkinBtn.className = `admin-skin-trigger${this.showImportSkinPopover ? ' is-active' : ''}`;
    importSkinBtn.setAttribute('aria-label', curImportSkin?.skinLabel || '自动样式');
    importSkinBtn.title = curImportSkin ? curImportSkin.skinLabel : '自动样式';
    if (curImportSkin?.stationeryDataUrl || curImportSkin?.skinDataUrl) {
      const img = document.createElement('img');
      img.src = curImportSkin.stationeryDataUrl || curImportSkin.skinDataUrl;
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      importSkinBtn.appendChild(img);
    } else {
      importSkinBtn.appendChild(createMiniGlyphSvg('filterAll'));
    }
    importSkinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.showImportSkinPopover = !this.showImportSkinPopover;
      this.showCreateSkinPopover = false;
      this._render();
    });
    importSkinAnchor.appendChild(importSkinBtn);

    if (this.showImportSkinPopover) {
      importSkinAnchor.appendChild(
        this._buildSkinPickerPopover({
          selectedSkinId: this.importSheetSkinId,
          allowAuto: true,
          onSelect: (nextId) => {
            this.importSheetSkinId = nextId;
            this.showImportSkinPopover = false;
            this._render();
          },
        }),
      );
    }

    const sPaste = document.createElement('textarea');
    sPaste.className = 'admin-textarea';
    sPaste.rows = 6;
    sPaste.placeholder = '# 第一篇散页\n正文...\n\n===\n\n# 第二篇散页\n> 引语';

    const sRunBtn = makeMiniBtn({
      glyph: 'importRun',
      title: '导入',
      className: 'admin-circle-btn admin-circle-btn--primary',
      onClick: () => {
        const entries = [...this.pendingSheetFiles];
        const rawPaste = sPaste.value.trim();
        if (rawPaste) {
          const chunks = rawPaste
            .split(/\n\s*={3,}\s*\n/)
            .map((c) => c.trim())
            .filter(Boolean);
          chunks.forEach((md, idx) => entries.push({ title: `批量文稿 ${idx + 1}`, markdown: md }));
        }
        if (entries.length === 0) {
          this.feedbackMessage = '请先选取文稿或输入内容';
          this._render();
          return;
        }
        const availableSheetIds = (this.stage?.sheets || []).map((s) => s.sheetKey || String(s.id));
        const { updatedIds, createdIds } = this.store.batchImportToSheets(entries, {
          mode: this.importSheetMode,
          defaultSkinId: this.importSheetSkinId,
          availableSheetIds,
        });
        this.pendingSheetFiles = [];
        this.feedbackMessage = `已填入 ${updatedIds.length} 张 · 新建 ${createdIds.length} 张`;
        this._render();
      },
    });

    sToolbar.append(sPickBtn, sFileInput, sModeBtn, importSkinAnchor, sRunBtn);
    sheetCard.append(sHead, sToolbar, sPaste);

    // 2. 书籍长文分页灌入卡片
    const bookCard = document.createElement('section');
    bookCard.className = 'admin-card';

    const bHead = document.createElement('div');
    bHead.className = 'admin-card__head';
    const bTitle = document.createElement('h3');
    bTitle.className = 'admin-card__title';
    bTitle.textContent = '典籍自动分页';
    const bFileHint = document.createElement('span');
    bFileHint.className = 'admin-file-hint';
    bFileHint.textContent = this.pendingBookFiles.length > 0 ? `${this.pendingBookFiles.length} 文件` : '';
    bHead.append(bTitle, bFileHint);

    const bToolbar = document.createElement('div');
    bToolbar.className = 'admin-filter-bar';

    const bTargetSel = document.createElement('select');
    bTargetSel.className = 'admin-select admin-input--grow';
    for (const { obj: b } of bookEntries) {
      const rec = this.store.getBookRecord(b.id, { title: b.title || '' });
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = `${rec.title || b.id} · ${rec.pages?.length || 0}p`;
      bTargetSel.appendChild(opt);
    }
    const newOpt = document.createElement('option');
    newOpt.value = '__new_book__';
    newOpt.textContent = '+ 新建精装书并灌入';
    bTargetSel.appendChild(newOpt);

    const bFileInput = document.createElement('input');
    bFileInput.type = 'file';
    bFileInput.multiple = true;
    bFileInput.accept = '.md,.markdown,.txt,text/plain,text/markdown';
    bFileInput.hidden = true;
    bFileInput.addEventListener('change', async () => {
      const files = Array.from(bFileInput.files || []);
      const texts = [];
      for (const f of files) {
        texts.push(await f.text());
      }
      this.pendingBookFiles = texts;
      bFileHint.textContent = texts.length > 0 ? `${texts.length} 文件` : '';
    });

    const bPickBtn = makeMiniBtn({
      glyph: 'folderOpen',
      title: '选择文件',
      className: 'admin-circle-btn',
      onClick: () => bFileInput.click(),
    });

    const bModeBtn = makeMiniBtn({
      glyph: this.importBookMode === 'append' ? 'leafAdd' : 'eraser',
      title: this.importBookMode === 'append' ? '追加到末尾' : '覆盖原有页',
      className: 'admin-circle-btn',
      active: this.importBookMode === 'append',
      onClick: () => {
        this.importBookMode = this.importBookMode === 'append' ? 'replace' : 'append';
        this._render();
      },
    });

    const bPaste = document.createElement('textarea');
    bPaste.className = 'admin-textarea';
    bPaste.rows = 6;
    bPaste.placeholder = '## 第一章\n正文...\n\n===\n\n## 第二章\n正文...';

    const bRunBtn = makeMiniBtn({
      glyph: 'importRun',
      title: '导入书籍',
      className: 'admin-circle-btn admin-circle-btn--primary',
      onClick: () => {
        const docs = [...this.pendingBookFiles];
        if (bPaste.value.trim()) docs.push(bPaste.value.trim());
        if (docs.length === 0) {
          this.feedbackMessage = '请先选取文档或输入章节内容';
          this._render();
          return;
        }
        let targetBookId = bTargetSel.value;
        if (targetBookId === '__new_book__') {
          const created = this.store.createNewBook({
            title: '新编藏书卷',
            addInitialSpread: false,
          });
          targetBookId = created.id;
        }
        const addedCount = this.store.batchImportToBook(targetBookId, docs, { mode: this.importBookMode });
        this.pendingBookFiles = [];
        this.feedbackMessage = `已写入 ${addedCount} 页`;
        this._render();
      },
    });

    bToolbar.append(bTargetSel, bPickBtn, bFileInput, bModeBtn, bRunBtn);
    bookCard.append(bHead, bToolbar, bPaste);

    vaultGrid.append(sheetCard, bookCard);

    // 3. 工程直写与 JSON 备份操作栏
    const backupCard = document.createElement('section');
    backupCard.className = 'admin-card admin-card--toolbar';

    const vaultLabel = document.createElement('span');
    vaultLabel.className = 'admin-file-hint admin-input--grow';
    vaultLabel.textContent = this.store.isWritableDev ? 'library-content.json' : 'local-storage';

    const flushBtn = makeMiniBtn({
      glyph: 'syncSave',
      title: '保存',
      className: 'admin-circle-btn',
      onClick: async () => {
        const r = await this.store.flushSave();
        this.feedbackMessage = r?.localOnly ? '已暂存本地' : r?.ok ? '已写入工程文件' : '写入失败';
        this._render();
      },
    });

    const exportBtn = makeMiniBtn({
      glyph: 'exportJson',
      title: '导出 JSON',
      className: 'admin-circle-btn',
      onClick: () => {
        const blob = new Blob([this.store.exportFullJson()], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'library-content.json';
        a.click();
        URL.revokeObjectURL(url);
      },
    });

    const importJsonInput = document.createElement('input');
    importJsonInput.type = 'file';
    importJsonInput.accept = '.json,application/json';
    importJsonInput.hidden = true;
    importJsonInput.addEventListener('change', async () => {
      const f = importJsonInput.files?.[0];
      if (!f) return;
      try {
        const txt = await f.text();
        this.store.importFullJson(txt);
        await this.store.flushSave();
        this.feedbackMessage = '已从 JSON 恢复数据';
      } catch (err) {
        this.feedbackMessage = `格式错误：${err?.message || ''}`;
      }
      this._render();
    });

    const importJsonBtn = makeMiniBtn({
      glyph: 'restoreJson',
      title: '导入 JSON',
      className: 'admin-circle-btn',
      onClick: () => importJsonInput.click(),
    });

    backupCard.append(vaultLabel, flushBtn, exportBtn, importJsonBtn, importJsonInput);
    body.append(vaultGrid, backupCard);
  }

  _render() {
    this.mountRoot.innerHTML = '';
    this.mountRoot.classList.remove('hidden');
    this.mountRoot.setAttribute('aria-hidden', 'false');

    const modal = document.createElement('div');
    modal.className = 'subpage-modal subpage-modal--admin subpage-modal--open';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', '内容管理');

    const backdrop = document.createElement('div');
    backdrop.className = 'subpage-modal__backdrop';
    backdrop.addEventListener('click', () => this.close());
    modal.appendChild(backdrop);

    const panel = document.createElement('div');
    panel.className = 'admin-panel';
    panel.addEventListener('click', () => {
      if (this.showCreateSkinPopover || this.showImportSkinPopover) {
        this.showCreateSkinPopover = false;
        this.showImportSkinPopover = false;
        this._render();
      }
    });

    const header = document.createElement('header');
    header.className = 'admin-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'admin-header__title-wrap';
    const pip = document.createElement('span');
    pip.className = 'subpage-save-pip';
    pip.setAttribute('aria-hidden', 'true');
    const h2 = document.createElement('h2');
    h2.textContent = '典藏目录';
    titleWrap.append(pip, h2);

    const tabs = document.createElement('nav');
    tabs.className = 'admin-tabs';
    for (const [key, emblem, label] of [
      ['books', 'tabBooks', '书籍'],
      ['sheets', 'tabSheets', '散页'],
      ['import', 'tabVault', '导入与备份'],
    ]) {
      tabs.appendChild(
        makeEmblemBtn({
          emblem,
          title: label,
          className: 'admin-emblem-tab',
          active: this.activeTab === key,
          onClick: () => {
            this.activeTab = key;
            this.armedAction = null;
            this.showCreateSkinPopover = false;
            this.showImportSkinPopover = false;
            this._render();
          },
        }),
      );
    }

    const closeBtn = makeEmblemBtn({
      emblem: 'closeCross',
      title: '关闭 (Esc)',
      className: 'admin-emblem-tab admin-emblem-tab--close',
      onClick: () => this.close(),
    });

    header.append(titleWrap, tabs, closeBtn);

    const body = document.createElement('div');
    body.className = 'admin-body';

    if (this.feedbackMessage) {
      const banner = document.createElement('div');
      banner.className = 'admin-feedback-banner';
      banner.textContent = this.feedbackMessage;
      body.appendChild(banner);
    }

    if (this.activeTab === 'books') this._renderBooksTab(body);
    else if (this.activeTab === 'sheets') this._renderSheetsTab(body);
    else this._renderImportTab(body);

    panel.append(header, body);
    modal.appendChild(panel);
    this.mountRoot.appendChild(modal);
    this._modalEl = modal;
    this._syncSavePip();
  }
}
