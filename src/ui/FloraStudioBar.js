import { BRUSH_STYLES } from '../entities/floraCustomContract.js';
import { createEmblemSvg } from './subpageIcons.js';

function makeDockBtn({ icon, title, className = 'flora-studio-btn', onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.setAttribute('aria-label', title);
  btn.setAttribute('aria-pressed', 'false');
  btn.title = title;
  btn.appendChild(createEmblemSvg(icon));
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('mousedown', (e) => e.stopPropagation());
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!btn.disabled) onClick?.(e);
  });
  return btn;
}

/**
 * 底部居中浮动「3D 路径画笔种植」纯 SVG 零文字工具栏：
 * 按住左键在地板画线或画弧，松手自动沿路径生成花槽与单盆。
 */
export class FloraStudioBar {
  constructor(mountParent, callbacks = {}) {
    this.mountParent = mountParent;
    this.callbacks = callbacks;
    this.isOpen = false;
    this.brushStyle = BRUSH_STYLES.MIXED;

    this._root = null;
    this._brushStyleBtns = new Map();
    this._btnUndoStroke = null;
    this._btnClear = null;
    this._btnRestorePreset = null;

    this._buildDom();
  }

  _buildDom() {
    const dock = document.createElement('div');
    dock.className = 'flora-studio-dock hidden';
    dock.setAttribute('role', 'toolbar');
    dock.setAttribute('aria-label', '植物画笔');
    dock.addEventListener('pointerdown', (e) => e.stopPropagation());
    dock.addEventListener('mousedown', (e) => e.stopPropagation());

    // 1. 左侧：路径画笔笔触样式 + 撤销上一笔
    const brushGroup = document.createElement('div');
    brushGroup.className = 'flora-studio-group';
    const brushSpecs = [
      {
        style: BRUSH_STYLES.TROUGH,
        icon: 'brushTrough',
        title: '长条花槽',
      },
      {
        style: BRUSH_STYLES.POT,
        icon: 'brushPot',
        title: '独立石盆',
      },
      {
        style: BRUSH_STYLES.MIXED,
        icon: 'brushMixed',
        title: '花槽与石盆混排',
      },
    ];
    for (const item of brushSpecs) {
      const btn = makeDockBtn({
        icon: item.icon,
        title: item.title,
        onClick: () => this.callbacks.onBrushStyleChange?.(item.style),
      });
      this._brushStyleBtns.set(item.style, btn);
      brushGroup.appendChild(btn);
    }
    this._btnUndoStroke = makeDockBtn({
      icon: 'undoStroke',
      title: '撤销 (Ctrl+Z)',
      onClick: () => this.callbacks.onUndoBrushStroke?.(),
    });
    brushGroup.appendChild(this._btnUndoStroke);

    const divider = document.createElement('div');
    divider.className = 'flora-studio-divider';

    // 2. 右侧：全局动作（清空、还原预设、完成退出）
    const globalGroup = document.createElement('div');
    globalGroup.className = 'flora-studio-group';
    this._btnClear = makeDockBtn({
      icon: 'clearPlanters',
      title: '清空植物',
      onClick: () => this.callbacks.onClearAll?.(),
    });
    this._btnRestorePreset = makeDockBtn({
      icon: 'restorePreset',
      title: '恢复预设布局',
      onClick: () => this.callbacks.onRestorePreset?.(),
    });
    const doneBtn = makeDockBtn({
      icon: 'sealCheck',
      title: '完成 (Esc)',
      className: 'flora-studio-btn flora-studio-btn--confirm',
      onClick: () => this.callbacks.onClose?.(),
    });
    globalGroup.append(this._btnClear, this._btnRestorePreset, doneBtn);

    dock.append(brushGroup, divider, globalGroup);
    this.mountParent.appendChild(dock);
    this._root = dock;
  }

  open(state = {}) {
    this.isOpen = true;
    this._root.classList.remove('hidden');
    this.syncState(state);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this._root.classList.add('hidden');
  }

  syncState({
    brushStyle = this.brushStyle,
    planterCount = 0,
    canUndoStroke = false,
  } = {}) {
    this.brushStyle = Object.values(BRUSH_STYLES).includes(brushStyle) ? brushStyle : BRUSH_STYLES.MIXED;

    for (const [style, btn] of this._brushStyleBtns.entries()) {
      const active = style === this.brushStyle;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    this._btnUndoStroke.disabled = !canUndoStroke;
    this._btnClear.disabled = planterCount <= 0;
  }

  dispose() {
    this._root?.remove();
    this._root = null;
    this._brushStyleBtns.clear();
  }
}
