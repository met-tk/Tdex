import { createBlock } from '../content/LibraryStore.js';
import { resolvePublicUrl } from '../config/publicUrl.js';
import { createMiniGlyphSvg } from './subpageIcons.js';

function autoSizeTextarea(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(46, ta.scrollHeight)}px`;
}

function makeIconButton({ glyph, label, className = 'lib-blk-btn', active = false, disabled = false, onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `${className}${active ? ' is-active' : ''}`;
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.disabled = disabled;
  btn.appendChild(createMiniGlyphSvg(glyph));
  if (onClick) btn.addEventListener('click', onClick);
  return btn;
}

/**
 * 纯阅读渲染（用于异形散页及 StPageFlip 双联古籍翻页视口）
 */
export function renderBlocksReadOnly(container, blocks = [], emptyHint = '') {
  container.innerHTML = '';
  container.classList.add('lib-blocks-view');

  if (!Array.isArray(blocks) || blocks.length === 0) {
    if (emptyHint) {
      const empty = document.createElement('div');
      empty.className = 'lib-blocks-empty';
      empty.textContent = emptyHint;
      container.appendChild(empty);
    }
    return;
  }

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    if (!blk) continue;

    if (blk.type === 'heading') {
      const level = Math.min(3, Math.max(1, Number(blk.level) || 2));
      const el = document.createElement(`h${level}`);
      el.className = `lib-view-heading lib-view-heading--h${level}`;
      if (blk.align === 'center') el.classList.add('is-centered');
      el.textContent = blk.text || '未命名标题';
      container.appendChild(el);
    } else if (blk.type === 'quote') {
      const fig = document.createElement('blockquote');
      fig.className = 'lib-view-quote';
      const p = document.createElement('p');
      p.textContent = blk.text || '';
      fig.appendChild(p);
      if (blk.cite) {
        const cite = document.createElement('footer');
        cite.className = 'lib-view-quote__cite';
        cite.textContent = blk.cite;
        fig.appendChild(cite);
      }
      container.appendChild(fig);
    } else if (blk.type === 'image') {
      const fig = document.createElement('figure');
      fig.className = 'lib-view-figure';
      if (blk.url) {
        const img = document.createElement('img');
        img.src = resolvePublicUrl(blk.url);
        img.alt = blk.caption || '插图卡片';
        img.loading = 'lazy';
        fig.appendChild(img);
      } else {
        const placeholder = document.createElement('div');
        placeholder.className = 'lib-view-figure__placeholder';
        placeholder.appendChild(createMiniGlyphSvg('image'));
        fig.appendChild(placeholder);
      }
      if (blk.caption) {
        const cap = document.createElement('figcaption');
        cap.textContent = blk.caption;
        fig.appendChild(cap);
      }
      container.appendChild(fig);
    } else if (blk.type === 'divider') {
      const hr = document.createElement('div');
      hr.className = `lib-view-divider lib-view-divider--${blk.style || 'single'}`;
      if (blk.style === 'diamond') {
        const mark = document.createElement('span');
        mark.className = 'lib-view-divider__mark';
        hr.appendChild(mark);
      }
      container.appendChild(hr);
    } else {
      const p = document.createElement('p');
      p.className = 'lib-view-paragraph';
      if (blk.align === 'center') p.classList.add('is-centered');
      p.textContent = blk.text || '';
      container.appendChild(p);
    }
  }
}

/**
 * 挂载融于纸面、全图标操控的模块化积木编辑器（零文字按钮）
 */
export function mountBlockEditor(
  container,
  { blocks = [], readOnly = false, emptyHint = '此页暂留空白余韵', store = null, onChange = null } = {},
) {
  if (readOnly) {
    renderBlocksReadOnly(container, blocks, emptyHint);
    return { updateBlocks: () => {} };
  }

  let currentBlocks = Array.isArray(blocks) ? blocks.map((b) => ({ ...b })) : [];
  let dragIndex = -1;

  const emitChange = () => {
    onChange?.(currentBlocks.map((b) => ({ ...b })));
  };

  const renderEditor = () => {
    container.innerHTML = '';
    container.classList.add('lib-blocks-editor');

    const listEl = document.createElement('div');
    listEl.className = 'lib-editor-list';

    if (currentBlocks.length === 0) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'lib-editor-empty';
      emptyBox.textContent = '落笔空白处，点选下方纹章增添段落或图印';
      listEl.appendChild(emptyBox);
    }

    currentBlocks.forEach((blk, idx) => {
      const card = document.createElement('div');
      card.className = `lib-blk-card lib-blk-card--${blk.type || 'paragraph'}`;
      card.dataset.index = String(idx);

      const rail = document.createElement('div');
      rail.className = 'lib-blk-rail';

      const dragHandle = makeIconButton({
        glyph: 'grip',
        label: '拖拽排序',
        className: 'lib-blk-btn lib-blk-drag-handle',
      });
      dragHandle.addEventListener('pointerdown', () => {
        card.draggable = true;
      });
      dragHandle.addEventListener('pointerup', () => {
        card.draggable = false;
      });

      card.addEventListener('dragstart', (e) => {
        dragIndex = idx;
        card.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(idx));
        }
      });

      card.addEventListener('dragend', () => {
        card.draggable = false;
        dragIndex = -1;
        listEl.querySelectorAll('.lib-blk-card').forEach((el) => {
          el.classList.remove('is-dragging', 'is-drop-before', 'is-drop-after');
        });
      });

      card.addEventListener('dragover', (e) => {
        if (dragIndex < 0 || dragIndex === idx) return;
        e.preventDefault();
        const rect = card.getBoundingClientRect();
        const isBefore = e.clientY < rect.top + rect.height * 0.5;
        card.classList.toggle('is-drop-before', isBefore);
        card.classList.toggle('is-drop-after', !isBefore);
      });

      card.addEventListener('dragleave', () => {
        card.classList.remove('is-drop-before', 'is-drop-after');
      });

      card.addEventListener('drop', (e) => {
        e.preventDefault();
        if (dragIndex < 0 || dragIndex === idx) return;
        const rect = card.getBoundingClientRect();
        const isBefore = e.clientY < rect.top + rect.height * 0.5;
        const targetPos = isBefore ? idx : idx + 1;
        const [moved] = currentBlocks.splice(dragIndex, 1);
        const adjustedTarget = dragIndex < targetPos ? targetPos - 1 : targetPos;
        currentBlocks.splice(adjustedTarget, 0, moved);
        dragIndex = -1;
        emitChange();
        renderEditor();
      });

      const moveUpBtn = makeIconButton({
        glyph: 'up',
        label: '上移',
        disabled: idx === 0,
        onClick: () => {
          if (idx <= 0) return;
          [currentBlocks[idx - 1], currentBlocks[idx]] = [currentBlocks[idx], currentBlocks[idx - 1]];
          emitChange();
          renderEditor();
        },
      });

      const moveDownBtn = makeIconButton({
        glyph: 'down',
        label: '下移',
        disabled: idx === currentBlocks.length - 1,
        onClick: () => {
          if (idx >= currentBlocks.length - 1) return;
          [currentBlocks[idx], currentBlocks[idx + 1]] = [currentBlocks[idx + 1], currentBlocks[idx]];
          emitChange();
          renderEditor();
        },
      });

      const delBtn = makeIconButton({
        glyph: 'close',
        label: '删除',
        className: 'lib-blk-btn lib-blk-btn--danger',
        onClick: () => {
          currentBlocks.splice(idx, 1);
          emitChange();
          renderEditor();
        },
      });

      rail.append(dragHandle, moveUpBtn, moveDownBtn, delBtn);

      const body = document.createElement('div');
      body.className = 'lib-blk-body';

      if (blk.type === 'heading') {
        const optsRow = document.createElement('div');
        optsRow.className = 'lib-blk-subbar';

        for (const lv of [1, 2, 3]) {
          optsRow.appendChild(
            makeIconButton({
              glyph: `h${lv}`,
              label: `H${lv}`,
              className: 'lib-pill-icon-btn',
              active: (blk.level || 2) === lv,
              onClick: () => {
                blk.level = lv;
                emitChange();
                renderEditor();
              },
            }),
          );
        }

        optsRow.appendChild(
          makeIconButton({
            glyph: blk.align === 'center' ? 'alignCenter' : 'alignLeft',
            label: blk.align === 'center' ? '左对齐' : '居中',
            className: 'lib-pill-icon-btn',
            active: blk.align === 'center',
            onClick: () => {
              blk.align = blk.align === 'center' ? 'left' : 'center';
              emitChange();
              renderEditor();
            },
          }),
        );

        const input = document.createElement('input');
        input.type = 'text';
        input.className = `lib-input-heading lib-input-heading--h${blk.level || 2}${
          blk.align === 'center' ? ' is-centered' : ''
        }`;
        input.placeholder = '题写章节名称...';
        input.value = blk.text || '';
        input.addEventListener('input', () => {
          blk.text = input.value;
          emitChange();
        });

        body.append(optsRow, input);
      } else if (blk.type === 'quote') {
        const ta = document.createElement('textarea');
        ta.className = 'lib-input-textarea lib-input-quote';
        ta.placeholder = '题写引语或摘抄...';
        ta.value = blk.text || '';
        ta.rows = 2;
        ta.addEventListener('input', () => {
          blk.text = ta.value;
          autoSizeTextarea(ta);
          emitChange();
        });

        const citeInput = document.createElement('input');
        citeInput.type = 'text';
        citeInput.className = 'lib-input-meta';
        citeInput.placeholder = '出处或署名（选填）';
        citeInput.value = blk.cite || '';
        citeInput.addEventListener('input', () => {
          blk.cite = citeInput.value;
          emitChange();
        });

        body.append(ta, citeInput);
        window.requestAnimationFrame(() => autoSizeTextarea(ta));
      } else if (blk.type === 'image') {
        const imgBar = document.createElement('div');
        imgBar.className = 'lib-blk-subbar lib-blk-subbar--always';

        const urlInput = document.createElement('input');
        urlInput.type = 'text';
        urlInput.className = 'lib-input-meta lib-input-url';
        urlInput.placeholder = '图像路径或 URL';
        urlInput.value = blk.url || '';

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';
        fileInput.hidden = true;

        const uploadBtn = makeIconButton({
          glyph: 'upload',
          label: '上传图片',
          className: 'lib-pill-icon-btn',
          onClick: () => fileInput.click(),
        });

        fileInput.addEventListener('change', async () => {
          const file = fileInput.files?.[0];
          if (!file || !store) return;
          uploadBtn.disabled = true;
          uploadBtn.classList.add('is-busy');
          try {
            const uploadedUrl = await store.uploadImageFile(file);
            if (uploadedUrl) {
              blk.url = uploadedUrl;
              if (!blk.caption) blk.caption = file.name.replace(/\.[^.]+$/, '');
              emitChange();
              renderEditor();
            }
          } finally {
            uploadBtn.disabled = false;
            uploadBtn.classList.remove('is-busy');
          }
        });

        urlInput.addEventListener('input', () => {
          blk.url = urlInput.value.trim();
          emitChange();
          if (previewImg) {
            if (blk.url) {
              previewImg.src = resolvePublicUrl(blk.url);
            } else {
              previewImg.removeAttribute('src');
            }
            previewImg.style.display = blk.url ? 'block' : 'none';
          }
        });

        imgBar.append(urlInput, uploadBtn, fileInput);

        const previewImg = document.createElement('img');
        previewImg.className = 'lib-editor-img-preview';
        previewImg.alt = blk.caption || '';
        if (blk.url) {
          previewImg.src = resolvePublicUrl(blk.url);
        } else {
          previewImg.style.display = 'none';
        }

        const capInput = document.createElement('input');
        capInput.type = 'text';
        capInput.className = 'lib-input-meta';
        capInput.placeholder = '图注说明（选填）';
        capInput.value = blk.caption || '';
        capInput.addEventListener('input', () => {
          blk.caption = capInput.value;
          emitChange();
        });

        body.append(imgBar, previewImg, capInput);
      } else if (blk.type === 'divider') {
        const divBar = document.createElement('div');
        divBar.className = 'lib-blk-subbar';

        for (const [stKey, glyphName, stLabel] of [
          ['single', 'dividerSingle', '单线'],
          ['double', 'dividerDouble', '双线'],
          ['diamond', 'dividerDiamond', '菱形分隔线'],
        ]) {
          divBar.appendChild(
            makeIconButton({
              glyph: glyphName,
              label: stLabel,
              className: 'lib-pill-icon-btn',
              active: (blk.style || 'single') === stKey,
              onClick: () => {
                blk.style = stKey;
                emitChange();
                renderEditor();
              },
            }),
          );
        }

        const previewDiv = document.createElement('div');
        previewDiv.className = `lib-view-divider lib-view-divider--${blk.style || 'single'}`;
        if (blk.style === 'diamond') {
          const m = document.createElement('span');
          m.className = 'lib-view-divider__mark';
          previewDiv.appendChild(m);
        }
        body.append(divBar, previewDiv);
      } else {
        const sub = document.createElement('div');
        sub.className = 'lib-blk-subbar';
        sub.appendChild(
          makeIconButton({
            glyph: blk.align === 'center' ? 'alignCenter' : 'alignLeft',
            label: blk.align === 'center' ? '左对齐' : '居中',
            className: 'lib-pill-icon-btn',
            active: blk.align === 'center',
            onClick: () => {
              blk.align = blk.align === 'center' ? 'left' : 'center';
              emitChange();
              renderEditor();
            },
          }),
        );

        const ta = document.createElement('textarea');
        ta.className = `lib-input-textarea${blk.align === 'center' ? ' is-centered' : ''}`;
        ta.placeholder = '撰写段落文字...';
        ta.value = blk.text || '';
        ta.rows = 3;
        ta.addEventListener('input', () => {
          blk.text = ta.value;
          autoSizeTextarea(ta);
          emitChange();
        });
        body.append(sub, ta);
        window.requestAnimationFrame(() => autoSizeTextarea(ta));
      }

      card.append(rail, body);
      listEl.appendChild(card);
    });

    const addBar = document.createElement('div');
    addBar.className = 'lib-editor-addbar';
    const addSpecs = [
      { type: 'heading', glyph: 'h2', label: '标题' },
      { type: 'paragraph', glyph: 'paragraph', label: '段落' },
      { type: 'quote', glyph: 'quote', label: '引用' },
      { type: 'image', glyph: 'image', label: '图片' },
      { type: 'divider', glyph: 'dividerDiamond', label: '分割线' },
    ];
    for (const sp of addSpecs) {
      addBar.appendChild(
        makeIconButton({
          glyph: sp.glyph,
          label: sp.label,
          className: 'lib-add-blk-btn',
          onClick: () => {
            currentBlocks.push(createBlock(sp.type));
            emitChange();
            renderEditor();
          },
        }),
      );
    }

    container.append(listEl, addBar);
  };

  renderEditor();

  return {
    updateBlocks(nextBlocks) {
      currentBlocks = Array.isArray(nextBlocks) ? nextBlocks.map((b) => ({ ...b })) : [];
      renderEditor();
    },
  };
}
