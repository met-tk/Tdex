import gsap from 'gsap';
import { mountBlockEditor } from './BlockEditor.js';
import { createEmblemSvg } from './subpageIcons.js';

export class SubpageSheetModal {
  constructor(mountRoot, { store, sceneManager, onModalOpenChange }) {
    this.mountRoot = mountRoot;
    this.store = store;
    this.sceneManager = sceneManager;
    this.onModalOpenChange = onModalOpenChange;

    this.activeSheet = null;
    this.activeSheetId = null;
    this.skinCatalog = [];
    this.skinMap = {};
    this.isOpen = false;
    this.isClosing = false;
    this.isEditing = false;
    this.showSwatchGallery = false;
    this.confirmDeleteArmed = false;

    this.modalEl = null;
    this.stageEl = null;
    this.floatEl = null;
    this.paperEl = null;
    this.scrollEl = null;
    this.emblemRailEl = null;
    this.swatchPopoverEl = null;

    this._openTween = null;
    this._closeTween = null;
    this._returnDelay = null;
    this._unsubscribeStore = null;

    this._tiltX = 0;
    this._tiltY = 0;

    this._onKeyDown = (e) => {
      if (!this.isOpen || this.isClosing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    };
  }

  open({ sheet, skinCatalog = [], skinMap = {}, originScreenPos = null }) {
    if (!sheet) return;
    this._cancelAnimations();

    this.skinCatalog = skinCatalog;
    this.skinMap = skinMap;
    this.activeSheet = sheet;
    this.activeSheetId = sheet.sheetKey || `sheet-${String(sheet.id).padStart(3, '0')}`;
    this.isOpen = true;
    this.isClosing = false;
    this.showSwatchGallery = false;
    this.confirmDeleteArmed = false;
    this.isEditing = false;

    sheet.animateSubpagePickup?.();
    this.sceneManager?.focusOnWorldPoint(sheet.currentPos.x, sheet.currentPos.y, -1.65);
    this.onModalOpenChange?.(true);
    window.addEventListener('keydown', this._onKeyDown);

    this._mountDom(originScreenPos);

    if (this._unsubscribeStore) this._unsubscribeStore();
    this._unsubscribeStore = this.store.subscribe((reason) => {
      if (reason === 'saving' || reason === 'saved' || reason === 'save-error') {
        this._syncSavePip();
      }
    });
  }

  _cancelAnimations() {
    if (this._openTween) {
      this._openTween.kill();
      this._openTween = null;
    }
    if (this._closeTween) {
      this._closeTween.kill();
      this._closeTween = null;
    }
    if (this._returnDelay) {
      this._returnDelay.kill();
      this._returnDelay = null;
    }
  }

  _getCurrentSkinInfo(record) {
    const activeSkinId = record.skinId || this.activeSheet?.skinId || '';
    return this.skinMap?.[activeSkinId] || this.skinCatalog?.[0] || null;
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

  _mountDom(originScreenPos = null) {
    this.mountRoot.innerHTML = '';
    this.mountRoot.classList.remove('hidden');
    this.mountRoot.setAttribute('aria-hidden', 'false');

    const record = this.store.getSheetRecord(this.activeSheetId, {
      title: this.activeSheet.entryMeta?.title || '',
      subtitle: this.activeSheet.entryMeta?.tokenHint || '',
      skinId: this.activeSheet.skinId || '',
    });
    const skinInfo = this._getCurrentSkinInfo(record);

    const modal = document.createElement('div');
    modal.className = 'subpage-modal subpage-modal--sheet';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', record.title || `散页 ${this.activeSheetId}`);

    const backdrop = document.createElement('div');
    backdrop.className = 'subpage-modal__backdrop';
    backdrop.addEventListener('click', () => this.close());
    modal.appendChild(backdrop);

    const stage = document.createElement('div');
    stage.className = 'sheet-modal-stage';
    stage.addEventListener('click', (e) => e.stopPropagation());

    const floatWrap = document.createElement('div');
    floatWrap.className = 'sheet-modal-float';

    const paperShell = document.createElement('article');
    paperShell.className = 'sheet-modal-paper';
    this._applySkinAppearance(paperShell, skinInfo);

    const sheenEl = document.createElement('div');
    sheenEl.className = 'sheet-modal-sheen';
    sheenEl.setAttribute('aria-hidden', 'true');

    const scrollEl = document.createElement('div');
    scrollEl.className = 'sheet-modal-scroll';

    paperShell.append(sheenEl, scrollEl);
    floatWrap.appendChild(paperShell);
    stage.appendChild(floatWrap);

    this.modalEl = modal;
    this.stageEl = stage;
    this.floatEl = floatWrap;
    this.paperEl = paperShell;
    this.scrollEl = scrollEl;

    if (this.store.canEdit) {
      const emblemRail = document.createElement('div');
      emblemRail.className = 'subpage-floating-emblems';
      stage.appendChild(emblemRail);
      this.emblemRailEl = emblemRail;
      this._renderEmblemRail(record);
    }

    modal.appendChild(stage);
    this.mountRoot.appendChild(modal);

    this._renderPaperContents(record);
    this._bindPaperParallax();
    this._syncSavePip();

    // 使用 GSAP 从桌面 3D 散页的真实投影坐标、尺度与旋转角平滑浮起展开
    window.requestAnimationFrame(() => {
      if (!this.isOpen || !this.stageEl || !this.paperEl) return;
      backdrop.classList.add('is-visible');

      const rect = this.paperEl.getBoundingClientRect();
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const targetCx = rect.width > 10 ? rect.left + rect.width * 0.5 : vw * 0.5;
      const targetCy = rect.height > 10 ? rect.top + rect.height * 0.5 : vh * 0.5;

      const ox = originScreenPos?.x ?? vw * 0.5;
      const oy = originScreenPos?.y ?? vh * 0.5;
      const dx = ox - targetCx;
      const dy = oy - targetCy;
      const startScale = originScreenPos?.widthPx
        ? Math.max(0.14, Math.min(0.68, originScreenPos.widthPx / Math.max(220, rect.width)))
        : 0.28;
      const startRot = Number.isFinite(originScreenPos?.angleDeg) ? originScreenPos.angleDeg : -6;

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
          rotation: -0.35,
          opacity: 1,
          duration: 0.62,
          ease: 'expo.out',
          onComplete: () => {
            this._openTween = null;
          },
        },
      );
    });
  }

  _applySkinAppearance(paperEl, skinInfo) {
    if (!paperEl || !skinInfo) return;
    const url = skinInfo.stationeryDataUrl || skinInfo.skinDataUrl;
    if (url) {
      paperEl.style.backgroundImage = `url("${url}")`;
    }
    const aspect = Number.isFinite(skinInfo.aspect) ? Math.max(0.56, Math.min(1.12, skinInfo.aspect)) : 0.75;
    paperEl.style.aspectRatio = String(aspect);
  }

  _bindPaperParallax() {
    if (!this.floatEl) return;
    this.floatEl.addEventListener('pointermove', (e) => {
      if (this.isEditing || this.isClosing || !this.paperEl) return;
      const rect = this.paperEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      this.paperEl.style.setProperty('--sheen-x', `${((nx * 0.5 + 0.5) * 100).toFixed(1)}%`);
      this.paperEl.style.setProperty('--sheen-y', `${((ny * 0.5 + 0.5) * 100).toFixed(1)}%`);
      gsap.to(this.paperEl, {
        rotateY: nx * 2.1,
        rotateX: -ny * 2.1,
        duration: 0.45,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    });

    this.floatEl.addEventListener('pointerleave', () => {
      if (!this.paperEl) return;
      gsap.to(this.paperEl, {
        rotateY: 0,
        rotateX: 0,
        duration: 0.65,
        ease: 'power3.out',
        overwrite: 'auto',
      });
    });
  }

  _renderPaperContents(record) {
    if (!this.scrollEl) return;
    this.scrollEl.innerHTML = '';

    if (this.isEditing) {
      this.paperEl?.classList.add('is-editing');
      gsap.set(this.paperEl, { rotateX: 0, rotateY: 0 });
    } else {
      this.paperEl?.classList.remove('is-editing');
    }

    const headerEl = document.createElement('header');
    headerEl.className = 'sheet-modal-header';
    const hasHeader = Boolean(
      (record.title && record.title.trim()) || (record.subtitle && record.subtitle.trim()),
    );

    if (this.isEditing && this.store.canEdit) {
      const subInput = document.createElement('input');
      subInput.type = 'text';
      subInput.className = 'sheet-edit-subtitle';
      subInput.placeholder = '注记或年款（选填）';
      subInput.value = record.subtitle || '';
      subInput.addEventListener('input', () => {
        this.store.saveSheetRecord(this.activeSheetId, { subtitle: subInput.value });
      });

      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.className = 'sheet-edit-title';
      titleInput.placeholder = '题写手札标题...';
      titleInput.value = record.title || '';
      titleInput.addEventListener('input', () => {
        this.store.saveSheetRecord(this.activeSheetId, { title: titleInput.value });
      });

      headerEl.append(subInput, titleInput);
    } else if (hasHeader) {
      if (record.subtitle) {
        const subEl = document.createElement('div');
        subEl.className = 'sheet-view-subtitle';
        subEl.textContent = record.subtitle;
        headerEl.appendChild(subEl);
      }
      if (record.title) {
        const titleEl = document.createElement('h1');
        titleEl.className = 'sheet-view-title';
        titleEl.textContent = record.title;
        headerEl.appendChild(titleEl);
      }
    }

    const bodyMount = document.createElement('div');
    bodyMount.className = 'sheet-modal-body';
    mountBlockEditor(bodyMount, {
      blocks: record.blocks || [],
      readOnly: !this.isEditing || !this.store.canEdit,
      emptyHint: '',
      store: this.store,
      onChange: (nextBlocks) => {
        this.store.saveSheetRecord(this.activeSheetId, { blocks: nextBlocks });
      },
    });

    if (this.isEditing || hasHeader) {
      this.scrollEl.append(headerEl, bodyMount);
    } else {
      this.scrollEl.append(bodyMount);
    }
  }

  _renderEmblemRail(record) {
    if (!this.emblemRailEl) return;
    this.emblemRailEl.innerHTML = '';
    this.emblemRailEl.classList.toggle(
      'is-active-panel',
      Boolean(this.isEditing || this.showSwatchGallery || this.confirmDeleteArmed),
    );

    const pip = document.createElement('span');
    pip.className = 'subpage-save-pip';
    pip.setAttribute('aria-hidden', 'true');
    this.emblemRailEl.appendChild(pip);

    // 1. 切换阅读态 / 纸面题写态徽章（零文字）
    const modeBtn = document.createElement('button');
    modeBtn.type = 'button';
    modeBtn.className = `subpage-emblem-btn${this.isEditing ? ' is-active' : ''}`;
    modeBtn.setAttribute('aria-label', this.isEditing ? '阅读模式' : '编辑模式');
    modeBtn.title = modeBtn.getAttribute('aria-label');
    modeBtn.appendChild(createEmblemSvg(this.isEditing ? 'sealCheck' : 'quill'));
    modeBtn.addEventListener('click', () => {
      this.isEditing = !this.isEditing;
      this.confirmDeleteArmed = false;
      this.showSwatchGallery = false;
      const latest = this.store.getSheetRecord(this.activeSheetId);
      this._renderEmblemRail(latest);
      this._renderPaperContents(latest);
      this._syncSavePip();
    });
    this.emblemRailEl.appendChild(modeBtn);

    // 2. 纸纹选择画廊触发徽章（纯图形缩略图，零文字）
    if (this.skinCatalog && this.skinCatalog.length > 0) {
      const swatchBtn = document.createElement('button');
      swatchBtn.type = 'button';
      swatchBtn.className = `subpage-emblem-btn${this.showSwatchGallery ? ' is-active' : ''}`;
      swatchBtn.setAttribute('aria-label', '更换纸张样式');
      swatchBtn.title = '更换纸张样式';
      swatchBtn.appendChild(createEmblemSvg('paperSwatch'));
      swatchBtn.addEventListener('click', () => {
        this.showSwatchGallery = !this.showSwatchGallery;
        this.confirmDeleteArmed = false;
        this._renderEmblemRail(this.store.getSheetRecord(this.activeSheetId));
        this._syncSavePip();
      });
      this.emblemRailEl.appendChild(swatchBtn);

      if (this.showSwatchGallery) {
        const popover = document.createElement('div');
        popover.className = 'sheet-swatch-popover';
        const activeSkinId = record.skinId || this.activeSheet?.skinId || '';

        for (const s of this.skinCatalog) {
          const thumbBtn = document.createElement('button');
          thumbBtn.type = 'button';
          thumbBtn.className = `sheet-swatch-thumb${s.skinId === activeSkinId ? ' is-current' : ''}`;
          thumbBtn.setAttribute('aria-label', s.skinLabel || s.skinId);
          thumbBtn.title = s.skinLabel || s.skinId;

          const img = document.createElement('img');
          img.src = s.stationeryDataUrl || s.skinDataUrl;
          img.alt = '';
          img.setAttribute('aria-hidden', 'true');
          thumbBtn.appendChild(img);

          thumbBtn.addEventListener('click', () => {
            this.store.saveSheetRecord(this.activeSheetId, { skinId: s.skinId });
            this._applySkinAppearance(this.paperEl, s);
            this.showSwatchGallery = false;
            this._renderEmblemRail(this.store.getSheetRecord(this.activeSheetId));
            this._syncSavePip();
          });

          popover.appendChild(thumbBtn);
        }
        this.emblemRailEl.appendChild(popover);
      }
    }

    // 3. 封存并移除散页徽章（二段式红光环确认，零文字）
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = `subpage-emblem-btn subpage-emblem-btn--danger${this.confirmDeleteArmed ? ' is-armed' : ''}`;
    delBtn.setAttribute('aria-label', this.confirmDeleteArmed ? '确认删除' : '删除');
    delBtn.title = delBtn.getAttribute('aria-label');
    delBtn.appendChild(createEmblemSvg('archiveBurn'));
    delBtn.addEventListener('click', () => {
      if (!this.confirmDeleteArmed) {
        this.confirmDeleteArmed = true;
        delBtn.classList.add('is-armed');
        delBtn.setAttribute('aria-label', '确认删除');
        delBtn.title = '确认删除';
        return;
      }
      const targetId = this.activeSheetId;
      this.close(true);
      this.store.deleteSheet(targetId);
    });
    this.emblemRailEl.appendChild(delBtn);
  }

  close(immediate = false) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.isClosing = true;
    this._cancelAnimations();

    window.removeEventListener('keydown', this._onKeyDown);
    if (this._unsubscribeStore) {
      this._unsubscribeStore();
      this._unsubscribeStore = null;
    }

    const closingSheet = this.activeSheet;
    this.sceneManager?.releaseFocus();

    const finishClose = () => {
      this.isClosing = false;
      this.activeSheet = null;
      this.activeSheetId = null;
      this.mountRoot.innerHTML = '';
      this.mountRoot.classList.add('hidden');
      this.mountRoot.setAttribute('aria-hidden', 'true');
      this.modalEl = null;
      this.stageEl = null;
      this.floatEl = null;
      this.paperEl = null;
      this.scrollEl = null;
      this.emblemRailEl = null;
      this.onModalOpenChange?.(false);
    };

    if (immediate || !this.modalEl || !this.stageEl || !this.paperEl) {
      closingSheet?.animateSubpageReturn?.();
      finishClose();
      return;
    }

    const backdrop = this.modalEl.querySelector('.subpage-modal__backdrop');
    backdrop?.classList.remove('is-visible');

    const rect = this.paperEl.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const currCx = rect.width > 10 ? rect.left + rect.width * 0.5 : vw * 0.5;
    const currCy = rect.height > 10 ? rect.top + rect.height * 0.5 : vh * 0.5;

    const destPose = closingSheet?.getProjectedScreenPose?.(this.sceneManager);
    const dx = (destPose?.x ?? vw * 0.5) - currCx;
    const dy = (destPose?.y ?? vh * 0.5) - currCy;
    const endScale = destPose?.widthPx
      ? Math.max(0.14, Math.min(0.68, destPose.widthPx / Math.max(220, rect.width)))
      : 0.28;
    const endRot = Number.isFinite(destPose?.angleDeg) ? destPose.angleDeg : -5;

    // 动画中段让 3D 散页无缝显形接棒落回桌面
    this._returnDelay = gsap.delayedCall(0.18, () => {
      closingSheet?.animateSubpageReturn?.();
    });

    this._closeTween = gsap.to(this.stageEl, {
      x: dx,
      y: dy,
      scale: endScale,
      rotation: endRot,
      opacity: 0,
      duration: 0.44,
      ease: 'power3.inOut',
      onComplete: () => {
        this._closeTween = null;
        finishClose();
      },
    });
  }
}
