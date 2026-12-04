import gsap from 'gsap';
import { PageFlip } from 'page-flip/dist/js/page-flip.module.js';
import { BOOK_COVER_PALETTES } from '../content/LibraryStore.js';
import { mountBlockEditor, renderBlocksReadOnly } from './BlockEditor.js';
import { createEmblemSvg, createMiniGlyphSvg } from './subpageIcons.js';

export class SubpageBookModal {
  constructor(mountRoot, { store, sceneManager, onModalOpenChange }) {
    this.mountRoot = mountRoot;
    this.store = store;
    this.sceneManager = sceneManager;
    this.onModalOpenChange = onModalOpenChange;

    this.activeBook = null;
    this.activeBookId = null;
    this.leatherGrainDataUrl = '';
    this.spreadIndex = 0;
    this.isOpen = false;
    this.isClosing = false;
    this.isEditing = false;
    this.showSpreadDots = false;
    this.confirmDeleteBookArmed = false;

    this.modalEl = null;
    this.stageEl = null;
    this.coverEl = null;
    this.spreadShellEl = null;
    this.flipLayerEl = null;
    this.editLayerEl = null;
    this.stackLeftEl = null;
    this.stackRightEl = null;
    this.dotsBarEl = null;
    this.emblemRailEl = null;

    this.pageFlip = null;
    this._flipHostEl = null;
    this._openTween = null;
    this._closeTween = null;
    this._resizeTimer = null;
    this._unsubscribeStore = null;

    this._onResize = () => {
      if (!this.isOpen || this.isClosing || this.isEditing) return;
      if (this._resizeTimer) window.clearTimeout(this._resizeTimer);
      this._resizeTimer = window.setTimeout(() => {
        if (this.isOpen && !this.isClosing && !this.isEditing) {
          this._mountReadFlipEngine(this.store.getBookRecord(this.activeBookId));
        }
      }, 180);
    };

    this._onKeyDown = (e) => {
      if (!this.isOpen || this.isClosing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!this.isEditing && this.pageFlip) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          this.flipSpread(1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          this.flipSpread(-1);
        }
      }
    };
  }

  open({ book, originScreenPos = null, leatherGrainDataUrl = '' }) {
    if (!book) return;
    this._cancelTweens();
    this._destroyPageFlip();

    this.activeBook = book;
    this.activeBookId = book.id;
    this.leatherGrainDataUrl = leatherGrainDataUrl || '';
    this.spreadIndex = 0;
    this.isOpen = true;
    this.isClosing = false;
    this.showSpreadDots = false;
    this.confirmDeleteBookArmed = false;
    this.isEditing = false;

    const resolvedOriginPose = originScreenPos || book.getProjectedScreenPose?.(this.sceneManager) || null;
    if (Number.isFinite(book.currentPos?.x) && Number.isFinite(book.currentPos?.y)) {
      this.sceneManager?.focusOnWorldPoint(book.currentPos.x, book.currentPos.y, -2.05);
    }
    this.onModalOpenChange?.(true);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('resize', this._onResize);

    this._mountDom(resolvedOriginPose);

    if (this._unsubscribeStore) this._unsubscribeStore();
    this._unsubscribeStore = this.store.subscribe((reason) => {
      if (reason === 'saving' || reason === 'saved' || reason === 'save-error') {
        this._syncSavePip();
      }
    });
  }

  _cancelTweens() {
    if (this._openTween) {
      this._openTween.kill();
      this._openTween = null;
    }
    if (this._closeTween) {
      this._closeTween.kill();
      this._closeTween = null;
    }
    if (this._resizeTimer) {
      window.clearTimeout(this._resizeTimer);
      this._resizeTimer = null;
    }
  }

  _destroyPageFlip() {
    if (this.pageFlip) {
      try {
        const render = this.pageFlip.getRender?.();
        if (render) render.render = () => {};
        this.pageFlip.destroy();
      } catch {
        // 忽略已卸载 DOM 引起的清理异常
      }
      this.pageFlip = null;
    }
    if (this._flipHostEl) {
      this._flipHostEl.remove();
      this._flipHostEl = null;
    }
  }

  _getTotalSpreads(record) {
    return Math.max(1, Math.ceil((record?.pages?.length || 0) / 2));
  }

  _normalizeAngleDeg(deg) {
    if (!Number.isFinite(deg)) return 0;
    let d = ((deg + 180) % 360 + 360) % 360 - 180;
    if (d > 48) d -= 180;
    if (d < -48) d += 180;
    return Math.max(-28, Math.min(28, d));
  }

  _syncSavePip() {
    if (!this.modalEl) return;
    const pip = this.modalEl.querySelector('.subpage-save-pip');
    if (!pip) return;
    pip.classList.remove('is-saving', 'is-saved', 'is-local', 'is-error');
    if (!this.store.canEdit) {
      pip.title = '只读';
      return;
    }
    if (this.store.saveState === 'saving') {
      pip.classList.add('is-saving');
      pip.title = '保存中';
    } else if (this.store.saveState === 'saved') {
      pip.classList.add('is-saved');
      pip.title = '已保存';
    } else if (this.store.saveState === 'local-only') {
      pip.classList.add('is-local');
      pip.title = '已缓存';
    } else if (this.store.saveState === 'error') {
      pip.classList.add('is-error');
      pip.title = '保存失败';
    } else {
      pip.title = '就绪';
    }
  }

  _applyCoverTheme(record) {
    if (!this.modalEl) return;
    const pal = BOOK_COVER_PALETTES[record.paletteKey || 'emerald'] || BOOK_COVER_PALETTES.emerald;
    this.modalEl.style.setProperty('--book-cover-color', pal.hex);
    this.modalEl.style.setProperty('--book-ribbon-color', record.ribbonColor || pal.ribbon);
  }

  _syncThicknessAndDots(totalSpreads) {
    const t = totalSpreads > 1 ? this.spreadIndex / (totalSpreads - 1) : 0.5;
    const leftW = Math.round(5 + t * 15);
    const rightW = Math.round(20 - t * 15);
    if (this.stackLeftEl) this.stackLeftEl.style.width = `${leftW}px`;
    if (this.stackRightEl) this.stackRightEl.style.width = `${rightW}px`;

    if (this.dotsBarEl) {
      const dots = this.dotsBarEl.querySelectorAll('.book-spread-dot');
      dots.forEach((btn, idx) => {
        btn.classList.toggle('is-current', idx === this.spreadIndex);
      });
    }
  }

  flipSpread(delta) {
    if (!this.isOpen || this.isClosing || this.isEditing || !this.pageFlip) return;
    const record = this.store.getBookRecord(this.activeBookId);
    const totalSpreads = this._getTotalSpreads(record);
    const nextSpread = this.spreadIndex + delta;
    if (nextSpread < 0 || nextSpread >= totalSpreads) return;
    if (delta > 0) this.pageFlip.flipNext('bottom');
    else this.pageFlip.flipPrev('bottom');
  }

  _mountDom(originScreenPos = null) {
    this.mountRoot.innerHTML = '';
    this.mountRoot.classList.remove('hidden');
    this.mountRoot.setAttribute('aria-hidden', 'false');

    const record = this.store.getBookRecord(this.activeBookId, {
      title: this.activeBook?.title || '',
      paletteKey: this.activeBook?.paletteKey || 'emerald',
      ribbonColor: this.activeBook?.ribbonColor || '',
    });
    const totalSpreads = this._getTotalSpreads(record);
    this.spreadIndex = Math.min(this.spreadIndex, totalSpreads - 1);

    const modal = document.createElement('div');
    modal.className = 'subpage-modal subpage-modal--book';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', record.title || '书籍阅读');
    this.modalEl = modal;
    this._applyCoverTheme(record);

    const backdrop = document.createElement('div');
    backdrop.className = 'subpage-modal__backdrop';
    backdrop.addEventListener('click', () => this.close());
    modal.appendChild(backdrop);

    const stage = document.createElement('div');
    stage.className = 'book-modal-stage';
    stage.addEventListener('click', (e) => e.stopPropagation());
    this.stageEl = stage;

    // 精装硬壳大书实体构造
    const coverVolume = document.createElement('div');
    coverVolume.className = 'book-volume-cover';
    this.coverEl = coverVolume;

    const leatherOverlay = document.createElement('div');
    leatherOverlay.className = 'book-cover-leather';
    leatherOverlay.setAttribute('aria-hidden', 'true');
    if (this.leatherGrainDataUrl) {
      leatherOverlay.style.backgroundImage = `url("${this.leatherGrainDataUrl}")`;
    }

    const tooledFrame = document.createElement('div');
    tooledFrame.className = 'book-cover-tooled-frame';
    tooledFrame.setAttribute('aria-hidden', 'true');

    const headbandTop = document.createElement('div');
    headbandTop.className = 'book-headband book-headband--top';
    headbandTop.setAttribute('aria-hidden', 'true');

    const headbandBottom = document.createElement('div');
    headbandBottom.className = 'book-headband book-headband--bottom';
    headbandBottom.setAttribute('aria-hidden', 'true');

    // 可点击垂坠丝绸书签带（纯图形无文字按钮，点击收放微缩跨页圆点进度轨）
    const ribbonBtn = document.createElement('button');
    ribbonBtn.type = 'button';
    ribbonBtn.className = 'book-volume-ribbon';
    ribbonBtn.setAttribute('aria-label', '页码索引');
    ribbonBtn.title = '页码索引';
    ribbonBtn.addEventListener('click', () => {
      this.showSpreadDots = !this.showSpreadDots;
      ribbonBtn.classList.toggle('is-open', this.showSpreadDots);
      this._renderSpreadDots(this.store.getBookRecord(this.activeBookId));
    });

    const stackLeft = document.createElement('div');
    stackLeft.className = 'book-stack-edge book-stack-edge--left';
    this.stackLeftEl = stackLeft;

    const stackRight = document.createElement('div');
    stackRight.className = 'book-stack-edge book-stack-edge--right';
    this.stackRightEl = stackRight;

    const spreadShell = document.createElement('div');
    spreadShell.className = 'book-spread-shell';
    this.spreadShellEl = spreadShell;

    const flipLayer = document.createElement('div');
    flipLayer.className = 'book-flip-layer';
    this.flipLayerEl = flipLayer;

    const editLayer = document.createElement('div');
    editLayer.className = 'book-edit-layer hidden';
    this.editLayerEl = editLayer;

    spreadShell.append(flipLayer, editLayer);
    coverVolume.append(
      leatherOverlay,
      tooledFrame,
      headbandTop,
      headbandBottom,
      stackLeft,
      spreadShell,
      stackRight,
      ribbonBtn,
    );

    const dotsBar = document.createElement('div');
    dotsBar.className = 'book-spread-dots hidden';
    this.dotsBarEl = dotsBar;

    stage.append(coverVolume, dotsBar);

    if (this.store.canEdit) {
      const emblemRail = document.createElement('div');
      emblemRail.className = 'subpage-floating-emblems subpage-floating-emblems--book';
      stage.appendChild(emblemRail);
      this.emblemRailEl = emblemRail;
      this._renderEmblemRail(record);
    }

    modal.appendChild(stage);
    this.mountRoot.appendChild(modal);

    this._syncThicknessAndDots(totalSpreads);
    this._syncSavePip();

    // 在首帧排布后立即初始化 StPageFlip 或同尺寸编辑层，并与 GSAP FLIP 入场无缝衔接
    window.requestAnimationFrame(() => {
      if (!this.isOpen || !this.stageEl || !this.coverEl) return;
      backdrop.classList.add('is-visible');

      if (this.isEditing && this.store.canEdit) {
        this._showEditLayer(record);
      } else {
        this._mountReadFlipEngine(record);
      }

      const rect = this.coverEl.getBoundingClientRect();
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const targetCx = rect.width > 10 ? rect.left + rect.width * 0.5 : vw * 0.5;
      const targetCy = rect.height > 10 ? rect.top + rect.height * 0.5 : vh * 0.5;

      const ox = originScreenPos?.x ?? vw * 0.5;
      const oy = originScreenPos?.y ?? vh * 0.5;
      const dx = ox - targetCx;
      const dy = oy - targetCy;
      const startScale = originScreenPos?.widthPx
        ? Math.max(0.16, Math.min(0.7, originScreenPos.widthPx / Math.max(360, rect.width)))
        : 0.32;
      const startRot = this._normalizeAngleDeg(originScreenPos?.angleDeg);

      this._openTween = gsap.fromTo(
        stage,
        {
          x: dx,
          y: dy,
          scale: startScale,
          rotation: startRot,
          opacity: 0.14,
        },
        {
          x: 0,
          y: 0,
          scale: 1,
          rotation: 0,
          opacity: 1,
          duration: 0.66,
          ease: 'expo.out',
          onComplete: () => {
            this._openTween = null;
          },
        },
      );
    });
  }

  _buildCurlPageElement(pageData, pageNum, isRightSide, record) {
    const pageOuter = document.createElement('div');
    pageOuter.className = `book-curl-page book-curl-page--${isRightSide ? 'right' : 'left'}`;
    pageOuter.dataset.pageNum = String(pageNum);

    const inner = document.createElement('div');
    inner.className = 'book-curl-page-inner';

    const head = document.createElement('div');
    head.className = 'book-leaf-head';
    const numSpan = document.createElement('span');
    numSpan.className = 'book-leaf-num';
    numSpan.textContent = String(pageNum).padStart(2, '0');
    const chSpan = document.createElement('span');
    chSpan.className = 'book-leaf-chapter';
    chSpan.textContent = pageData?.chapterLabel || (isRightSide ? record.title || '' : record.subtitle || '');

    if (isRightSide) head.append(chSpan, numSpan);
    else head.append(numSpan, chSpan);

    const bodyScroll = document.createElement('div');
    bodyScroll.className = 'book-curl-page-scroll';
    renderBlocksReadOnly(bodyScroll, pageData?.blocks || [], '');

    inner.append(head, bodyScroll);
    pageOuter.appendChild(inner);
    return pageOuter;
  }

  _mountReadFlipEngine(record) {
    if (!this.spreadShellEl || !this.flipLayerEl) return;
    this._destroyPageFlip();
    this.editLayerEl?.classList.add('hidden');
    this.flipLayerEl.classList.remove('hidden');

    const shellW = Math.max(460, Math.floor(this.spreadShellEl.clientWidth));
    const shellH = Math.max(360, Math.floor(this.spreadShellEl.clientHeight));
    const leafW = Math.floor(shellW * 0.5);
    const leafH = shellH;

    const flipHost = document.createElement('div');
    flipHost.className = 'book-flip-host';
    flipHost.style.width = `${leafW * 2}px`;
    flipHost.style.height = `${leafH}px`;
    this.flipLayerEl.innerHTML = '';
    this.flipLayerEl.appendChild(flipHost);
    this._flipHostEl = flipHost;

    // 保证总页数为偶数且空白书至少 4 页（2 组双联），确保空白古籍也能在阅读态自由翻页
    const rawPages = Array.isArray(record.pages) ? [...record.pages] : [];
    const targetCount = rawPages.length === 0 ? 4 : Math.max(2, rawPages.length + (rawPages.length % 2));
    const pageNodes = [];
    for (let i = 0; i < targetCount; i++) {
      const pData = rawPages[i] || null;
      const isRight = i % 2 === 1;
      pageNodes.push(this._buildCurlPageElement(pData, i + 1, isRight, record));
    }

    const totalSpreads = Math.max(1, targetCount / 2);
    this.spreadIndex = Math.max(0, Math.min(totalSpreads - 1, this.spreadIndex));
    const startPageIdx = this.spreadIndex * 2;

    const pf = new PageFlip(flipHost, {
      width: leafW,
      height: leafH,
      size: 'fixed',
      minWidth: leafW,
      maxWidth: leafW,
      minHeight: leafH,
      maxHeight: leafH,
      startPage: startPageIdx,
      startZIndex: 10,
      showCover: false,
      usePortrait: false,
      autoSize: false,
      drawShadow: true,
      maxShadowOpacity: 0.44,
      flippingTime: 780,
      showPageCorners: true,
      disableFlipByClick: false,
      useMouseEvents: true,
      clickEventForward: true,
      mobileScrollSupport: true,
      swipeDistance: 24,
    });

    pf.on('flip', (ev) => {
      const nextIdx = Math.floor(Number(ev?.data || 0) / 2);
      this.spreadIndex = Math.max(0, Math.min(totalSpreads - 1, nextIdx));
      this._syncThicknessAndDots(totalSpreads);
    });

    pf.loadFromHTML(pageNodes);
    this.pageFlip = pf;
    this._syncThicknessAndDots(totalSpreads);
  }

  _showEditLayer(record) {
    if (!this.editLayerEl || !this.flipLayerEl) return;
    this._destroyPageFlip();
    this.flipLayerEl.classList.add('hidden');
    this.editLayerEl.classList.remove('hidden');
    this.editLayerEl.innerHTML = '';

    const totalSpreads = this._getTotalSpreads(record);
    this.spreadIndex = Math.max(0, Math.min(totalSpreads - 1, this.spreadIndex));

    // 编辑态顶部轻盈融入的书名/卷次微调带（无按钮，直接书写）
    const metaStrip = document.createElement('div');
    metaStrip.className = 'book-edit-meta';

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'book-meta-input book-meta-input--title';
    titleInput.placeholder = '题写书册全名...';
    titleInput.value = record.title || '';
    titleInput.addEventListener('input', () => {
      this.store.saveBookMeta(this.activeBookId, { title: titleInput.value });
    });

    const subInput = document.createElement('input');
    subInput.type = 'text';
    subInput.className = 'book-meta-input book-meta-input--sub';
    subInput.placeholder = '副题或卷次';
    subInput.value = record.subtitle || '';
    subInput.addEventListener('input', () => {
      this.store.saveBookMeta(this.activeBookId, { subtitle: subInput.value });
    });

    metaStrip.append(titleInput, subInput);

    const spreadGrid = document.createElement('div');
    spreadGrid.className = 'book-edit-spread';

    const leftLeaf = document.createElement('section');
    leftLeaf.className = 'book-edit-leaf book-edit-leaf--left';
    const rightLeaf = document.createElement('section');
    rightLeaf.className = 'book-edit-leaf book-edit-leaf--right';

    this._populateEditableLeaf(leftLeaf, record.pages[this.spreadIndex * 2] || null, this.spreadIndex * 2 + 1, false);
    this._populateEditableLeaf(
      rightLeaf,
      record.pages[this.spreadIndex * 2 + 1] || null,
      this.spreadIndex * 2 + 2,
      true,
    );

    spreadGrid.append(leftLeaf, rightLeaf);
    const editGutter = document.createElement('div');
    editGutter.className = 'book-edit-gutter-overlay';
    editGutter.setAttribute('aria-hidden', 'true');
    this.editLayerEl.append(metaStrip, spreadGrid, editGutter);
    this._syncThicknessAndDots(totalSpreads);
  }

  _populateEditableLeaf(container, pageData, pageNum, isRightSide) {
    container.innerHTML = '';
    const pageIndex = pageNum - 1;

    const head = document.createElement('div');
    head.className = 'book-leaf-head';

    const numSpan = document.createElement('span');
    numSpan.className = 'book-leaf-num';
    numSpan.textContent = String(pageNum).padStart(2, '0');

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'book-leaf-chapter-input';
    labelInput.placeholder = '页眉章节名';
    labelInput.value = pageData?.chapterLabel || '';
    labelInput.disabled = !pageData;
    labelInput.addEventListener('input', () => {
      this.store.saveBookPageLabel(this.activeBookId, pageIndex, labelInput.value);
    });

    // 页眉单页删添纯图标微控（零文字）
    const leafCtrl = document.createElement('div');
    leafCtrl.className = 'book-edit-leaf-actions';

    if (pageData) {
      const insertBtn = document.createElement('button');
      insertBtn.type = 'button';
      insertBtn.className = 'lib-pill-icon-btn';
      insertBtn.setAttribute('aria-label', '后插一页');
      insertBtn.title = '后插一页';
      insertBtn.appendChild(createMiniGlyphSvg('leafAdd'));
      insertBtn.addEventListener('click', () => {
        const res = this.store.addBookPage(this.activeBookId, pageIndex);
        this.spreadIndex = Math.floor(res.pageIndex / 2);
        const latest = this.store.getBookRecord(this.activeBookId);
        this._showEditLayer(latest);
        this._renderSpreadDots(latest);
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'lib-pill-icon-btn lib-pill-icon-btn--danger';
      removeBtn.setAttribute('aria-label', '删除此页');
      removeBtn.title = '删除此页';
      removeBtn.appendChild(createMiniGlyphSvg('leafRemove'));
      removeBtn.addEventListener('click', () => {
        this.store.deleteBookPage(this.activeBookId, pageIndex);
        const latest = this.store.getBookRecord(this.activeBookId);
        const maxSp = this._getTotalSpreads(latest) - 1;
        this.spreadIndex = Math.min(this.spreadIndex, Math.max(0, maxSp));
        this._showEditLayer(latest);
        this._renderSpreadDots(latest);
      });

      leafCtrl.append(insertBtn, removeBtn);
    }

    if (isRightSide) head.append(labelInput, leafCtrl, numSpan);
    else head.append(numSpan, leafCtrl, labelInput);

    const body = document.createElement('div');
    body.className = 'book-edit-leaf-body';

    if (!pageData) {
      const blankWrap = document.createElement('div');
      blankWrap.className = 'book-leaf-blank-add';
      const addBlankBtn = document.createElement('button');
      addBlankBtn.type = 'button';
      addBlankBtn.className = 'subpage-emblem-btn';
      addBlankBtn.setAttribute('aria-label', '新建此页');
      addBlankBtn.title = '新建此页';
      addBlankBtn.appendChild(createEmblemSvg('addLeaf'));
      addBlankBtn.addEventListener('click', () => {
        this.store.addBookPage(this.activeBookId, pageIndex - 1);
        const latest = this.store.getBookRecord(this.activeBookId);
        this._showEditLayer(latest);
        this._renderSpreadDots(latest);
      });
      blankWrap.appendChild(addBlankBtn);
      body.appendChild(blankWrap);
    } else {
      mountBlockEditor(body, {
        blocks: pageData.blocks || [],
        readOnly: false,
        emptyHint: '落笔题写正文',
        store: this.store,
        onChange: (nextBlocks) => {
          this.store.saveBookPageBlocks(this.activeBookId, pageIndex, nextBlocks);
        },
      });
    }

    container.append(head, body);
  }

  _renderSpreadDots(record) {
    if (!this.dotsBarEl) return;
    if (!this.showSpreadDots) {
      this.dotsBarEl.classList.add('hidden');
      return;
    }
    const totalSpreads = this._getTotalSpreads(record);
    this.dotsBarEl.innerHTML = '';
    this.dotsBarEl.classList.remove('hidden');

    for (let sp = 0; sp < totalSpreads; sp++) {
      const dotBtn = document.createElement('button');
      dotBtn.type = 'button';
      dotBtn.className = `book-spread-dot${sp === this.spreadIndex ? ' is-current' : ''}`;
      dotBtn.setAttribute('aria-label', `第 ${sp * 2 + 1}-${sp * 2 + 2} 页`);
      dotBtn.title = `第 ${sp * 2 + 1}-${sp * 2 + 2} 页`;

      const core = document.createElement('span');
      core.className = 'book-spread-dot__core';
      core.setAttribute('aria-hidden', 'true');
      dotBtn.appendChild(core);

      dotBtn.addEventListener('click', () => {
        if (sp === this.spreadIndex) return;
        if (!this.isEditing && this.pageFlip) {
          this.pageFlip.flip(sp * 2, 'bottom');
        } else {
          this.spreadIndex = sp;
          this._showEditLayer(this.store.getBookRecord(this.activeBookId));
        }
      });

      this.dotsBarEl.appendChild(dotBtn);
    }
  }

  _renderEmblemRail(record) {
    if (!this.emblemRailEl) return;
    this.emblemRailEl.innerHTML = '';
    this.emblemRailEl.classList.toggle(
      'is-active-panel',
      Boolean(this.isEditing || this.confirmDeleteBookArmed),
    );

    const pip = document.createElement('span');
    pip.className = 'subpage-save-pip';
    pip.setAttribute('aria-hidden', 'true');
    this.emblemRailEl.appendChild(pip);

    // 1. 切换阅读态（StPageFlip 卷页）/ 原地双页编辑态
    const modeBtn = document.createElement('button');
    modeBtn.type = 'button';
    modeBtn.className = `subpage-emblem-btn${this.isEditing ? ' is-active' : ''}`;
    modeBtn.setAttribute('aria-label', this.isEditing ? '阅读模式' : '编辑模式');
    modeBtn.title = modeBtn.getAttribute('aria-label');
    modeBtn.appendChild(createEmblemSvg(this.isEditing ? 'sealCheck' : 'quill'));
    modeBtn.addEventListener('click', () => {
      this.isEditing = !this.isEditing;
      this.confirmDeleteBookArmed = false;
      const latest = this.store.getBookRecord(this.activeBookId);
      this._renderEmblemRail(latest);
      if (this.isEditing) {
        this._showEditLayer(latest);
      } else {
        this._mountReadFlipEngine(latest);
      }
      this._syncSavePip();
    });
    this.emblemRailEl.appendChild(modeBtn);

    // 2. 末尾新增一对跨页/新页
    const addSpreadBtn = document.createElement('button');
    addSpreadBtn.type = 'button';
    addSpreadBtn.className = 'subpage-emblem-btn';
    addSpreadBtn.setAttribute('aria-label', '末尾新增一页');
    addSpreadBtn.title = '末尾新增一页';
    addSpreadBtn.appendChild(createEmblemSvg('addLeaf'));
    addSpreadBtn.addEventListener('click', () => {
      const latest = this.store.getBookRecord(this.activeBookId);
      const { pageIndex } = this.store.addBookPage(this.activeBookId, latest.pages.length - 1);
      this.spreadIndex = Math.floor(pageIndex / 2);
      this.isEditing = true;
      this.confirmDeleteBookArmed = false;
      const updated = this.store.getBookRecord(this.activeBookId);
      this._renderEmblemRail(updated);
      this._showEditLayer(updated);
      this._renderSpreadDots(updated);
      this._syncSavePip();
    });
    this.emblemRailEl.appendChild(addSpreadBtn);

    // 3. 切换古籍皮封颜色（编辑态或常驻可用，零文字）
    const paletteBtn = document.createElement('button');
    paletteBtn.type = 'button';
    paletteBtn.className = 'subpage-emblem-btn';
    paletteBtn.setAttribute('aria-label', '切换封面颜色');
    paletteBtn.title = '切换封面颜色';
    paletteBtn.appendChild(createEmblemSvg('coverPalette'));
    paletteBtn.addEventListener('click', () => {
      const keys = Object.keys(BOOK_COVER_PALETTES);
      const latest = this.store.getBookRecord(this.activeBookId);
      const curIdx = keys.indexOf(latest.paletteKey || 'emerald');
      const nextKey = keys[(curIdx + 1) % keys.length];
      this.store.saveBookMeta(this.activeBookId, { paletteKey: nextKey });
      this._applyCoverTheme(this.store.getBookRecord(this.activeBookId));
    });
    this.emblemRailEl.appendChild(paletteBtn);

    // 4. 二段式红光环确认销毁整本书
    const delBookBtn = document.createElement('button');
    delBookBtn.type = 'button';
    delBookBtn.className = `subpage-emblem-btn subpage-emblem-btn--danger${
      this.confirmDeleteBookArmed ? ' is-armed' : ''
    }`;
    delBookBtn.setAttribute('aria-label', this.confirmDeleteBookArmed ? '确认删除书籍' : '删除书籍');
    delBookBtn.title = delBookBtn.getAttribute('aria-label');
    delBookBtn.appendChild(createEmblemSvg('archiveBurn'));
    delBookBtn.addEventListener('click', () => {
      if (!this.confirmDeleteBookArmed) {
        this.confirmDeleteBookArmed = true;
        delBookBtn.classList.add('is-armed');
        delBookBtn.setAttribute('aria-label', '确认删除书籍');
        delBookBtn.title = '确认删除书籍';
        return;
      }
      const idToDel = this.activeBookId;
      this.close(true);
      this.store.deleteBook(idToDel);
    });
    this.emblemRailEl.appendChild(delBookBtn);
  }

  close(immediate = false) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.isClosing = true;
    this._cancelTweens();

    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('resize', this._onResize);
    if (this._unsubscribeStore) {
      this._unsubscribeStore();
      this._unsubscribeStore = null;
    }

    const closingBook = this.activeBook;
    this.sceneManager?.releaseFocus();

    const finishClose = () => {
      this._destroyPageFlip();
      this.isClosing = false;
      this.activeBook = null;
      this.activeBookId = null;
      this.mountRoot.innerHTML = '';
      this.mountRoot.classList.add('hidden');
      this.mountRoot.setAttribute('aria-hidden', 'true');
      this.modalEl = null;
      this.stageEl = null;
      this.coverEl = null;
      this.spreadShellEl = null;
      this.flipLayerEl = null;
      this.editLayerEl = null;
      this.stackLeftEl = null;
      this.stackRightEl = null;
      this.dotsBarEl = null;
      this.emblemRailEl = null;
      this.onModalOpenChange?.(false);
    };

    if (immediate || !this.modalEl || !this.stageEl || !this.coverEl) {
      finishClose();
      return;
    }

    const backdrop = this.modalEl.querySelector('.subpage-modal__backdrop');
    backdrop?.classList.remove('is-visible');
    if (this.spreadShellEl) this.spreadShellEl.style.pointerEvents = 'none';

    const rect = this.coverEl.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const currCx = rect.width > 10 ? rect.left + rect.width * 0.5 : vw * 0.5;
    const currCy = rect.height > 10 ? rect.top + rect.height * 0.5 : vh * 0.5;

    const destPose = closingBook?.getProjectedScreenPose?.(this.sceneManager);
    const dx = (destPose?.x ?? vw * 0.5) - currCx;
    const dy = (destPose?.y ?? vh * 0.5) - currCy;
    const endScale = destPose?.widthPx
      ? Math.max(0.16, Math.min(0.7, destPose.widthPx / Math.max(360, rect.width)))
      : 0.32;
    const endRot = this._normalizeAngleDeg(destPose?.angleDeg);

    this._closeTween = gsap.to(this.stageEl, {
      x: dx,
      y: dy,
      scale: endScale,
      rotation: endRot,
      opacity: 0,
      duration: 0.46,
      ease: 'power3.inOut',
      onComplete: () => {
        this._closeTween = null;
        finishClose();
      },
    });
  }
}
