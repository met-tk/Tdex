import {
  BOOKSHELF_STYLE_IDS,
  BOOKSHELF_STYLE_META,
  BOOKSHELF_FINISH_IDS,
  BOOKSHELF_FINISH_PALETTES,
  BOOKSHELF_LAYOUT_PRESET_IDS,
  BOOKSHELF_LAYOUT_PRESETS,
  BOOKSHELF_LIMITS,
  LADDER_FORM_IDS,
  LADDER_FORM_META,
  LIBRARY_TABLE_STYLE_IDS,
  LIBRARY_TABLE_STYLE_META,
  LIBRARY_TABLE_LIMITS,
} from '../entities/bookshelfCustomContract.js';
import { createEmblemSvg } from './subpageIcons.js';

const LADDER_FORM_ICON_MAP = Object.freeze({
  rolling_rail: 'ladderRolling',
  gothic_stepladder: 'ladderStep',
});

const TABLE_STYLE_ICON_MAP = Object.freeze({
  gosick_refectory: 'tableStyleGosick',
  imperial_pedestal: 'tableStyleImperial',
  baroque_bureau: 'tableStyleBaroque',
  conservatory_octagon: 'tableStyleOctagon',
});

const PRESET_ICON_MAP = Object.freeze({
  twin_wings: 'shelfPresetTwin',
  gothic_sanctuary: 'shelfPresetGothic',
  baroque_salon: 'shelfPresetBaroque',
  conservatory_atelier: 'shelfPresetConservatory',
});

const STYLE_ICON_MAP = Object.freeze({
  imperial: 'shelfStyleImperial',
  gothic_spire: 'shelfStyleGothic',
  baroque_arch: 'shelfStyleBaroque',
  conservatory_low: 'shelfStyleConservatory',
});

const BAYS_ICON_MAP = Object.freeze({
  1: 'shelfBays1',
  2: 'shelfBays2',
  3: 'shelfBays3',
});

const TIERS_ICON_MAP = Object.freeze({
  2: 'shelfTiers2',
  3: 'shelfTiers3',
  4: 'shelfTiers4',
});

const BOOK_ARRANGEMENT_META = Object.freeze({
  mixed: { icon: 'shelfArrangeMixed', label: '错落' },
  neat: { icon: 'shelfArrangeNeat', label: '整齐' },
});

function shieldPointerEvents(el) {
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('mousedown', (e) => e.stopPropagation());
  el.addEventListener('dblclick', (e) => e.stopPropagation());
}

function setBtnTitle(btn, title) {
  if (!btn || !title || btn.title === title) return;
  btn.title = title;
  btn.setAttribute('aria-label', title);
}

function setBtnIcon(btn, iconName) {
  if (!btn || !iconName || btn.dataset.iconName === iconName) return;
  btn.dataset.iconName = iconName;
  btn.replaceChildren(createEmblemSvg(iconName));
}

function makeStudioIconBtn({
  icon,
  title,
  className = 'flora-studio-btn bookshelf-studio-btn',
  pressable = false,
  onClick,
}) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  if (pressable) {
    btn.setAttribute('aria-pressed', 'false');
  }
  btn.dataset.iconName = icon;
  btn.appendChild(createEmblemSvg(icon));
  shieldPointerEvents(btn);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!btn.disabled) onClick?.(e);
  });
  return btn;
}

function makeFinishOrbBtn({ finishId, palette, onClick }) {
  const title = palette.label;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'bookshelf-finish-orb';
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.setAttribute('aria-pressed', 'false');
  btn.dataset.finishId = finishId;
  btn.style.setProperty('--finish-swatch', palette.swatch);
  btn.style.setProperty('--finish-ring', palette.swatchRing);

  const core = document.createElement('span');
  core.className = 'bookshelf-finish-orb__core';
  core.setAttribute('aria-hidden', 'true');
  btn.appendChild(core);

  shieldPointerEvents(btn);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!btn.disabled) onClick?.(e);
  });
  return btn;
}

function makeDivider() {
  const div = document.createElement('div');
  div.className = 'bookshelf-studio-divider';
  div.setAttribute('aria-hidden', 'true');
  return div;
}

function makeGroup() {
  const group = document.createElement('div');
  group.className = 'bookshelf-studio-group';
  return group;
}

/**
 * 底部居中双层悬浮「3D 书架布置与欧式古典 / GOSICK 外观客制化工坊」纯 SVG 零文字控制栏：
 * - 上层子栏（选中单座书架时浮现）：4 套建筑模型剪影 + 5 枚木饰面圆珠 + 开间/层高/黄铜导轨 + 藏书密度/排布/换书
 * - 底层主栏（常驻）：4 套空间格局预设 + 新增/复制/删除 + 撤销/还原默认/确认完成
 */
export class BookshelfStudioBar {
  constructor(mountParent, callbacks = {}) {
    this.mountParent = mountParent;
    this.callbacks = callbacks;
    this.isOpen = false;

    this._state = {
      active: false,
      activePresetId: 'twin_wings',
      selectedTargetType: null, // 'shelf' | 'ladder' | 'table' | null
      selectedShelf: null,
      selectedTable: null,
      ladder: null,
      shelfCount: 2,
      maxCount: BOOKSHELF_LIMITS.maxCount,
      tableCount: 1,
      maxTableCount: LIBRARY_TABLE_LIMITS.maxCount,
      canUndo: false,
    };

    this._root = null;
    this._subbar = null;
    this._ladderSubbar = null;
    this._tableSubbar = null;
    this._mainbar = null;

    this._presetBtns = new Map();
    this._styleBtns = new Map();
    this._finishBtns = new Map();
    this._ladderFormBtns = new Map();
    this._ladderFinishBtns = new Map();
    this._tableStyleBtns = new Map();
    this._tableFinishBtns = new Map();

    this._btnBays = null;
    this._btnTiers = null;
    this._btnRail = null;
    this._btnAddBlankBooks = null;
    this._btnRemoveBlankBooks = null;
    this._btnBookArrangement = null;
    this._btnLadderSnap = null;
    this._btnTableLamp = null;
    this._btnTableAdd = null;

    this._btnAdd = null;
    this._btnLadder = null;
    this._btnTable = null;
    this._btnDuplicate = null;
    this._btnDelete = null;
    this._btnUndo = null;
    this._btnRestore = null;
    this._btnClose = null;

    this._buildDom();
  }

  _buildDom() {
    const dock = document.createElement('div');
    dock.className = 'bookshelf-studio-dock hidden';
    dock.setAttribute('role', 'toolbar');
    dock.setAttribute('aria-label', '家具布置工坊');
    shieldPointerEvents(dock);

    // ==================== 上层浮现精雕子栏（单架客制化） ====================
    const subbar = document.createElement('div');
    subbar.className = 'bookshelf-studio-subbar hidden';
    subbar.setAttribute('role', 'group');
    subbar.setAttribute('aria-label', '书架外观与藏书');
    subbar.setAttribute('aria-hidden', 'true');
    shieldPointerEvents(subbar);

    // 1. 4 套欧式古典 / GOSICK 建筑外观模型按钮
    const styleGroup = makeGroup();
    for (const styleId of BOOKSHELF_STYLE_IDS) {
      const meta = BOOKSHELF_STYLE_META[styleId];
      const icon = STYLE_ICON_MAP[styleId] || 'shelfStyleImperial';
      const title = meta ? meta.label : styleId;
      const btn = makeStudioIconBtn({
        icon,
        title,
        pressable: true,
        onClick: () => this.callbacks.onSelectStyle?.(styleId),
      });
      this._styleBtns.set(styleId, btn);
      styleGroup.appendChild(btn);
    }

    // 2. 5 枚木饰面圆珠色块按钮
    const finishGroup = makeGroup();
    finishGroup.classList.add('bookshelf-studio-group--orbs');
    for (const finishId of BOOKSHELF_FINISH_IDS) {
      const palette = BOOKSHELF_FINISH_PALETTES[finishId];
      if (!palette) continue;
      const orbBtn = makeFinishOrbBtn({
        finishId,
        palette,
        onClick: () => this.callbacks.onSelectFinish?.(finishId),
      });
      this._finishBtns.set(finishId, orbBtn);
      finishGroup.appendChild(orbBtn);
    }

    // 3. 结构规格循环按钮：开间列数、层高规格、滑梯导轨开关
    const structureGroup = makeGroup();
    this._btnBays = makeStudioIconBtn({
      icon: 'shelfBays2',
      title: '开间列数：2列',
      onClick: () => this.callbacks.onCycleBays?.(),
    });
    this._btnTiers = makeStudioIconBtn({
      icon: 'shelfTiers4',
      title: '层数：4层',
      onClick: () => this.callbacks.onCycleTiers?.(),
    });
    this._btnRail = makeStudioIconBtn({
      icon: 'shelfRail',
      title: '滑梯导轨：开启',
      pressable: true,
      onClick: () => this.callbacks.onToggleRail?.(),
    });
    structureGroup.append(this._btnBays, this._btnTiers, this._btnRail);

    // 4. 藏书陈列按钮：补充空白书、减量空白书、摆书方式
    const booksGroup = makeGroup();
    this._btnAddBlankBooks = makeStudioIconBtn({
      icon: 'shelfBookAdd',
      title: '补充空白书',
      onClick: () => this.callbacks.onAddShelfBlankBooks?.(),
    });
    this._btnRemoveBlankBooks = makeStudioIconBtn({
      icon: 'shelfBookTrim',
      title: '移除空白书',
      onClick: () => this.callbacks.onRemoveShelfBlankBooks?.(),
    });
    this._btnBookArrangement = makeStudioIconBtn({
      icon: 'shelfArrangeMixed',
      title: '摆书方式：错落',
      onClick: () => this.callbacks.onToggleBookArrangement?.(),
    });
    booksGroup.append(this._btnAddBlankBooks, this._btnRemoveBlankBooks, this._btnBookArrangement);

    subbar.append(
      styleGroup,
      makeDivider(),
      finishGroup,
      makeDivider(),
      structureGroup,
      makeDivider(),
      booksGroup,
    );

    // ==================== 上层浮现精雕子栏 B（书架梯形态、木色与贴轨） ====================
    const ladderSubbar = document.createElement('div');
    ladderSubbar.className = 'bookshelf-studio-subbar bookshelf-studio-subbar--ladder hidden';
    ladderSubbar.setAttribute('role', 'group');
    ladderSubbar.setAttribute('aria-label', '书架梯设置');
    ladderSubbar.setAttribute('aria-hidden', 'true');
    shieldPointerEvents(ladderSubbar);

    const ladderFormGroup = makeGroup();
    for (const formId of LADDER_FORM_IDS) {
      const meta = LADDER_FORM_META[formId];
      const icon = LADDER_FORM_ICON_MAP[formId] || 'ladderRolling';
      const title = meta ? meta.label : formId;
      const btn = makeStudioIconBtn({
        icon,
        title,
        pressable: true,
        onClick: () => this.callbacks.onSelectLadderForm?.(formId),
      });
      this._ladderFormBtns.set(formId, btn);
      ladderFormGroup.appendChild(btn);
    }

    const ladderFinishGroup = makeGroup();
    ladderFinishGroup.classList.add('bookshelf-studio-group--orbs');
    for (const finishId of BOOKSHELF_FINISH_IDS) {
      const palette = BOOKSHELF_FINISH_PALETTES[finishId];
      if (!palette) continue;
      const orbBtn = makeFinishOrbBtn({
        finishId,
        palette,
        onClick: () => this.callbacks.onSelectLadderFinish?.(finishId),
      });
      this._ladderFinishBtns.set(finishId, orbBtn);
      ladderFinishGroup.appendChild(orbBtn);
    }

    const ladderSnapGroup = makeGroup();
    this._btnLadderSnap = makeStudioIconBtn({
      icon: 'ladderSnap',
      title: '切换导轨吸附',
      pressable: true,
      onClick: () => this.callbacks.onToggleLadderSnap?.(),
    });
    ladderSnapGroup.appendChild(this._btnLadderSnap);

    ladderSubbar.append(
      ladderFormGroup,
      makeDivider(),
      ladderFinishGroup,
      makeDivider(),
      ladderSnapGroup,
    );

    // ==================== 上层浮现子栏 C（阅览书桌款式、木色、台灯与加桌） ====================
    const tableSubbar = document.createElement('div');
    tableSubbar.className = 'bookshelf-studio-subbar bookshelf-studio-subbar--table hidden';
    tableSubbar.setAttribute('role', 'group');
    tableSubbar.setAttribute('aria-label', '书桌设置');
    tableSubbar.setAttribute('aria-hidden', 'true');
    shieldPointerEvents(tableSubbar);

    const tableStyleGroup = makeGroup();
    for (const styleId of LIBRARY_TABLE_STYLE_IDS) {
      const meta = LIBRARY_TABLE_STYLE_META[styleId];
      const icon = TABLE_STYLE_ICON_MAP[styleId] || 'tableStyleGosick';
      const title = meta ? meta.label : styleId;
      const btn = makeStudioIconBtn({
        icon,
        title,
        pressable: true,
        onClick: () => this.callbacks.onSelectTableStyle?.(styleId),
      });
      this._tableStyleBtns.set(styleId, btn);
      tableStyleGroup.appendChild(btn);
    }

    const tableFinishGroup = makeGroup();
    tableFinishGroup.classList.add('bookshelf-studio-group--orbs');
    for (const finishId of BOOKSHELF_FINISH_IDS) {
      const palette = BOOKSHELF_FINISH_PALETTES[finishId];
      if (!palette) continue;
      const orbBtn = makeFinishOrbBtn({
        finishId,
        palette,
        onClick: () => this.callbacks.onSelectTableFinish?.(finishId),
      });
      this._tableFinishBtns.set(finishId, orbBtn);
      tableFinishGroup.appendChild(orbBtn);
    }

    const tableActionGroup = makeGroup();
    this._btnTableLamp = makeStudioIconBtn({
      icon: 'tableLamp',
      title: '台灯',
      pressable: true,
      onClick: () => this.callbacks.onToggleTableLamp?.(),
    });
    this._btnTableAdd = makeStudioIconBtn({
      icon: 'shelfAdd',
      title: '新增书桌',
      onClick: () => this.callbacks.onAddTable?.(),
    });
    tableActionGroup.append(this._btnTableLamp, this._btnTableAdd);

    tableSubbar.append(
      tableStyleGroup,
      makeDivider(),
      tableFinishGroup,
      makeDivider(),
      tableActionGroup,
    );

    // ==================== 底层常驻主工具栏（空间格局与增删管理） ====================
    const mainbar = document.createElement('div');
    mainbar.className = 'bookshelf-studio-mainbar';
    mainbar.setAttribute('role', 'group');
    mainbar.setAttribute('aria-label', '格局与家具操作');
    shieldPointerEvents(mainbar);

    // 1. 4 套空间格局预设按钮
    const presetGroup = makeGroup();
    for (const presetId of BOOKSHELF_LAYOUT_PRESET_IDS) {
      const preset = BOOKSHELF_LAYOUT_PRESETS[presetId];
      const icon = PRESET_ICON_MAP[presetId] || 'shelfPresetTwin';
      const title = preset ? preset.label : presetId;
      const btn = makeStudioIconBtn({
        icon,
        title,
        pressable: true,
        onClick: () => this.callbacks.onApplyLayoutPreset?.(presetId),
      });
      this._presetBtns.set(presetId, btn);
      presetGroup.appendChild(btn);
    }

    // 2. 新增 / 书架梯 / 书桌 / 复制 / 删除操作组
    const manageGroup = makeGroup();
    this._btnAdd = makeStudioIconBtn({
      icon: 'shelfAdd',
      title: '新增书架',
      onClick: () => this.callbacks.onAddShelf?.(),
    });
    this._btnLadder = makeStudioIconBtn({
      icon: 'libraryLadder',
      title: '书架梯',
      pressable: true,
      onClick: () => this.callbacks.onFocusOrShowLadder?.(),
    });
    this._btnTable = makeStudioIconBtn({
      icon: 'studioTable',
      title: '书桌',
      pressable: true,
      onClick: () => this.callbacks.onFocusOrAddTable?.(),
    });
    this._btnDuplicate = makeStudioIconBtn({
      icon: 'shelfDuplicate',
      title: '复制',
      onClick: () => this.callbacks.onDuplicateSelected?.(),
    });
    this._btnDelete = makeStudioIconBtn({
      icon: 'shelfDelete',
      title: '删除 (Delete)',
      className: 'flora-studio-btn bookshelf-studio-btn bookshelf-studio-btn--danger',
      onClick: () => this.callbacks.onDeleteSelected?.(),
    });
    manageGroup.append(this._btnAdd, this._btnLadder, this._btnTable, this._btnDuplicate, this._btnDelete);

    // 3. 撤销 / 还原默认 / 完成退出组
    const globalGroup = makeGroup();
    this._btnUndo = makeStudioIconBtn({
      icon: 'undoStroke',
      title: '撤销 (Ctrl+Z)',
      onClick: () => this.callbacks.onUndo?.(),
    });
    this._btnRestore = makeStudioIconBtn({
      icon: 'restorePreset',
      title: '重置布局',
      onClick: () => this.callbacks.onRestoreDefault?.(),
    });
    this._btnClose = makeStudioIconBtn({
      icon: 'sealCheck',
      title: '退出编辑 (Esc)',
      className: 'flora-studio-btn bookshelf-studio-btn flora-studio-btn--confirm',
      onClick: () => this.callbacks.onClose?.(),
    });
    globalGroup.append(this._btnUndo, this._btnRestore, this._btnClose);

    mainbar.append(
      presetGroup,
      makeDivider(),
      manageGroup,
      makeDivider(),
      globalGroup,
    );

    dock.append(subbar, ladderSubbar, tableSubbar, mainbar);
    this.mountParent.appendChild(dock);

    this._root = dock;
    this._subbar = subbar;
    this._ladderSubbar = ladderSubbar;
    this._tableSubbar = tableSubbar;
    this._mainbar = mainbar;
  }

  open(state = {}) {
    if (!this._root) return;
    this.isOpen = true;
    this._root.classList.remove('hidden');
    this.syncState({ ...state, active: true });
  }

  close() {
    if (!this._root) return;
    this.isOpen = false;
    this._state.active = false;
    this._root.classList.add('hidden');
  }

  syncState(state = {}) {
    if (!this._root) return;

    const nextState = {
      active: typeof state.active === 'boolean' ? state.active : this._state.active,
      activePresetId:
        state.activePresetId !== undefined ? state.activePresetId : this._state.activePresetId,
      selectedTargetType:
        state.selectedTargetType !== undefined ? state.selectedTargetType : this._state.selectedTargetType,
      selectedShelf:
        state.selectedShelf !== undefined ? state.selectedShelf : this._state.selectedShelf,
      selectedTable:
        state.selectedTable !== undefined ? state.selectedTable : this._state.selectedTable,
      ladder: state.ladder !== undefined ? state.ladder : this._state.ladder,
      shelfCount: Number.isFinite(state.shelfCount) ? state.shelfCount : this._state.shelfCount,
      maxCount: Number.isFinite(state.maxCount) ? state.maxCount : this._state.maxCount,
      tableCount: Number.isFinite(state.tableCount) ? state.tableCount : this._state.tableCount,
      maxTableCount: Number.isFinite(state.maxTableCount)
        ? state.maxTableCount
        : this._state.maxTableCount,
      canUndo: typeof state.canUndo === 'boolean' ? state.canUndo : this._state.canUndo,
    };
    this._state = nextState;

    const {
      activePresetId,
      selectedTargetType,
      selectedShelf,
      selectedTable,
      ladder,
      shelfCount,
      maxCount,
      tableCount,
      maxTableCount,
      canUndo,
    } = nextState;
    const isLadderSelected = selectedTargetType === 'ladder' && Boolean(ladder && ladder.visible);
    const isTableSelected =
      selectedTargetType === 'table' && Boolean(selectedTable && typeof selectedTable === 'object');
    const hasShelfSelection =
      !isLadderSelected && !isTableSelected && Boolean(selectedShelf && typeof selectedShelf === 'object');

    // 1. 同步主工具栏：空间格局预设高亮
    for (const [presetId, btn] of this._presetBtns.entries()) {
      const isPresetActive = activePresetId === presetId;
      btn.classList.toggle('is-active', isPresetActive);
      btn.setAttribute('aria-pressed', isPresetActive ? 'true' : 'false');
    }

    // 2. 同步主工具栏：增删复制、书架梯、书桌按钮与撤销可用性及提示词
    const atLimit = shelfCount >= maxCount;
    const tableAtLimit = tableCount >= maxTableCount;
    this._btnAdd.disabled = atLimit;
    setBtnTitle(this._btnAdd, `新增书架 (${shelfCount}/${maxCount})`);

    const ladderVisible = Boolean(ladder?.visible);
    this._btnLadder.classList.toggle('is-active', isLadderSelected);
    this._btnLadder.setAttribute('aria-pressed', isLadderSelected ? 'true' : 'false');
    setBtnTitle(this._btnLadder, !ladderVisible ? '显示书架梯' : '选中书架梯');

    if (this._btnTable) {
      this._btnTable.classList.toggle('is-active', isTableSelected);
      this._btnTable.setAttribute('aria-pressed', isTableSelected ? 'true' : 'false');
      setBtnTitle(this._btnTable, tableCount > 0 ? '选中书桌' : '新增书桌');
    }

    if (isTableSelected) {
      this._btnDuplicate.disabled = tableAtLimit;
      setBtnTitle(this._btnDuplicate, tableAtLimit ? `复制书桌 (${tableCount}/${maxTableCount})` : '复制书桌');
    } else if (hasShelfSelection) {
      this._btnDuplicate.disabled = atLimit;
      setBtnTitle(this._btnDuplicate, atLimit ? `复制书架 (${shelfCount}/${maxCount})` : '复制书架');
    } else {
      this._btnDuplicate.disabled = true;
      setBtnTitle(this._btnDuplicate, '复制');
    }

    const canDelete = isLadderSelected || isTableSelected || (hasShelfSelection && shelfCount > 0);
    this._btnDelete.disabled = !canDelete;
    setBtnTitle(
      this._btnDelete,
      isLadderSelected
        ? '隐藏书架梯 (Delete)'
        : isTableSelected
          ? '删除书桌 (Delete)'
          : hasShelfSelection && shelfCount > 0
            ? '删除书架 (Delete)'
            : '删除',
    );

    this._btnUndo.disabled = !canUndo;

    // 3. 同步上层子栏显隐（书架子栏 / 书架梯子栏 / 书桌子栏互斥展示）
    this._subbar.classList.toggle('hidden', !hasShelfSelection);
    this._subbar.setAttribute('aria-hidden', hasShelfSelection ? 'false' : 'true');

    this._ladderSubbar.classList.toggle('hidden', !isLadderSelected);
    this._ladderSubbar.setAttribute('aria-hidden', isLadderSelected ? 'false' : 'true');

    if (this._tableSubbar) {
      this._tableSubbar.classList.toggle('hidden', !isTableSelected);
      this._tableSubbar.setAttribute('aria-hidden', isTableSelected ? 'false' : 'true');
    }

    if (isLadderSelected && ladder) {
      for (const [formId, btn] of this._ladderFormBtns.entries()) {
        const act = ladder.formId === formId;
        btn.classList.toggle('is-active', act);
        btn.setAttribute('aria-pressed', act ? 'true' : 'false');
      }
      for (const [finishId, btn] of this._ladderFinishBtns.entries()) {
        const act = ladder.finishId === finishId;
        btn.classList.toggle('is-active', act);
        btn.setAttribute('aria-pressed', act ? 'true' : 'false');
      }
      const snapped = Boolean(ladder.attachedShelfId);
      this._btnLadderSnap.disabled = !snapped && shelfCount <= 0;
      this._btnLadderSnap.classList.toggle('is-active', snapped);
      this._btnLadderSnap.setAttribute('aria-pressed', snapped ? 'true' : 'false');
      setBtnTitle(
        this._btnLadderSnap,
        snapped ? '脱离书架导轨' : shelfCount > 0 ? '吸附书架导轨' : '无可用书架',
      );
      return;
    }

    if (isTableSelected) {
      for (const [styleId, btn] of this._tableStyleBtns.entries()) {
        const act = selectedTable.styleId === styleId;
        btn.classList.toggle('is-active', act);
        btn.setAttribute('aria-pressed', act ? 'true' : 'false');
      }
      for (const [finishId, btn] of this._tableFinishBtns.entries()) {
        const act = selectedTable.finishId === finishId;
        btn.classList.toggle('is-active', act);
        btn.setAttribute('aria-pressed', act ? 'true' : 'false');
      }
      const lampOn = Boolean(selectedTable.hasLamp);
      if (this._btnTableLamp) {
        this._btnTableLamp.classList.toggle('is-active', lampOn);
        this._btnTableLamp.setAttribute('aria-pressed', lampOn ? 'true' : 'false');
        setBtnTitle(this._btnTableLamp, lampOn ? '台灯：开启' : '台灯：关闭');
      }
      if (this._btnTableAdd) {
        this._btnTableAdd.disabled = tableAtLimit;
        setBtnTitle(this._btnTableAdd, `新增书桌 (${tableCount}/${maxTableCount})`);
      }
      return;
    }

    if (!hasShelfSelection) return;

    for (const [styleId, btn] of this._styleBtns.entries()) {
      const isStyleActive = selectedShelf.styleId === styleId;
      btn.classList.toggle('is-active', isStyleActive);
      btn.setAttribute('aria-pressed', isStyleActive ? 'true' : 'false');
    }

    for (const [finishId, btn] of this._finishBtns.entries()) {
      const isFinishActive = selectedShelf.finishId === finishId;
      btn.classList.toggle('is-active', isFinishActive);
      btn.setAttribute('aria-pressed', isFinishActive ? 'true' : 'false');
    }

    const safeBays = BAYS_ICON_MAP[selectedShelf.bays] ? selectedShelf.bays : 2;
    setBtnIcon(this._btnBays, BAYS_ICON_MAP[safeBays]);
    setBtnTitle(this._btnBays, `开间列数：${safeBays}列`);

    const safeTiers = TIERS_ICON_MAP[selectedShelf.tiers] ? selectedShelf.tiers : 4;
    setBtnIcon(this._btnTiers, TIERS_ICON_MAP[safeTiers]);
    setBtnTitle(this._btnTiers, `层数：${safeTiers}层`);

    if (safeTiers <= 2) {
      this._btnRail.disabled = true;
      this._btnRail.classList.remove('is-active');
      this._btnRail.setAttribute('aria-pressed', 'false');
      setBtnTitle(this._btnRail, '滑梯导轨：不可用');
    } else {
      const railActive = Boolean(selectedShelf.hasRail);
      this._btnRail.disabled = false;
      this._btnRail.classList.toggle('is-active', railActive);
      this._btnRail.setAttribute('aria-pressed', railActive ? 'true' : 'false');
      setBtnTitle(this._btnRail, railActive ? '滑梯导轨：开启' : '滑梯导轨：关闭');
    }

    const blankBookCount = Math.max(0, Number(selectedShelf.blankBookCount) || 0);
    if (this._btnAddBlankBooks) {
      this._btnAddBlankBooks.disabled = false;
      setBtnTitle(this._btnAddBlankBooks, '补充空白书');
    }
    if (this._btnRemoveBlankBooks) {
      this._btnRemoveBlankBooks.disabled = blankBookCount <= 0;
      setBtnTitle(this._btnRemoveBlankBooks, blankBookCount > 0 ? '移除空白书' : '无空白书可移除');
    }

    const arrangeKey = BOOK_ARRANGEMENT_META[selectedShelf.bookArrangement]
      ? selectedShelf.bookArrangement
      : 'mixed';
    const arrangeMeta = BOOK_ARRANGEMENT_META[arrangeKey];
    setBtnIcon(this._btnBookArrangement, arrangeMeta.icon);
    setBtnTitle(this._btnBookArrangement, `摆书方式：${arrangeMeta.label}`);
  }

  dispose() {
    this._root?.remove();
    this._root = null;
    this._subbar = null;
    this._ladderSubbar = null;
    this._tableSubbar = null;
    this._mainbar = null;
    this._presetBtns.clear();
    this._styleBtns.clear();
    this._finishBtns.clear();
    this._ladderFormBtns.clear();
    this._ladderFinishBtns.clear();
    this._tableStyleBtns.clear();
    this._tableFinishBtns.clear();
    this._btnBays = null;
    this._btnTiers = null;
    this._btnRail = null;
    this._btnAddBlankBooks = null;
    this._btnRemoveBlankBooks = null;
    this._btnBookArrangement = null;
    this._btnLadderSnap = null;
    this._btnTableLamp = null;
    this._btnTableAdd = null;
    this._btnAdd = null;
    this._btnLadder = null;
    this._btnTable = null;
    this._btnDuplicate = null;
    this._btnDelete = null;
    this._btnUndo = null;
    this._btnRestore = null;
    this._btnClose = null;
  }
}
