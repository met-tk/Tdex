const SVG_NS = 'http://www.w3.org/2000/svg';

function addSvgEl(parent, tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  parent.appendChild(el);
  return el;
}

/**
 * 构建子页面外部古典细金圆环 SVG 徽章（全几何路径，严禁任何文字或 Emoji）
 */
export function createEmblemSvg(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('subpage-emblem-svg');

  addSvgEl(svg, 'circle', {
    cx: 18,
    cy: 18,
    r: 15.6,
    stroke: 'currentColor',
    'stroke-width': 0.85,
    opacity: 0.36,
  });

  if (name === 'quill') {
    addSvgEl(svg, 'path', {
      d: 'M24.6 10.2C20.2 10.6 16.4 13.6 14.3 18.0L12.0 24.4L18.4 22.1C22.8 20.0 25.4 15.8 24.6 10.2Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.4 25.8L12.0 24.4M16.1 15.4L20.8 14.6M14.7 19.1L19.0 18.6',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'sealCheck') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 10.8,
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-dasharray': '2.2 2.2',
      opacity: 0.72,
    });
    addSvgEl(svg, 'path', {
      d: 'M13.2 18.4L16.7 21.8L23.2 14.6',
      stroke: 'currentColor',
      'stroke-width': 1.45,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'paperSwatch') {
    addSvgEl(svg, 'path', {
      d: 'M12.4 12.6L19.8 11.4L21.0 13.6',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.56,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.6 15.2H21.2L22.6 18.2V25.2H11.6V15.2Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M20.2 15.2V18.4H22.6M14.2 19.2H19.4M14.2 22.0H18.0',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'coverPalette') {
    addSvgEl(svg, 'rect', {
      x: 11.4,
      y: 10.4,
      width: 13.2,
      height: 15.2,
      rx: 1.8,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M14.2 10.4V25.6',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      opacity: 0.7,
    });
    addSvgEl(svg, 'path', {
      d: 'M19.4 14.8L21.8 18.0L19.4 21.2L17.0 18.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'addLeaf') {
    addSvgEl(svg, 'path', {
      d: 'M12.2 10.8H19.4L23.4 14.8V25.2H12.2V10.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M17.8 15.4V21.0M15.0 18.2H20.6',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'closeCross') {
    addSvgEl(svg, 'path', {
      d: 'M13.2 13.2L22.8 22.8M22.8 13.2L13.2 22.8',
      stroke: 'currentColor',
      'stroke-width': 1.35,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'tabBooks') {
    addSvgEl(svg, 'rect', {
      x: 11.2,
      y: 10.6,
      width: 13.6,
      height: 14.8,
      rx: 1.6,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M14.4 10.6V25.4M17.2 14.8H21.8M17.2 18.4H21.8',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'tabSheets') {
    addSvgEl(svg, 'path', {
      d: 'M13.4 10.4H22.2L24.4 12.8V22.4',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.56,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.2 13.0H18.8L21.4 15.6V25.4H11.2V13.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M14.0 18.2H18.6M14.0 21.4H17.4',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'tabVault') {
    addSvgEl(svg, 'path', {
      d: 'M10.8 16.4V23.8H25.2V16.4M10.2 13.4H25.8L24.6 16.4H11.4L10.2 13.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M15.4 19.6H20.6',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (
    name === 'floraScopeLeft' ||
    name === 'floraScopeRight' ||
    name === 'floraScopeTop' ||
    name === 'floraScopeBottom' ||
    name === 'floraScopeSides' ||
    name === 'floraScopeTopBottom' ||
    name === 'floraScopeBottomRight' ||
    name === 'floraScopeAll'
  ) {
    const hasLeft = name === 'floraScopeLeft' || name === 'floraScopeSides' || name === 'floraScopeAll';
    const hasRight =
      name === 'floraScopeRight' ||
      name === 'floraScopeSides' ||
      name === 'floraScopeBottomRight' ||
      name === 'floraScopeAll';
    const hasTop = name === 'floraScopeTop' || name === 'floraScopeTopBottom' || name === 'floraScopeAll';
    const hasBottom =
      name === 'floraScopeBottom' ||
      name === 'floraScopeTopBottom' ||
      name === 'floraScopeBottomRight' ||
      name === 'floraScopeAll';

    addSvgEl(svg, 'rect', {
      x: 9.2,
      y: 10.2,
      width: 17.6,
      height: 15.6,
      rx: 2.2,
      stroke: 'currentColor',
      'stroke-width': 1.05,
      opacity: 0.48,
    });
    if (hasRight) {
      addSvgEl(svg, 'path', {
        d: 'M24.2 12.2C22.2 14.0 21.8 16.0 23.6 18.0C21.8 20.0 22.2 22.0 24.2 23.8',
        stroke: 'currentColor',
        'stroke-width': 1.45,
        'stroke-linecap': 'round',
      });
      addSvgEl(svg, 'circle', { cx: 23.8, cy: 18.0, r: 1.5, fill: 'currentColor' });
    }
    if (hasLeft) {
      addSvgEl(svg, 'path', {
        d: 'M11.8 12.2C13.8 14.0 14.2 16.0 12.4 18.0C14.2 20.0 13.8 22.0 11.8 23.8',
        stroke: 'currentColor',
        'stroke-width': 1.45,
        'stroke-linecap': 'round',
      });
      addSvgEl(svg, 'circle', { cx: 12.2, cy: 18.0, r: 1.5, fill: 'currentColor' });
    }
    if (hasTop) {
      const x1 = hasLeft ? 13.6 : 12.0;
      const x2 = hasRight ? 22.4 : 24.0;
      addSvgEl(svg, 'path', {
        d: `M${x1} 12.0C${x1 + 1.8} 14.0 16.0 14.4 18.0 12.6C20.0 14.4 ${x2 - 1.8} 14.0 ${x2} 12.0`,
        stroke: 'currentColor',
        'stroke-width': 1.45,
        'stroke-linecap': 'round',
      });
      addSvgEl(svg, 'circle', { cx: 18.0, cy: 12.4, r: 1.5, fill: 'currentColor' });
    }
    if (hasBottom) {
      const x1 = hasLeft ? 13.6 : 12.0;
      const x2 = hasRight ? 22.4 : 24.0;
      addSvgEl(svg, 'path', {
        d: `M${x1} 24.0C${x1 + 1.8} 22.0 16.0 21.6 18.0 23.4C20.0 21.6 ${x2 - 1.8} 22.0 ${x2} 24.0`,
        stroke: 'currentColor',
        'stroke-width': 1.45,
        'stroke-linecap': 'round',
      });
      addSvgEl(svg, 'circle', { cx: 18.0, cy: 23.6, r: 1.5, fill: 'currentColor' });
    }
    return svg;
  }

  if (name === 'floraDensity') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 26.8V11.8M18.0 26.8C13.6 23.6 10.0 21.0 8.6 18.6C12.2 17.6 15.2 19.2 18.0 22.8M18.0 26.8C22.4 23.6 26.0 21.0 27.4 18.6C23.8 17.6 20.8 19.2 18.0 22.8M18.0 20.8C14.6 18.0 11.4 15.6 10.6 13.0C13.6 12.8 16.0 14.6 18.0 17.4M18.0 20.8C21.4 18.0 24.6 15.6 25.4 13.0C22.4 12.8 20.0 14.6 18.0 17.4',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 18.0, cy: 10.2, r: 1.6, fill: 'currentColor' });
    return svg;
  }

  if (name === 'floraSpread') {
    addSvgEl(svg, 'path', {
      d: 'M15.0 15.0L10.2 10.2M21.0 15.0L25.8 10.2M15.0 21.0L10.2 25.8M21.0 21.0L25.8 25.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.0 13.6V10.0H13.6M22.4 10.0H26.0V13.6M10.0 22.4V26.0H13.6M22.4 26.0H26.0V22.4',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 18.0, cy: 18.0, r: 2.2, stroke: 'currentColor', 'stroke-width': 1.2 });
    return svg;
  }

  if (name === 'gear') {
    addSvgEl(svg, 'path', {
      d: 'M16.4 8.2H19.6L20.2 10.6C21.0 10.9 21.8 11.2 22.5 11.7L24.6 10.5L26.9 12.8L25.7 14.9C26.2 15.6 26.5 16.4 26.8 17.2L29.2 17.8V21.0L26.8 21.6C26.5 22.4 26.2 23.2 25.7 23.9L26.9 26.0L24.6 28.3L22.5 27.1C21.8 27.6 21.0 27.9 20.2 28.2L19.6 30.6H16.4L15.8 28.2C15.0 27.9 14.2 27.6 13.5 27.1L11.4 28.3L9.1 26.0L10.3 23.9C9.8 23.2 9.5 22.4 9.2 21.6L6.8 21.0V17.8L9.2 17.2C9.5 16.4 9.8 15.6 10.3 14.9L9.1 12.8L11.4 10.5L13.5 11.7C14.2 11.2 15.0 10.9 15.8 10.6L16.4 8.2Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
      transform: 'translate(0 -1.4)',
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 3.6,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    return svg;
  }

  if (name === 'flora') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 27.2V12.4M18.0 27.2C14.8 23.0 11.4 20.6 9.2 19.8C12.2 17.8 15.2 18.8 18.0 22.2M18.0 27.2C21.2 23.0 24.6 20.6 26.8 19.8C23.8 17.8 20.8 18.8 18.0 22.2',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 12.4C15.6 11.6 14.8 9.2 18.0 7.6C21.2 9.2 20.4 11.6 18.0 12.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'butterfly') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 12.5V24.6',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 15.8C15.2 10.6 9.0 9.6 8.8 14.6C8.6 17.8 13.0 19.4 18.0 18.6M18.0 15.8C20.8 10.6 27.0 9.6 27.2 14.6C27.4 17.8 23.0 19.4 18.0 18.6',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 19.0C14.2 19.8 10.6 22.4 12.2 25.4C13.6 27.4 16.6 25.0 18.0 22.0M18.0 19.0C21.8 19.8 25.4 22.4 23.8 25.4C22.4 27.4 19.4 25.0 18.0 22.0',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'bookshelf') {
    addSvgEl(svg, 'rect', {
      x: 9.8,
      y: 9.8,
      width: 16.4,
      height: 16.4,
      rx: 1.4,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.8 18.0H26.2M18.0 9.8V26.2M12.6 12.2V18.0M15.0 13.0V18.0M20.6 20.6V26.2M23.2 21.4V26.2',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'character') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 13.6,
      r: 3.4,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.8 25.6C12.3 21.6 14.9 19.4 18.0 19.4C21.1 19.4 23.7 21.6 24.2 25.6',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'bookVolume') {
    addSvgEl(svg, 'path', {
      d: 'M11.6 10.6C11.6 9.8 12.3 9.2 13.1 9.2H23.6V26.4H13.1C12.3 26.4 11.6 25.8 11.6 25.0V10.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M14.4 9.2V26.4M17.2 14.6L19.0 12.8L20.8 14.6L19.0 16.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'deskProps') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 10.8C22.2 10.8 25.6 13.8 25.6 17.6C25.6 21.0 23.0 23.4 20.6 23.4C19.3 23.4 18.6 22.4 18.8 21.4C19.0 20.4 18.0 19.6 17.0 20.0C14.2 21.2 10.4 20.4 10.4 17.4C10.4 13.6 13.8 10.8 18.0 10.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    for (const [cx, cy] of [
      [14.6, 15.2],
      [18.2, 13.8],
      [21.6, 15.6],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r: 1.05, fill: 'currentColor' });
    }
    addSvgEl(svg, 'path', {
      d: 'M12.2 25.8L23.8 25.8',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'sunbeamVfx') {
    addSvgEl(svg, 'path', {
      d: 'M10.2 11.4L22.2 25.6M15.4 9.6L26.2 22.6',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      opacity: 0.72,
    });
    for (const [cx, cy, r] of [
      [11.8, 22.4, 1.2],
      [23.2, 13.4, 1.35],
      [19.2, 18.0, 1.0],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor' });
    }
    return svg;
  }

  if (name === 'postFxPrism') {
    addSvgEl(svg, 'circle', {
      cx: 15.6,
      cy: 16.0,
      r: 4.4,
      stroke: 'currentColor',
      'stroke-width': 1.18,
      opacity: 0.92,
    });
    addSvgEl(svg, 'circle', {
      cx: 20.4,
      cy: 16.0,
      r: 4.4,
      stroke: 'currentColor',
      'stroke-width': 1.18,
      opacity: 0.78,
    });
    addSvgEl(svg, 'circle', {
      cx: 18.0,
      cy: 20.1,
      r: 4.4,
      stroke: 'currentColor',
      'stroke-width': 1.18,
      opacity: 0.85,
    });
    addSvgEl(svg, 'path', {
      d: 'M25.4 9.8L26.0 11.5L27.7 12.1L26.0 12.7L25.4 14.4L24.8 12.7L23.1 12.1L24.8 11.5Z',
      fill: 'currentColor',
    });
    return svg;
  }

  if (name === 'vignette') {
    addSvgEl(svg, 'rect', {
      x: 9.6,
      y: 11.2,
      width: 16.8,
      height: 13.6,
      rx: 2.2,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'ellipse', {
      cx: 18,
      cy: 18,
      rx: 5.2,
      ry: 3.8,
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-dasharray': '2.4 2.0',
    });
    return svg;
  }

  if (name === 'zoomLens') {
    addSvgEl(svg, 'circle', {
      cx: 16.4,
      cy: 16.4,
      r: 5.2,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M20.2 20.2L25.4 25.4M14.4 16.4H18.4M16.4 14.4V18.4',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'windSway') {
    addSvgEl(svg, 'path', {
      d: 'M9.6 15.2H22.2C24.2 15.2 25.2 13.4 23.6 12.2M9.6 19.2H25.2C26.8 19.2 27.0 21.6 25.0 22.4M11.6 23.0H19.4',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'compassCenter') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 6.8,
      stroke: 'currentColor',
      'stroke-width': 1.15,
      opacity: 0.72,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 8.8V12.2M18.0 23.8V27.2M8.8 18.0H12.2M23.8 18.0H27.2',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 18, cy: 18, r: 1.8, fill: 'currentColor' });
    return svg;
  }

  if (name === 'portalPulse') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 7.4,
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-dasharray': '2.4 2.4',
      opacity: 0.72,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 12.4L19.6 16.4L23.6 18.0L19.6 19.6L18.0 23.6L16.4 19.6L12.4 18.0L16.4 16.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'resetRing') {
    addSvgEl(svg, 'path', {
      d: 'M24.6 18.0A6.6 6.6 0 1 1 22.4 13.0',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M22.8 9.8L22.6 13.6L18.8 13.2',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'timeAfternoon') {
    addSvgEl(svg, 'circle', { cx: 18, cy: 18, r: 4.0, stroke: 'currentColor', 'stroke-width': 1.25 });
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      addSvgEl(svg, 'line', {
        x1: (18 + Math.cos(a) * 6.0).toFixed(1),
        y1: (18 + Math.sin(a) * 6.0).toFixed(1),
        x2: (18 + Math.cos(a) * 8.2).toFixed(1),
        y2: (18 + Math.sin(a) * 8.2).toFixed(1),
        stroke: 'currentColor',
        'stroke-width': 1.2,
        'stroke-linecap': 'round',
      });
    }
    return svg;
  }

  if (name === 'timeDusk') {
    addSvgEl(svg, 'path', {
      d: 'M10.4 21.8H25.6M13.2 21.8A4.8 4.8 0 0 1 22.8 21.8M18.0 11.4V14.0M12.8 14.0L14.4 15.8M23.2 14.0L21.6 15.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'timeNight') {
    addSvgEl(svg, 'path', {
      d: 'M20.6 11.2A6.8 6.8 0 1 0 25.0 21.2A5.2 5.2 0 0 1 20.6 11.2Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 23.4, cy: 13.6, r: 1.1, fill: 'currentColor' });
    return svg;
  }

  if (name === 'timeMorning') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 11.0L20.4 15.6L25.0 18.0L20.4 20.4L18.0 25.0L15.6 20.4L11.0 18.0L15.6 15.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'charOrb0' || name === 'charOrb1' || name === 'charOrb2' || name === 'charOrb3') {
    addSvgEl(svg, 'circle', { cx: 18, cy: 16.5, r: 3.2, stroke: 'currentColor', 'stroke-width': 1.2 });
    const dotXs = {
      charOrb0: [18],
      charOrb1: [15.4, 20.6],
      charOrb2: [14.0, 18.0, 22.0],
      charOrb3: [12.8, 16.2, 19.8, 23.2],
    }[name];
    for (const cx of dotXs) {
      addSvgEl(svg, 'circle', { cx, cy: 23.6, r: 1.25, fill: 'currentColor' });
    }
    return svg;
  }

  if (name === 'floraRotAngle') {
    addSvgEl(svg, 'path', {
      d: 'M11.6 14.0A7.6 7.6 0 1 1 13.6 24.4',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.2 11.4L11.6 14.0L14.4 13.2',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M14.4 21.6C15.0 17.2 17.6 14.8 21.6 14.2C21.0 18.2 18.6 20.8 14.4 21.6ZM14.4 21.6L19.2 16.8',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'floraRotVariance') {
    addSvgEl(svg, 'path', {
      d: 'M11.4 13.8A9.8 9.8 0 0 1 24.6 13.8',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M13.6 11.8L11.4 13.8L13.8 15.0M22.4 11.8L24.6 13.8L22.2 15.0',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 25.4C15.2 22.8 13.2 20.0 12.2 16.8C15.2 17.2 17.2 19.6 18.0 25.4ZM18.0 25.4C20.8 22.8 22.8 20.0 23.8 16.8C20.8 17.2 18.8 19.6 18.0 25.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 25.4V15.4',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-dasharray': '1.8 2.0',
      opacity: 0.56,
    });
    return svg;
  }

  if (name === 'floraScaleBase') {
    addSvgEl(svg, 'path', {
      d: 'M11.4 24.6L14.6 21.4M11.4 21.6V24.6H14.4M24.6 11.4L21.4 14.6M21.6 11.4H24.6V14.4',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M14.4 21.6C14.8 17.2 17.2 14.8 21.6 14.4C21.2 18.8 18.8 21.2 14.4 21.6ZM15.4 20.6L20.2 15.8',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'floraScaleVariance') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 25.0H26.2',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      opacity: 0.52,
    });
    addSvgEl(svg, 'path', {
      d: 'M12.6 25.0V20.6M12.6 23.4C10.8 22.0 10.8 19.8 12.6 19.0C14.4 19.8 14.4 22.0 12.6 23.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 25.0V12.4M18.0 21.6C15.2 19.2 15.2 14.6 18.0 11.6C20.8 14.6 20.8 19.2 18.0 21.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M23.6 25.0V17.4M23.6 22.6C21.6 20.8 21.6 17.6 23.6 15.8C25.6 17.6 25.6 20.8 23.6 22.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'studioBrush') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 24.2C12.2 19.8 15.4 20.6 17.8 17.8C20.0 15.2 21.8 13.6 25.4 11.6',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-dasharray': '2.2 2.2',
      opacity: 0.78,
    });
    addSvgEl(svg, 'path', {
      d: 'M20.6 10.6L25.8 10.2L24.2 15.2L19.8 13.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 11.2, cy: 23.0, r: 1.6, fill: 'currentColor' });
    addSvgEl(svg, 'circle', { cx: 16.4, cy: 19.0, r: 1.4, fill: 'currentColor', opacity: 0.85 });
    return svg;
  }

  if (name === 'brushTrough') {
    addSvgEl(svg, 'path', {
      d: 'M10.4 22.6L16.8 16.2L19.4 18.8L13.0 25.2Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M17.8 15.2L23.2 10.8L25.6 13.4L20.2 17.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'brushPot') {
    addSvgEl(svg, 'path', {
      d: 'M10.6 24.2C14.0 19.2 19.2 16.4 25.2 12.0',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-dasharray': '1.8 2.0',
      opacity: 0.52,
    });
    addSvgEl(svg, 'rect', { x: 9.6, y: 21.4, width: 4.4, height: 4.4, rx: 1.0, stroke: 'currentColor', 'stroke-width': 1.25 });
    addSvgEl(svg, 'rect', { x: 15.8, y: 15.8, width: 4.4, height: 4.4, rx: 1.0, stroke: 'currentColor', 'stroke-width': 1.25 });
    addSvgEl(svg, 'rect', { x: 22.0, y: 10.4, width: 4.4, height: 4.4, rx: 1.0, stroke: 'currentColor', 'stroke-width': 1.25 });
    return svg;
  }

  if (name === 'brushMixed') {
    addSvgEl(svg, 'rect', { x: 9.6, y: 21.2, width: 4.2, height: 4.2, rx: 0.9, stroke: 'currentColor', 'stroke-width': 1.2 });
    addSvgEl(svg, 'path', {
      d: 'M14.8 20.0L20.4 14.4L22.6 16.6L17.0 22.2Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'rect', { x: 22.2, y: 10.4, width: 4.2, height: 4.2, rx: 0.9, stroke: 'currentColor', 'stroke-width': 1.2 });
    return svg;
  }

  if (name === 'undoStroke') {
    addSvgEl(svg, 'path', {
      d: 'M12.2 16.2H20.2A4.6 4.6 0 1 1 20.2 25.4H14.8',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M15.4 12.8L11.8 16.2L15.4 19.6',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'clearPlanters') {
    addSvgEl(svg, 'rect', {
      x: 10.6,
      y: 11.4,
      width: 14.8,
      height: 13.2,
      rx: 2.0,
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-dasharray': '2.4 2.2',
      opacity: 0.72,
    });
    addSvgEl(svg, 'path', {
      d: 'M14.8 14.8L21.2 21.2M21.2 14.8L14.8 21.2',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'restorePreset') {
    addSvgEl(svg, 'rect', {
      x: 10.2,
      y: 11.0,
      width: 15.6,
      height: 14.0,
      rx: 2.0,
      stroke: 'currentColor',
      'stroke-width': 1.1,
      opacity: 0.56,
    });
    addSvgEl(svg, 'path', {
      d: 'M14.2 18.0A3.8 3.8 0 1 1 18.0 21.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M12.6 16.4L14.2 18.4L16.2 16.8',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'cameraAperture') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 8.2,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 2.8,
      stroke: 'currentColor',
      'stroke-width': 1.15,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const aNext = a + 0.68;
      addSvgEl(svg, 'line', {
        x1: (18 + Math.cos(a) * 2.8).toFixed(1),
        y1: (18 + Math.sin(a) * 2.8).toFixed(1),
        x2: (18 + Math.cos(aNext) * 7.9).toFixed(1),
        y2: (18 + Math.sin(aNext) * 7.9).toFixed(1),
        stroke: 'currentColor',
        'stroke-width': 1.05,
        'stroke-linecap': 'round',
      });
    }
    return svg;
  }

  if (name === 'studioBookshelf') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 25.2H21.8M10.6 25.2V15.2C10.6 12.4 13.0 10.4 15.8 9.4C18.6 10.4 21.0 12.4 21.0 15.2V25.2',
      stroke: 'currentColor',
      'stroke-width': 1.24,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.6 16.6H21.0M10.6 21.0H21.0M15.8 11.8V25.2M12.6 18.0V21.0M14.1 17.6V21.0M17.6 22.4V25.2M19.2 22.0V25.2',
      stroke: 'currentColor',
      'stroke-width': 1.08,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M24.2 9.4L25.0 11.6L27.2 12.4L25.0 13.2L24.2 15.4L23.4 13.2L21.2 12.4L23.4 11.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'shelfPresetTwin') {
    addSvgEl(svg, 'rect', {
      x: 9.8,
      y: 10.6,
      width: 16.4,
      height: 14.8,
      rx: 2.2,
      stroke: 'currentColor',
      'stroke-width': 1.0,
      opacity: 0.36,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.0 13.4L16.8 12.4L17.2 14.8L11.4 15.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M25.0 13.4L19.2 12.4L18.8 14.8L24.6 15.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M14.1 12.9L14.5 15.3M21.9 12.9L21.5 15.3',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      opacity: 0.72,
    });
    addSvgEl(svg, 'circle', {
      cx: 18.0,
      cy: 20.2,
      r: 1.7,
      stroke: 'currentColor',
      'stroke-width': 1.05,
      opacity: 0.56,
    });
    return svg;
  }

  if (name === 'shelfPresetGothic') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 8.6L18.7 10.1L20.2 10.6L18.7 11.1L18.0 12.4L17.3 11.1L15.8 10.6L17.3 10.1Z',
      fill: 'currentColor',
      opacity: 0.88,
    });
    addSvgEl(svg, 'rect', {
      x: 14.8,
      y: 12.6,
      width: 6.4,
      height: 2.3,
      rx: 0.5,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M10.2 18.8L13.8 14.8L15.5 16.3L11.9 20.3ZM25.8 18.8L22.2 14.8L20.5 16.3L24.1 20.3Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M12.2 22.8L15.0 17.2H21.0L23.8 22.8',
      stroke: 'currentColor',
      'stroke-width': 0.95,
      'stroke-dasharray': '1.8 1.8',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.44,
    });
    addSvgEl(svg, 'circle', { cx: 18.0, cy: 21.2, r: 1.35, fill: 'currentColor', opacity: 0.62 });
    return svg;
  }

  if (name === 'shelfPresetBaroque') {
    addSvgEl(svg, 'rect', {
      x: 11.8,
      y: 11.2,
      width: 5.4,
      height: 2.3,
      rx: 0.5,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'rect', {
      x: 18.8,
      y: 11.2,
      width: 5.4,
      height: 2.3,
      rx: 0.5,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'rect', {
      x: 10.2,
      y: 15.0,
      width: 2.3,
      height: 8.6,
      rx: 0.5,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'rect', {
      x: 23.5,
      y: 15.0,
      width: 2.3,
      height: 8.6,
      rx: 0.5,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'ellipse', {
      cx: 18.0,
      cy: 19.4,
      rx: 2.5,
      ry: 3.1,
      stroke: 'currentColor',
      'stroke-width': 1.0,
      opacity: 0.42,
    });
    addSvgEl(svg, 'path', {
      d: 'M13.8 24.0H22.2',
      stroke: 'currentColor',
      'stroke-width': 0.95,
      'stroke-dasharray': '1.8 2.0',
      'stroke-linecap': 'round',
      opacity: 0.42,
    });
    return svg;
  }

  if (name === 'shelfPresetConservatory') {
    addSvgEl(svg, 'rect', {
      x: 9.8,
      y: 10.6,
      width: 16.4,
      height: 14.8,
      rx: 2.4,
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-dasharray': '2.2 2.0',
      opacity: 0.48,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.6 13.5L16.6 12.6L17.0 14.7L12.0 15.6ZM24.4 13.5L19.4 12.6L19.0 14.7L24.0 15.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'rect', {
      x: 11.4,
      y: 17.6,
      width: 2.2,
      height: 5.4,
      rx: 0.5,
      stroke: 'currentColor',
      'stroke-width': 1.22,
    });
    addSvgEl(svg, 'rect', {
      x: 21.8,
      y: 19.6,
      width: 2.6,
      height: 2.6,
      rx: 0.6,
      stroke: 'currentColor',
      'stroke-width': 1.05,
      opacity: 0.72,
    });
    addSvgEl(svg, 'circle', { cx: 18.2, cy: 20.2, r: 1.35, stroke: 'currentColor', 'stroke-width': 1.0, opacity: 0.56 });
    return svg;
  }

  if (name === 'shelfStyleImperial') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 11.4H26.2M10.6 13.2H25.4M10.2 25.2H25.8',
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M12.2 12.3H13.2M15.6 12.3H16.6M19.4 12.3H20.4M22.8 12.3H23.8',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      opacity: 0.78,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.2 13.2V25.2M12.6 13.2V25.2M23.4 13.2V25.2M24.8 13.2V25.2M18.0 13.2V25.2M12.6 17.2H23.4M12.6 21.2H23.4',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'shelfStyleGothic') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 7.6V9.2M11.4 12.0V14.8M24.6 12.0V14.8M10.2 25.4H25.8',
      stroke: 'currentColor',
      'stroke-width': 1.24,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M11.4 25.4V15.6C11.4 12.5 14.4 10.3 18.0 9.0C21.6 10.3 24.6 12.5 24.6 15.6V25.4',
      stroke: 'currentColor',
      'stroke-width': 1.26,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18.0,
      cy: 13.5,
      r: 1.75,
      stroke: 'currentColor',
      'stroke-width': 1.05,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 11.5V15.5M16.0 13.5H20.0M18.0 16.6V25.4M11.4 17.2H24.6M11.4 21.3H24.6',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'shelfStyleBaroque') {
    addSvgEl(svg, 'path', {
      d: 'M10.4 14.0C11.8 11.2 14.2 10.5 15.8 12.1M25.6 14.0C24.2 11.2 21.8 10.5 20.2 12.1',
      stroke: 'currentColor',
      'stroke-width': 1.24,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 9.2L19.5 11.3L18.0 13.4L16.5 11.3Z',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M11.4 25.2V16.8A3.3 3.3 0 0 1 18.0 16.8V25.2M18.0 16.8A3.3 3.3 0 0 1 24.6 16.8V25.2M10.2 25.2H25.8M11.4 19.8H24.6M11.4 22.6H24.6',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'shelfStyleConservatory') {
    addSvgEl(svg, 'path', {
      d: 'M10.6 12.0H25.4M10.6 14.2H25.4M12.6 12.0V14.2M15.3 12.0V14.2M18.0 12.0V14.2M20.7 12.0V14.2M23.4 12.0V14.2',
      stroke: 'currentColor',
      'stroke-width': 1.08,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'rect', {
      x: 10.6,
      y: 14.2,
      width: 14.8,
      height: 10.8,
      rx: 0.7,
      stroke: 'currentColor',
      'stroke-width': 1.24,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.8 25.0H26.2M18.0 14.2V25.0M10.6 19.8H25.4',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M12.0 19.8V17.4A2.3 2.2 0 0 1 16.6 17.4V19.8M19.4 19.8V17.4A2.3 2.2 0 0 1 24.0 17.4V19.8',
      stroke: 'currentColor',
      'stroke-width': 0.98,
      opacity: 0.76,
    });
    return svg;
  }

  if (name === 'shelfAdd') {
    addSvgEl(svg, 'rect', {
      x: 10.2,
      y: 13.2,
      width: 10.6,
      height: 12.0,
      rx: 0.9,
      stroke: 'currentColor',
      'stroke-width': 1.24,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.6 13.2H21.4M9.6 25.2H21.4M10.2 19.2H20.8M15.5 13.2V25.2M12.4 15.4V19.2M17.8 21.4V25.2',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M24.0 9.8V15.0M21.4 12.4H26.6',
      stroke: 'currentColor',
      'stroke-width': 1.38,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'shelfDuplicate') {
    addSvgEl(svg, 'path', {
      d: 'M10.4 21.4V10.8H20.6V13.6M10.4 16.0H14.2M15.5 10.8V13.6',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.56,
    });
    addSvgEl(svg, 'rect', {
      x: 14.2,
      y: 13.8,
      width: 11.0,
      height: 11.4,
      rx: 0.9,
      stroke: 'currentColor',
      'stroke-width': 1.26,
    });
    addSvgEl(svg, 'path', {
      d: 'M14.2 19.5H25.2M19.7 13.8V25.2M16.5 15.8V19.5M22.2 21.4V25.2',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'shelfDelete') {
    addSvgEl(svg, 'path', {
      d: 'M10.6 11.6H25.4M11.6 11.6V24.8H24.4V11.6M10.6 24.8H25.4',
      stroke: 'currentColor',
      'stroke-width': 1.24,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M15.2 15.4L20.8 21.0M20.8 15.4L15.2 21.0',
      stroke: 'currentColor',
      'stroke-width': 1.36,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'shelfBays1' || name === 'shelfBays2' || name === 'shelfBays3') {
    const cfg = {
      shelfBays1: { x: 13.6, w: 8.8, corniceX1: 12.8, corniceX2: 23.2, dividers: [] },
      shelfBays2: { x: 11.2, w: 13.6, corniceX1: 10.4, corniceX2: 25.6, dividers: [18.0] },
      shelfBays3: { x: 9.8, w: 16.4, corniceX1: 9.2, corniceX2: 26.8, dividers: [15.27, 20.73] },
    }[name];
    addSvgEl(svg, 'path', {
      d: `M${cfg.corniceX1} 10.8H${cfg.corniceX2}M${cfg.corniceX1} 25.2H${cfg.corniceX2}`,
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'rect', {
      x: cfg.x,
      y: 10.8,
      width: cfg.w,
      height: 14.4,
      rx: 0.6,
      stroke: 'currentColor',
      'stroke-width': 1.26,
    });
    addSvgEl(svg, 'path', {
      d: `M${cfg.x} 15.6H${(cfg.x + cfg.w).toFixed(2)}M${cfg.x} 20.4H${(cfg.x + cfg.w).toFixed(2)}`,
      stroke: 'currentColor',
      'stroke-width': 0.95,
      opacity: 0.38,
    });
    for (const dx of cfg.dividers) {
      addSvgEl(svg, 'line', {
        x1: dx.toFixed(2),
        y1: 10.8,
        x2: dx.toFixed(2),
        y2: 25.2,
        stroke: 'currentColor',
        'stroke-width': 1.32,
      });
    }
    return svg;
  }

  if (name === 'shelfTiers2' || name === 'shelfTiers3' || name === 'shelfTiers4') {
    const cfg = {
      shelfTiers2: { top: 14.6, bottom: 25.4, shelves: [20.0] },
      shelfTiers3: { top: 12.2, bottom: 25.4, shelves: [16.6, 21.0] },
      shelfTiers4: { top: 10.2, bottom: 25.6, shelves: [14.05, 17.9, 21.75] },
    }[name];
    addSvgEl(svg, 'path', {
      d: `M10.4 ${cfg.top}H25.6M10.4 ${cfg.bottom}H25.6`,
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'rect', {
      x: 11.4,
      y: cfg.top,
      width: 13.2,
      height: (cfg.bottom - cfg.top).toFixed(2),
      rx: 0.6,
      stroke: 'currentColor',
      'stroke-width': 1.24,
    });
    addSvgEl(svg, 'line', {
      x1: 18.0,
      y1: cfg.top,
      x2: 18.0,
      y2: cfg.bottom,
      stroke: 'currentColor',
      'stroke-width': 0.95,
      opacity: 0.35,
    });
    for (const sy of cfg.shelves) {
      addSvgEl(svg, 'line', {
        x1: 11.4,
        y1: sy.toFixed(2),
        x2: 24.6,
        y2: sy.toFixed(2),
        stroke: 'currentColor',
        'stroke-width': 1.3,
      });
    }
    return svg;
  }

  if (name === 'shelfRail') {
    addSvgEl(svg, 'rect', {
      x: 11.4,
      y: 10.8,
      width: 13.2,
      height: 14.4,
      rx: 0.8,
      stroke: 'currentColor',
      'stroke-width': 1.0,
      opacity: 0.34,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.8 16.0H26.2',
      stroke: 'currentColor',
      'stroke-width': 1.5,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 9.6, cy: 16.0, r: 1.3, fill: 'currentColor' });
    addSvgEl(svg, 'circle', { cx: 26.4, cy: 16.0, r: 1.3, fill: 'currentColor' });
    addSvgEl(svg, 'circle', { cx: 15.6, cy: 15.2, r: 1.05, stroke: 'currentColor', 'stroke-width': 1.15 });
    addSvgEl(svg, 'circle', { cx: 20.6, cy: 15.2, r: 1.05, stroke: 'currentColor', 'stroke-width': 1.15 });
    addSvgEl(svg, 'path', {
      d: 'M15.6 16.3L14.3 25.4M20.6 16.3L19.3 25.4M15.1 19.6H20.1M14.7 22.6H19.7',
      stroke: 'currentColor',
      'stroke-width': 1.16,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'shelfArrangeMixed') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 11.8H26.2',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-linecap': 'round',
      opacity: 0.42,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.6 24.4H26.4',
      stroke: 'currentColor',
      'stroke-width': 1.35,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'rect', { x: 10.6, y: 14.2, width: 2.2, height: 10.2, rx: 0.35, stroke: 'currentColor', 'stroke-width': 1.2 });
    addSvgEl(svg, 'rect', { x: 13.3, y: 15.6, width: 2.1, height: 8.8, rx: 0.35, stroke: 'currentColor', 'stroke-width': 1.2 });
    addSvgEl(svg, 'path', {
      d: 'M16.1 15.2L18.0 14.6L20.2 23.8L18.3 24.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'rect', { x: 20.8, y: 22.0, width: 4.8, height: 2.4, rx: 0.35, stroke: 'currentColor', 'stroke-width': 1.18 });
    addSvgEl(svg, 'rect', { x: 21.2, y: 19.4, width: 4.2, height: 2.3, rx: 0.35, stroke: 'currentColor', 'stroke-width': 1.18 });
    return svg;
  }

  if (name === 'shelfArrangeNeat') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 11.8H26.2',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-linecap': 'round',
      opacity: 0.42,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.6 24.4H26.4',
      stroke: 'currentColor',
      'stroke-width': 1.35,
      'stroke-linecap': 'round',
    });
    for (const vx of [10.8, 13.8, 16.8, 19.8, 22.8]) {
      addSvgEl(svg, 'rect', {
        x: vx,
        y: 14.2,
        width: 2.3,
        height: 10.2,
        rx: 0.35,
        stroke: 'currentColor',
        'stroke-width': 1.18,
      });
    }
    addSvgEl(svg, 'path', {
      d: 'M10.8 16.8H25.1',
      stroke: 'currentColor',
      'stroke-width': 0.95,
      opacity: 0.54,
    });
    return svg;
  }

  if (name === 'libraryLadder') {
    // 顶部弯钩挂轨 + 倾斜古典滚轮书架梯 + 底座铜轮
    addSvgEl(svg, 'path', {
      d: 'M16.2 10.2C16.2 8.7 18.2 8.7 18.4 10.2L13.0 25.4M22.2 10.2C22.2 8.7 24.2 8.7 24.4 10.2L19.0 25.4',
      stroke: 'currentColor',
      'stroke-width': 1.32,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M17.2 13.6H23.2M15.9 17.2H21.9M14.6 20.8H20.6M13.3 24.2H19.3',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 12.6,
      cy: 26.6,
      r: 1.35,
      stroke: 'currentColor',
      'stroke-width': 1.15,
    });
    addSvgEl(svg, 'circle', {
      cx: 18.6,
      cy: 26.6,
      r: 1.35,
      stroke: 'currentColor',
      'stroke-width': 1.15,
    });
    return svg;
  }

  if (name === 'ladderRolling') {
    // 横贯黄铜导轨 + 弯钩滑轮挂轨梯
    addSvgEl(svg, 'path', {
      d: 'M8.8 11.4H27.2',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      opacity: 0.58,
    });
    addSvgEl(svg, 'path', {
      d: 'M16.6 11.4C16.6 9.8 18.4 9.8 18.4 11.4L13.4 25.6M22.0 11.4C22.0 9.8 23.8 9.8 23.8 11.4L18.8 25.6',
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M17.1 15.0H22.5M15.7 18.8H21.1M14.3 22.6H19.7',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 13.0, cy: 26.6, r: 1.25, fill: 'currentColor' });
    addSvgEl(svg, 'circle', { cx: 18.4, cy: 26.6, r: 1.25, fill: 'currentColor' });
    return svg;
  }

  if (name === 'ladderStep') {
    // GOSICK 哥特尖拱顶扶手 + A 字自支撑折梯 + 读本小台
    addSvgEl(svg, 'path', {
      d: 'M14.8 14.2V11.8C14.8 9.8 16.4 8.8 18.0 8.2C19.6 8.8 21.2 9.8 21.2 11.8V14.2',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M13.6 14.4H22.4M14.6 14.4L10.6 26.8M21.4 14.4L25.4 26.8',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M13.4 18.0H19.8M12.2 21.4H19.2M11.0 24.8H18.4',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.6 18.6L23.4 23.6M22.8 18.6L19.0 23.6',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-linecap': 'round',
      opacity: 0.65,
    });
    return svg;
  }

  if (name === 'ladderSnap') {
    // 磁吸贴轨图标：书架横轨 + 梯钩扣合 + 星芒锁定点
    addSvgEl(svg, 'path', {
      d: 'M9.0 13.6H27.0',
      stroke: 'currentColor',
      'stroke-width': 1.35,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 10.6, cy: 13.6, r: 1.1, fill: 'currentColor', opacity: 0.72 });
    addSvgEl(svg, 'circle', { cx: 25.4, cy: 13.6, r: 1.1, fill: 'currentColor', opacity: 0.72 });
    addSvgEl(svg, 'path', {
      d: 'M15.4 13.6C15.4 11.2 18.6 11.2 18.6 13.6V25.8M18.6 18.4H23.2M18.6 22.2H23.2M23.2 16.4V25.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M17.0 7.6L17.6 9.1L19.1 9.6L17.6 10.1L17.0 11.4L16.4 10.1L14.9 9.6L16.4 9.1Z',
      fill: 'currentColor',
      opacity: 0.88,
    });
    return svg;
  }

  if (name === 'fxTabColor') {
    addSvgEl(svg, 'path', {
      d: 'M16.5 12.4L13.2 22.1L23.1 19.9Z',
      stroke: 'currentColor',
      'stroke-width': 1.26,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M14.8 17.5L19.8 15.8M14.8 17.5L21.3 18.0',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      opacity: 0.76,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.1 15.6A9.2 9.2 0 0 1 17.2 8.8M26.9 20.4A9.2 9.2 0 0 1 18.8 27.2',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      opacity: 0.85,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.2 14.8A7.5 7.5 0 0 1 16.1 10.8M24.8 21.2A7.5 7.5 0 0 1 19.9 25.2',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-linecap': 'round',
      'stroke-dasharray': '2.0 1.8',
      opacity: 0.62,
    });
    return svg;
  }

  if (name === 'fxTabAtmosphere') {
    addSvgEl(svg, 'path', {
      d: 'M9.2 15.4L20.6 26.8M15.4 9.2L26.8 20.6',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      opacity: 0.74,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 14.8L18.8 17.2L21.2 18.0L18.8 18.8L18.0 21.2L17.2 18.8L14.8 18.0L17.2 17.2Z',
      fill: 'currentColor',
      opacity: 0.92,
    });
    for (const [cx, cy, r, op] of [
      [11.0, 22.6, 1.15, 0.86],
      [13.8, 25.2, 0.8, 0.65],
      [23.4, 11.4, 1.15, 0.86],
      [25.6, 14.2, 0.85, 0.68],
      [11.8, 11.8, 0.9, 0.7],
      [24.4, 23.8, 0.85, 0.65],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor', opacity: op });
    }
    return svg;
  }

  if (name === 'fxTabFlora') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 22.4C12.2 21.6 9.0 17.0 9.6 11.2C14.8 10.8 18.0 14.6 18.0 22.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.24,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 22.4C23.8 21.6 27.0 17.0 26.4 11.2C21.2 10.8 18.0 14.6 18.0 22.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.24,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 22.4V26.0M18.0 22.4Q14.0 17.8 11.5 13.6M18.0 22.4Q22.0 17.8 24.5 13.6',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      opacity: 0.84,
    });
    return svg;
  }

  if (name === 'fxTabCamera') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 14.0V9.8H14.0M22.0 9.8H26.2V14.0M9.8 22.0V26.2H14.0M22.0 26.2H26.2V22.0',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 4.8,
      stroke: 'currentColor',
      'stroke-width': 1.22,
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 2.0,
      stroke: 'currentColor',
      'stroke-width': 1.08,
      opacity: 0.8,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 11.6V13.2M18.0 22.8V24.4M11.6 18.0H13.2M22.8 18.0H24.4',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      opacity: 0.65,
    });
    return svg;
  }

  if (name === 'fxSaturation') {
    addSvgEl(svg, 'path', {
      d: 'M11.2 20.0C13.2 18.4 15.2 18.4 17.2 20.0C19.2 21.6 21.2 21.6 23.2 20.0A6.0 6.0 0 0 1 11.2 20.0Z',
      fill: 'currentColor',
      opacity: 0.28,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.2 20.0C13.2 18.4 15.2 18.4 17.2 20.0C19.2 21.6 21.2 21.6 23.2 20.0',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linecap': 'round',
      opacity: 0.85,
    });
    addSvgEl(svg, 'path', {
      d: 'M17.2 9.6C14.2 13.8 11.2 16.8 11.2 20.0A6.0 6.0 0 0 0 23.2 20.0C23.2 16.8 20.2 13.8 17.2 9.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M25.0 9.6L25.5 10.9L26.8 11.4L25.5 11.9L25.0 13.2L24.5 11.9L23.2 11.4L24.5 10.9Z',
      fill: 'currentColor',
      opacity: 0.9,
    });
    addSvgEl(svg, 'path', {
      d: 'M25.4 15.2A8.4 8.4 0 0 1 24.0 22.4',
      stroke: 'currentColor',
      'stroke-width': 1.08,
      'stroke-linecap': 'round',
      opacity: 0.68,
    });
    return svg;
  }

  if (name === 'fxVibrance') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 14.8L20.8 18.0L18.0 21.2L15.2 18.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 0.9,
      fill: 'currentColor',
      opacity: 0.82,
    });
    addSvgEl(svg, 'path', {
      d: 'M15.6 13.8Q16.0 11.0 18.0 9.4Q20.0 11.0 20.4 13.8M15.6 22.2Q16.0 25.0 18.0 26.6Q20.0 25.0 20.4 22.2M13.8 15.6Q11.0 16.0 9.4 18.0Q11.0 20.0 13.8 20.4M22.2 15.6Q25.0 16.0 26.6 18.0Q25.0 20.0 22.2 20.4',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.88,
    });
    for (const [cx, cy] of [
      [12.9, 12.9],
      [23.1, 12.9],
      [12.9, 23.1],
      [23.1, 23.1],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r: 0.95, fill: 'currentColor', opacity: 0.78 });
    }
    return svg;
  }

  if (name === 'fxContrast') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 9.8A8.2 8.2 0 0 0 18.0 26.2Z',
      fill: 'currentColor',
      opacity: 0.28,
    });
    addSvgEl(svg, 'path', {
      d: 'M10.2 19.8L18.0 12.0M11.3 22.3L18.0 15.6M13.0 24.2L18.0 19.2M15.3 25.5L18.0 22.8',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      opacity: 0.78,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 9.8V26.2',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 8.2,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    return svg;
  }

  if (name === 'fxSplitTone') {
    addSvgEl(svg, 'path', {
      d: 'M11.4 17.0A5.4 5.4 0 0 0 19.0 24.6A6.2 6.2 0 0 1 11.4 17.0Z',
      fill: 'currentColor',
      opacity: 0.24,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.4 17.0A5.4 5.4 0 0 0 19.0 24.6A6.2 6.2 0 0 1 11.4 17.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M11.4 17.0A5.4 5.4 0 0 1 19.0 24.6',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      'stroke-dasharray': '1.8 1.8',
      opacity: 0.48,
    });
    addSvgEl(svg, 'circle', {
      cx: 20.8,
      cy: 15.2,
      r: 4.8,
      stroke: 'currentColor',
      'stroke-width': 1.22,
    });
    addSvgEl(svg, 'circle', {
      cx: 20.8,
      cy: 15.2,
      r: 2.0,
      stroke: 'currentColor',
      'stroke-width': 1.05,
      opacity: 0.8,
    });
    return svg;
  }

  if (name === 'fxBloom') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 9.2,
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-dasharray': '2.4 2.4',
      opacity: 0.56,
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 6.4,
      stroke: 'currentColor',
      'stroke-width': 1.15,
      opacity: 0.78,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 13.4L18.9 17.1L22.6 18.0L18.9 18.9L18.0 22.6L17.1 18.9L13.4 18.0L17.1 17.1Z',
      fill: 'currentColor',
      opacity: 0.92,
    });
    return svg;
  }

  if (name === 'fxSunbeam') {
    addSvgEl(svg, 'path', {
      d: 'M11.6 13.2V12.2C11.6 10.2 13.4 9.2 15.6 9.2C17.8 9.2 19.6 10.2 19.6 12.2V13.2',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M13.4 13.2L15.0 23.8M15.6 12.8L19.8 23.2M17.8 13.2L24.4 21.8',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      opacity: 0.84,
    });
    addSvgEl(svg, 'path', {
      d: 'M12.2 24.8Q19.0 26.6 25.2 23.4',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      opacity: 0.86,
    });
    addSvgEl(svg, 'path', {
      d: 'M14.8 26.4Q19.6 27.4 24.0 25.4',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-linecap': 'round',
      opacity: 0.45,
    });
    return svg;
  }

  if (name === 'fxDust') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 22.6C13.4 26.2 17.2 22.4 18.0 18.0C18.8 13.6 22.6 9.8 26.2 13.4',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      'stroke-dasharray': '2.6 2.0',
      opacity: 0.62,
    });
    addSvgEl(svg, 'path', {
      d: 'M13.8 10.4L14.4 12.0L16.0 12.6L14.4 13.2L13.8 14.8L13.2 13.2L11.6 12.6L13.2 12.0Z',
      fill: 'currentColor',
      opacity: 0.9,
    });
    addSvgEl(svg, 'path', {
      d: 'M22.4 21.6L22.9 22.9L24.2 23.4L22.9 23.9L22.4 25.2L21.9 23.9L20.6 23.4L21.9 22.9Z',
      fill: 'currentColor',
      opacity: 0.76,
    });
    for (const [cx, cy, r, op] of [
      [10.4, 22.4, 1.25, 0.88],
      [14.8, 23.4, 0.85, 0.58],
      [18.0, 18.0, 1.45, 0.95],
      [21.2, 12.4, 0.9, 0.6],
      [25.4, 13.8, 1.2, 0.85],
      [11.4, 17.6, 0.7, 0.5],
      [24.8, 18.6, 0.75, 0.5],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor', opacity: op });
    }
    return svg;
  }

  if (name === 'fxTabTyndall') {
    addSvgEl(svg, 'path', {
      d: 'M11.6 15.0V12.6C11.6 9.8 14.2 8.2 18.0 8.2C21.8 8.2 24.4 9.8 24.4 12.6V15.0',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M12.6 14.2L17.4 25.8M16.6 13.6L21.8 25.2M20.6 14.2L26.2 23.6',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      opacity: 0.88,
    });
    addSvgEl(svg, 'path', {
      d: 'M13.2 26.2Q19.8 28.0 26.4 24.8',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      opacity: 0.72,
    });
    return svg;
  }

  if (name === 'tyndallPower') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 15.6,
      r: 3.4,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 15.6,
      r: 1.3,
      fill: 'currentColor',
    });
    addSvgEl(svg, 'path', {
      d: 'M15.4 18.6L11.4 26.2M18.0 19.2V26.8M20.6 18.6L24.6 26.2',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      opacity: 0.88,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 9.0V10.8M12.6 11.2L13.9 12.4M23.4 11.2L22.1 12.4',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linecap': 'round',
      opacity: 0.72,
    });
    return svg;
  }

  if (name === 'tyndallDirNW' || name === 'tyndallDirNE' || name === 'tyndallDirSW' || name === 'tyndallDirSE') {
    const isRight = name === 'tyndallDirNE' || name === 'tyndallDirSE';
    const isBottom = name === 'tyndallDirSW' || name === 'tyndallDirSE';
    const sx = isRight ? 25.4 : 10.6;
    const sy = isBottom ? 25.4 : 10.6;
    const ex = isRight ? 11.2 : 24.8;
    const ey = isBottom ? 11.2 : 24.8;
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;

    addSvgEl(svg, 'circle', {
      cx: sx,
      cy: sy,
      r: 2.1,
      fill: 'currentColor',
      opacity: 0.92,
    });
    for (const off of [-2.8, 0, 2.8]) {
      addSvgEl(svg, 'path', {
        d: `M${(sx + px * off).toFixed(1)} ${(sy + py * off).toFixed(1)}L${(ex + px * off * 0.72).toFixed(1)} ${(ey + py * off * 0.72).toFixed(1)}`,
        stroke: 'currentColor',
        'stroke-width': off === 0 ? 1.3 : 1.05,
        'stroke-linecap': 'round',
        opacity: off === 0 ? 0.96 : 0.62,
      });
    }
    const ux = dx / len;
    const uy = dy / len;
    const tipX = ex;
    const tipY = ey;
    addSvgEl(svg, 'path', {
      d: `M${(tipX - ux * 3.6 + px * 2.5).toFixed(1)} ${(tipY - uy * 3.6 + py * 2.5).toFixed(1)}L${tipX.toFixed(1)} ${tipY.toFixed(1)}L${(tipX - ux * 3.6 - px * 2.5).toFixed(1)} ${(tipY - uy * 3.6 - py * 2.5).toFixed(1)}`,
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'tyndallDirSun') {
    addSvgEl(svg, 'circle', {
      cx: 13.4,
      cy: 13.0,
      r: 3.1,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'path', {
      d: 'M13.4 8.2V9.3M13.4 16.7V17.8M8.6 13.0H9.7M17.1 13.0H18.2M10.1 9.7L10.9 10.5M15.9 15.5L16.7 16.3',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      opacity: 0.76,
    });
    addSvgEl(svg, 'path', {
      d: 'M17.6 17.2L25.4 25.0M21.4 25.0H25.4V21.0M15.6 20.0L21.4 25.8',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.92,
    });
    return svg;
  }

  if (name === 'tyndallIntensity') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 8.6,
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-dasharray': '2.2 2.2',
      opacity: 0.56,
    });
    addSvgEl(svg, 'path', {
      d: 'M12.6 10.8L18.0 25.4M18.0 9.6V26.2M23.4 10.8L18.0 25.4',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      opacity: 0.85,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 13.6L18.8 16.4L21.6 17.2L18.8 18.0L18.0 20.8L17.2 18.0L14.4 17.2L17.2 16.4Z',
      fill: 'currentColor',
      opacity: 0.94,
    });
    return svg;
  }

  if (name === 'tyndallAzimuth') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 7.8,
      stroke: 'currentColor',
      'stroke-width': 1.2,
      opacity: 0.76,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 8.6V10.6M18.0 25.4V27.4M8.6 18.0H10.6M25.4 18.0H27.4',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linecap': 'round',
      opacity: 0.7,
    });
    addSvgEl(svg, 'path', {
      d: 'M13.2 13.2L22.0 22.0M18.2 22.0H22.0V18.2',
      stroke: 'currentColor',
      'stroke-width': 1.32,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 13.2, cy: 13.2, r: 1.4, fill: 'currentColor' });
    return svg;
  }

  if (name === 'tyndallTilt') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 25.0H26.2',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      opacity: 0.82,
    });
    addSvgEl(svg, 'path', {
      d: 'M12.4 25.0V10.2',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      'stroke-dasharray': '2.0 2.0',
      opacity: 0.56,
    });
    addSvgEl(svg, 'path', {
      d: 'M12.4 25.0L24.8 11.4M21.0 11.4H24.8V15.2',
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M12.4 17.6A7.4 7.4 0 0 1 17.6 19.6',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linecap': 'round',
      opacity: 0.86,
    });
    return svg;
  }

  if (name === 'tyndallSpread') {
    addSvgEl(svg, 'path', {
      d: 'M14.4 10.4H21.6M14.4 10.4L9.8 24.4M21.6 10.4L26.2 24.4M18.0 10.4V21.8',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.88,
    });
    addSvgEl(svg, 'path', {
      d: 'M12.2 25.4H23.8M14.2 23.8L12.0 25.4L14.2 27.0M21.8 23.8L24.0 25.4L21.8 27.0',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'tyndallScatter') {
    addSvgEl(svg, 'path', {
      d: 'M10.4 12.2L20.4 25.8M15.2 9.6L25.4 23.6',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      opacity: 0.78,
    });
    for (const [cx, cy, r, op] of [
      [13.4, 15.8, 1.2, 0.92],
      [17.6, 20.6, 1.05, 0.84],
      [19.4, 14.2, 1.25, 0.94],
      [23.2, 19.8, 1.0, 0.78],
      [14.8, 22.8, 0.9, 0.68],
      [21.6, 11.8, 0.85, 0.64],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor', opacity: op });
    }
    return svg;
  }

  if (name === 'passthroughEye') {
    addSvgEl(svg, 'path', {
      d: 'M8.6 18.0C11.4 13.0 14.8 11.2 18.0 11.2C21.2 11.2 24.6 13.0 27.4 18.0C24.6 23.0 21.2 24.8 18.0 24.8C14.8 24.8 11.4 23.0 8.6 18.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 3.3,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'circle', { cx: 18, cy: 18, r: 1.15, fill: 'currentColor' });
    addSvgEl(svg, 'path', {
      d: 'M10.2 11.8V10.0H12.0M25.8 11.8V10.0H24.0M10.2 24.2V26.0H12.0M25.8 24.2V26.0H24.0',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.62,
    });
    return svg;
  }

  if (name === 'shelfBookAdd') {
    addSvgEl(svg, 'rect', {
      x: 9.8,
      y: 11.0,
      width: 4.0,
      height: 14.0,
      rx: 0.8,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'rect', {
      x: 14.6,
      y: 12.4,
      width: 3.8,
      height: 12.6,
      rx: 0.8,
      stroke: 'currentColor',
      'stroke-width': 1.15,
      opacity: 0.84,
    });
    addSvgEl(svg, 'path', {
      d: 'M8.8 25.6H26.4',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      opacity: 0.68,
    });
    addSvgEl(svg, 'path', {
      d: 'M23.0 14.2V21.2M19.5 17.7H26.5',
      stroke: 'currentColor',
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'shelfBookTrim') {
    addSvgEl(svg, 'rect', {
      x: 9.8,
      y: 11.0,
      width: 4.0,
      height: 14.0,
      rx: 0.8,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'rect', {
      x: 14.6,
      y: 12.4,
      width: 3.8,
      height: 12.6,
      rx: 0.8,
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-dasharray': '2.0 1.8',
      opacity: 0.72,
    });
    addSvgEl(svg, 'path', {
      d: 'M8.8 25.6H26.4',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      opacity: 0.68,
    });
    addSvgEl(svg, 'path', {
      d: 'M19.6 17.7H26.4',
      stroke: 'currentColor',
      'stroke-width': 1.45,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'cameraResetView') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 7.8,
      stroke: 'currentColor',
      'stroke-width': 1.15,
      opacity: 0.82,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 7.6V10.8M18.0 25.2V28.4M7.6 18.0H10.8M25.2 18.0H28.4',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 13.8L22.2 18.0L18.0 22.2L13.8 18.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 18, cy: 18, r: 1.25, fill: 'currentColor' });
    return svg;
  }

  if (name === 'cameraSaveDefault') {
    addSvgEl(svg, 'path', {
      d: 'M10.4 14.2V10.4H14.2M21.8 10.4H25.6V14.2M25.6 21.8V25.6H21.8M14.2 25.6H10.4V21.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 12.4L19.4 16.6L23.6 18.0L19.4 19.4L18.0 23.6L16.6 19.4L12.4 18.0L16.6 16.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 18, cy: 18, r: 1.2, fill: 'currentColor' });
    return svg;
  }

  if (name === 'cameraFactoryReset') {
    addSvgEl(svg, 'path', {
      d: 'M10.4 14.0V10.4H14.0M22.0 10.4H25.6V14.0M25.6 22.0V25.6H22.0M14.0 25.6H10.4V22.0',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.62,
    });
    addSvgEl(svg, 'path', {
      d: 'M22.8 18.0A4.8 4.8 0 1 1 20.6 14.0',
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M21.8 11.4L21.0 14.8L17.6 14.4',
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'libraryTable') {
    addSvgEl(svg, 'rect', {
      x: 8.6,
      y: 18.6,
      width: 18.8,
      height: 2.0,
      rx: 0.6,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.6 20.6V26.4M24.4 20.6V26.4M11.6 24.0H24.4M14.4 20.6C14.4 22.8 16.0 23.8 18.0 23.8C20.0 23.8 21.6 22.8 21.6 20.6',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M12.2 18.6V14.4M10.2 14.4H14.8L13.8 11.4H11.2Z',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'rect', {
      x: 19.6,
      y: 16.6,
      width: 5.2,
      height: 2.0,
      rx: 0.4,
      stroke: 'currentColor',
      'stroke-width': 1.1,
      opacity: 0.85,
    });
    addSvgEl(svg, 'rect', {
      x: 20.2,
      y: 14.8,
      width: 4.0,
      height: 1.8,
      rx: 0.4,
      stroke: 'currentColor',
      'stroke-width': 1.05,
      opacity: 0.72,
    });
    return svg;
  }

  if (name === 'studioTable') {
    addSvgEl(svg, 'rect', {
      x: 8.8,
      y: 18.0,
      width: 18.4,
      height: 2.1,
      rx: 0.6,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M12.0 20.1V26.4M24.0 20.1V26.4M12.0 23.6H24.0',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18.0,
      cy: 9.8,
      r: 1.2,
      fill: 'currentColor',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 11.0L14.2 16.6M18.0 11.0L21.8 16.6M15.4 14.4H20.6',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'tableStyleGosick') {
    addSvgEl(svg, 'rect', {
      x: 8.4,
      y: 13.4,
      width: 19.2,
      height: 2.0,
      rx: 0.5,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M10.4 15.4V18.0H25.6V15.4M15.4 15.4V18.0M20.6 15.4V18.0',
      stroke: 'currentColor',
      'stroke-width': 1.08,
      'stroke-linejoin': 'round',
      opacity: 0.86,
    });
    addSvgEl(svg, 'path', {
      d: 'M11.8 18.0V26.0M24.2 18.0V26.0M10.0 26.0H13.6M22.4 26.0H26.0M11.8 22.8H24.2M15.0 18.2V22.8M18.0 18.2V22.8M21.0 18.2V22.8',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'tableStyleImperial') {
    addSvgEl(svg, 'rect', {
      x: 8.4,
      y: 12.6,
      width: 19.2,
      height: 1.9,
      rx: 0.5,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'rect', {
      x: 9.2,
      y: 14.5,
      width: 5.0,
      height: 11.7,
      rx: 0.4,
      stroke: 'currentColor',
      'stroke-width': 1.18,
    });
    addSvgEl(svg, 'rect', {
      x: 21.8,
      y: 14.5,
      width: 5.0,
      height: 11.7,
      rx: 0.4,
      stroke: 'currentColor',
      'stroke-width': 1.18,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.6 18.4H13.8M9.6 22.2H13.8M22.2 18.4H26.4M22.2 22.2H26.4M14.2 17.0H21.8M14.6 17.0C16.2 18.8 19.8 18.8 21.4 17.0',
      stroke: 'currentColor',
      'stroke-width': 1.08,
      'stroke-linecap': 'round',
      opacity: 0.85,
    });
    return svg;
  }

  if (name === 'tableStyleBaroque') {
    addSvgEl(svg, 'path', {
      d: 'M8.4 13.4Q18.0 11.8 27.6 13.4V15.4Q18.0 14.0 8.4 15.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.8 15.4C9.8 18.8 12.4 21.8 10.4 26.0M25.2 15.4C26.2 18.8 23.6 21.8 25.6 26.0M11.4 22.2Q18.0 20.0 24.6 22.2',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18.0,
      cy: 21.0,
      r: 1.35,
      fill: 'currentColor',
      opacity: 0.9,
    });
    return svg;
  }

  if (name === 'tableStyleOctagon') {
    addSvgEl(svg, 'path', {
      d: 'M12.2 11.2H23.8L27.2 14.4L23.8 17.6H12.2L8.8 14.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M13.6 12.6H22.4L24.6 14.4L22.4 16.2H13.6L11.4 14.4Z',
      stroke: 'currentColor',
      'stroke-width': 0.95,
      opacity: 0.56,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 17.6V24.6M16.2 17.6L16.9 24.6M19.8 17.6L19.1 24.6M12.4 26.2L16.6 24.6H19.4L23.6 26.2',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'tableLamp') {
    addSvgEl(svg, 'path', {
      d: 'M12.6 11.4H23.4L25.4 15.8H10.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 15.8V24.2M13.0 24.2H23.0M11.6 26.2H24.4',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18.0,
      cy: 17.4,
      r: 1.3,
      fill: 'currentColor',
      opacity: 0.88,
    });
    addSvgEl(svg, 'path', {
      d: 'M14.2 18.2L13.0 19.6M21.8 18.2L23.0 19.6',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      opacity: 0.68,
    });
    return svg;
  }

  if (name === 'fxTabPixel') {
    for (const [x, y, filled, op] of [
      [10.5, 10.5, true, 0.94],
      [16.1, 10.5, false, 0.82],
      [21.7, 10.5, true, 0.88],
      [10.5, 16.1, false, 0.78],
      [16.1, 16.1, true, 0.96],
      [16.1, 21.7, false, 0.74],
    ]) {
      addSvgEl(svg, 'rect', {
        x,
        y,
        width: 3.6,
        height: 3.6,
        rx: 0.55,
        ...(filled
          ? { fill: 'currentColor', opacity: op }
          : { stroke: 'currentColor', 'stroke-width': 1.15, opacity: op }),
      });
    }
    for (const [cx, cy, r, op] of [
      [23.5, 17.9, 1.35, 0.88],
      [12.3, 23.5, 1.35, 0.88],
      [23.5, 23.5, 1.05, 0.56],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor', opacity: op });
    }
    return svg;
  }

  if (name === 'pixelPower') {
    addSvgEl(svg, 'path', {
      d: 'M10.4 14.4V10.4H14.4M21.6 10.4H25.6V14.4M25.6 21.6V25.6H21.6M14.4 25.6H10.4V21.6',
      stroke: 'currentColor',
      'stroke-width': 1.24,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.88,
    });
    addSvgEl(svg, 'path', {
      d: 'M18.0 12.6L23.4 18.0L18.0 23.4L12.6 18.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.16,
      'stroke-linejoin': 'round',
      opacity: 0.78,
    });
    addSvgEl(svg, 'rect', {
      x: 16.3,
      y: 16.3,
      width: 3.4,
      height: 3.4,
      rx: 0.5,
      fill: 'currentColor',
      opacity: 0.96,
    });
    return svg;
  }

  if (name === 'pixelModeGaussian') {
    for (const [cx, cy, r, op] of [
      [18.0, 18.0, 1.65, 0.96],
      [15.4, 16.0, 1.3, 0.88],
      [20.6, 16.2, 1.3, 0.88],
      [16.0, 20.4, 1.25, 0.86],
      [20.2, 20.6, 1.25, 0.84],
      [18.0, 13.4, 1.05, 0.72],
      [18.0, 22.6, 1.05, 0.72],
      [13.0, 18.2, 1.0, 0.68],
      [23.0, 18.0, 1.0, 0.68],
      [12.2, 13.0, 0.82, 0.5],
      [23.8, 13.2, 0.82, 0.5],
      [12.4, 23.4, 0.78, 0.46],
      [23.6, 23.2, 0.78, 0.46],
      [18.0, 9.8, 0.7, 0.36],
      [26.2, 18.0, 0.7, 0.36],
      [9.8, 18.0, 0.7, 0.36],
      [18.0, 26.2, 0.7, 0.36],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor', opacity: op });
    }
    return svg;
  }

  if (name === 'pixelModeBayer') {
    const coords = [10.8, 14.6, 18.4, 22.2];
    for (let ry = 0; ry < 4; ry += 1) {
      for (let rx = 0; rx < 4; rx += 1) {
        const isFill = (rx + ry) % 2 === 0;
        addSvgEl(svg, 'rect', {
          x: coords[rx],
          y: coords[ry],
          width: 2.9,
          height: 2.9,
          rx: 0.45,
          ...(isFill
            ? { fill: 'currentColor', opacity: 0.92 }
            : { stroke: 'currentColor', 'stroke-width': 0.95, opacity: 0.48 }),
        });
      }
    }
    return svg;
  }

  if (name === 'pixelModeStipple') {
    for (const [cx, cy, r, op] of [
      [11.6, 12.8, 1.05, 0.86],
      [15.8, 10.6, 0.85, 0.68],
      [20.4, 11.8, 1.2, 0.92],
      [24.6, 13.6, 0.9, 0.7],
      [13.4, 16.4, 1.25, 0.94],
      [18.2, 15.2, 0.9, 0.72],
      [22.6, 17.0, 1.1, 0.84],
      [10.8, 20.6, 0.85, 0.64],
      [16.0, 20.0, 1.15, 0.9],
      [20.6, 21.4, 1.3, 0.96],
      [25.0, 20.8, 0.85, 0.62],
      [12.8, 24.4, 1.1, 0.84],
      [17.6, 24.8, 0.95, 0.74],
      [23.2, 24.6, 1.0, 0.78],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor', opacity: op });
    }
    return svg;
  }

  if (name === 'pixelSize') {
    addSvgEl(svg, 'rect', {
      x: 10.2,
      y: 21.0,
      width: 4.8,
      height: 4.8,
      rx: 0.7,
      fill: 'currentColor',
      opacity: 0.82,
    });
    addSvgEl(svg, 'path', {
      d: 'M13.6 20.2L16.4 17.4',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-dasharray': '1.6 1.6',
      opacity: 0.72,
    });
    addSvgEl(svg, 'rect', {
      x: 16.6,
      y: 10.2,
      width: 9.2,
      height: 9.2,
      rx: 1.1,
      stroke: 'currentColor',
      'stroke-width': 1.3,
      opacity: 0.94,
    });
    addSvgEl(svg, 'rect', {
      x: 19.2,
      y: 12.8,
      width: 4.0,
      height: 4.0,
      rx: 0.5,
      fill: 'currentColor',
      opacity: 0.55,
    });
    return svg;
  }

  if (name === 'pixelScatter') {
    addSvgEl(svg, 'rect', {
      x: 15.6,
      y: 15.6,
      width: 4.8,
      height: 4.8,
      rx: 0.7,
      fill: 'currentColor',
      opacity: 0.94,
    });
    for (const [cx, cy, r, op] of [
      [18.0, 10.6, 1.15, 0.82],
      [18.0, 25.4, 1.15, 0.82],
      [10.6, 18.0, 1.15, 0.82],
      [25.4, 18.0, 1.15, 0.82],
      [12.2, 12.2, 0.95, 0.64],
      [23.8, 12.2, 0.95, 0.64],
      [12.2, 23.8, 0.95, 0.64],
      [23.8, 23.8, 0.95, 0.64],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor', opacity: op });
    }
    return svg;
  }

  if (name === 'pixelGrain') {
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 8.6,
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-dasharray': '2.0 2.0',
      opacity: 0.66,
    });
    for (const [cx, cy, r, op] of [
      [14.4, 13.6, 0.95, 0.86],
      [18.8, 12.4, 0.8, 0.68],
      [22.4, 15.0, 1.05, 0.9],
      [13.0, 17.8, 0.85, 0.72],
      [17.4, 17.0, 1.15, 0.94],
      [21.2, 19.0, 0.8, 0.68],
      [14.8, 21.8, 1.0, 0.84],
      [19.0, 22.8, 0.9, 0.78],
      [22.6, 21.8, 0.75, 0.6],
      [16.2, 14.8, 0.7, 0.56],
      [19.6, 15.8, 0.7, 0.56],
    ]) {
      addSvgEl(svg, 'circle', { cx, cy, r, fill: 'currentColor', opacity: op });
    }
    return svg;
  }

  if (name === 'pixelColorDepth') {
    for (const [x, y, h, op] of [
      [10.8, 19.0, 6.8, 0.32],
      [14.5, 16.0, 9.8, 0.56],
      [18.2, 13.0, 12.8, 0.78],
      [21.9, 10.2, 15.6, 0.96],
    ]) {
      addSvgEl(svg, 'rect', {
        x,
        y,
        width: 2.8,
        height: h,
        rx: 0.7,
        fill: 'currentColor',
        opacity: op,
      });
    }
    return svg;
  }

  if (name === 'pixelGrid') {
    const coords = [11.0, 16.1, 21.2];
    for (let ry = 0; ry < 3; ry += 1) {
      for (let rx = 0; rx < 3; rx += 1) {
        addSvgEl(svg, 'rect', {
          x: coords[rx],
          y: coords[ry],
          width: 3.8,
          height: 3.8,
          rx: 0.55,
          stroke: 'currentColor',
          'stroke-width': 1.12,
          opacity: (rx === 1 && ry === 1) ? 0.96 : 0.72,
        });
      }
    }
    return svg;
  }

  if (name === 'faunaFish' || name === 'fxTabFauna') {
    addSvgEl(svg, 'path', {
      d: 'M11.6 18.0C14.8 13.8 20.6 13.8 24.4 18.0C20.6 22.2 14.8 22.2 11.6 18.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.28,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M11.8 18.0L8.2 14.6C9.2 16.8 9.2 19.2 8.2 21.4L11.8 18.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 21.0,
      cy: 17.5,
      r: 0.9,
      fill: 'currentColor',
    });
    addSvgEl(svg, 'path', {
      d: 'M12.6 24.4C15.0 23.2 17.4 25.4 20.2 24.2C22.2 23.4 23.6 24.0 25.0 24.6',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linecap': 'round',
      opacity: 0.62,
    });
    return svg;
  }

  if (name === 'faunaFeather') {
    addSvgEl(svg, 'path', {
      d: 'M24.8 10.6C20.2 11.2 15.8 14.2 13.6 18.8L11.2 25.2L17.6 22.6C22.2 20.4 25.2 16.0 24.8 10.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.4 26.0C13.8 21.8 18.2 17.2 24.0 11.4',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M16.2 15.6L20.4 14.6M14.8 19.2L19.0 18.6',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-linecap': 'round',
      opacity: 0.72,
    });
    return svg;
  }

  if (name === 'faunaCaustics') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 14.4C12.2 12.6 15.0 16.0 18.0 14.2C21.0 12.4 23.6 15.8 26.2 14.0',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M9.4 19.2C12.4 17.2 15.2 21.0 18.4 19.0C21.6 17.0 24.0 20.6 26.6 18.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.8 23.8C13.4 22.2 15.8 25.2 18.6 23.6C21.2 22.2 23.4 24.8 25.4 23.4',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      'stroke-linecap': 'round',
      opacity: 0.76,
    });
    addSvgEl(svg, 'path', {
      d: 'M14.2 14.6L16.2 18.8M21.8 14.4L19.8 18.8',
      stroke: 'currentColor',
      'stroke-width': 0.95,
      'stroke-linecap': 'round',
      opacity: 0.56,
    });
    return svg;
  }

  if (name === 'faunaFishCount') {
    addSvgEl(svg, 'path', {
      d: 'M14.4 15.4C17.0 12.4 21.6 12.4 24.6 15.4C21.6 18.4 17.0 18.4 14.4 15.4ZM14.4 15.4L11.8 13.0V17.8L14.4 15.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.4 21.8C12.0 20.0 14.6 20.0 16.4 21.8C14.6 23.6 12.0 23.6 10.4 21.8ZM19.0 22.6C20.4 21.1 22.6 21.1 24.2 22.6C22.6 24.1 20.4 24.1 19.0 22.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.08,
      'stroke-linejoin': 'round',
      opacity: 0.85,
    });
    return svg;
  }

  if (name === 'faunaFishSpread') {
    addSvgEl(svg, 'circle', { cx: 18, cy: 18, r: 2.3, stroke: 'currentColor', 'stroke-width': 1.25 });
    addSvgEl(svg, 'circle', { cx: 11.4, cy: 14.2, r: 1.4, fill: 'currentColor', opacity: 0.78 });
    addSvgEl(svg, 'circle', { cx: 24.6, cy: 14.2, r: 1.4, fill: 'currentColor', opacity: 0.78 });
    addSvgEl(svg, 'circle', { cx: 12.2, cy: 22.4, r: 1.4, fill: 'currentColor', opacity: 0.78 });
    addSvgEl(svg, 'circle', { cx: 23.8, cy: 22.4, r: 1.4, fill: 'currentColor', opacity: 0.78 });
    addSvgEl(svg, 'path', {
      d: 'M13.6 15.4L16.0 16.8M22.4 15.4L20.0 16.8M14.2 21.2L16.2 19.6M21.8 21.2L19.8 19.6',
      stroke: 'currentColor',
      'stroke-width': 1.0,
      'stroke-linecap': 'round',
      opacity: 0.65,
    });
    return svg;
  }

  if (name === 'faunaFishSpeed') {
    addSvgEl(svg, 'path', {
      d: 'M15.6 18.0C18.2 14.8 22.4 14.8 25.4 18.0C22.4 21.2 18.2 21.2 15.6 18.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M9.2 14.8H14.6M8.2 18.0H13.4M10.2 21.2H14.8',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linecap': 'round',
      opacity: 0.82,
    });
    return svg;
  }

  if (name === 'faunaButterflyCount') {
    addSvgEl(svg, 'path', {
      d: 'M14.4 15.8C11.8 13.0 9.6 14.2 10.6 16.8C9.8 18.6 11.8 19.6 14.4 17.6C17.0 19.6 19.0 18.6 18.2 16.8C19.2 14.2 17.0 13.0 14.4 15.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M22.2 20.6C20.2 18.4 18.6 19.4 19.4 21.4C18.8 22.8 20.2 23.6 22.2 22.0C24.2 23.6 25.6 22.8 25.0 21.4C25.8 19.4 24.2 18.4 22.2 20.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linejoin': 'round',
      opacity: 0.85,
    });
    return svg;
  }

  if (name === 'faunaButterflyScale') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 17.2C15.2 14.0 12.6 15.2 13.8 18.2C13.0 20.2 15.2 21.2 18.0 19.0C20.8 21.2 23.0 20.2 22.2 18.2C23.4 15.2 20.8 14.0 18.0 17.2Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M10.4 13.6V10.4H13.6M25.6 22.4V25.6H22.4',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.78,
    });
    return svg;
  }

  if (name === 'faunaGlow') {
    addSvgEl(svg, 'path', {
      d: 'M18.0 10.6L19.6 16.4L25.4 18.0L19.6 19.6L18.0 25.4L16.4 19.6L10.6 18.0L16.4 16.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', {
      cx: 18,
      cy: 18,
      r: 8.6,
      stroke: 'currentColor',
      'stroke-width': 0.9,
      'stroke-dasharray': '2.2 2.4',
      opacity: 0.56,
    });
    return svg;
  }

  if (name === 'faunaFishGlow') {
    addSvgEl(svg, 'path', {
      d: 'M12.2 21.0C14.8 17.8 19.4 17.8 22.4 21.0C19.4 24.2 14.8 24.2 12.2 21.0ZM12.2 21.0L9.2 18.4V23.6L12.2 21.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 19.4, cy: 20.6, r: 0.9, fill: 'currentColor' });
    addSvgEl(svg, 'path', {
      d: 'M23.2 9.4L24.1 12.3L27.0 13.2L24.1 14.1L23.2 17.0L22.3 14.1L19.4 13.2L22.3 12.3Z',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 15.6, cy: 13.0, r: 1.0, fill: 'currentColor', opacity: 0.72 });
    return svg;
  }

  if (name === 'faunaButterflyGlow') {
    addSvgEl(svg, 'path', {
      d: 'M15.8 19.4C13.0 16.4 10.2 17.4 11.2 20.6C10.4 22.8 12.8 24.0 15.8 21.6C18.8 24.0 21.2 22.8 20.4 20.6C21.4 17.4 18.6 16.4 15.8 19.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M15.8 18.2V23.4',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M23.6 9.6L24.5 12.4L27.2 13.3L24.5 14.2L23.6 17.0L22.7 14.2L20.0 13.3L22.7 12.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.12,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 14.8, cy: 12.8, r: 1.0, fill: 'currentColor', opacity: 0.72 });
    return svg;
  }

  if (name === 'faunaFeatherGlow') {
    addSvgEl(svg, 'path', {
      d: 'M22.2 13.6C18.0 14.2 14.2 16.8 12.4 20.8L10.4 25.8L15.6 23.6C19.6 21.8 22.4 18.2 22.2 13.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.18,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M9.8 26.4C12.8 22.8 16.6 18.8 21.4 14.4',
      stroke: 'currentColor',
      'stroke-width': 1.08,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M24.0 8.8L24.8 11.4L27.4 12.2L24.8 13.0L24.0 15.6L23.2 13.0L20.6 12.2L23.2 11.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 15.0, cy: 12.4, r: 1.0, fill: 'currentColor', opacity: 0.72 });
    return svg;
  }

  if (name === 'faunaAirflow') {
    addSvgEl(svg, 'path', {
      d: 'M9.8 15.2H20.8C22.6 15.2 23.8 14.0 23.8 12.6C23.8 11.2 22.5 10.4 21.2 11.0',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M9.2 19.0H23.6C25.2 19.0 26.2 20.1 26.2 21.4C26.2 22.8 25.0 23.8 23.4 23.2',
      stroke: 'currentColor',
      'stroke-width': 1.22,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M11.6 22.8H18.4',
      stroke: 'currentColor',
      'stroke-width': 1.1,
      'stroke-linecap': 'round',
      opacity: 0.74,
    });
    return svg;
  }

  // archiveBurn: 古典十字封印摧毁/归档纹章
  addSvgEl(svg, 'path', {
    d: 'M12.5 13.0H23.5M14.2 13.0L14.9 24.4H21.1L21.8 13.0',
    stroke: 'currentColor',
    'stroke-width': 1.2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  addSvgEl(svg, 'path', {
    d: 'M16.0 13.0V11.2H20.0V13.0M16.2 16.4L19.8 21.4M19.8 16.4L16.2 21.4',
    stroke: 'currentColor',
    'stroke-width': 1.15,
    'stroke-linecap': 'round',
  });
  return svg;
}

/**
 * 构建积木编辑器内微缩无字 SVG 图标（viewBox 18x18，严禁包含任何字符文本）
 */
export function createMiniGlyphSvg(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 18 18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('lib-mini-svg');

  if (name === 'h1' || name === 'h2' || name === 'h3') {
    // 顶部古典衬线横杠与柱身 + 底部 1/2/3 枚圆点标示层级
    addSvgEl(svg, 'path', {
      d: 'M4.2 4.2H13.8M9 4.2V10.6M7.2 10.6H10.8',
      stroke: 'currentColor',
      'stroke-width': 1.35,
      'stroke-linecap': 'round',
    });
    const dotCount = name === 'h1' ? 1 : name === 'h2' ? 2 : 3;
    const xs = dotCount === 1 ? [9] : dotCount === 2 ? [7.1, 10.9] : [5.6, 9, 12.4];
    for (const cx of xs) {
      addSvgEl(svg, 'circle', { cx, cy: 14.2, r: 1.05, fill: 'currentColor' });
    }
    return svg;
  }

  if (name === 'paragraph') {
    addSvgEl(svg, 'path', {
      d: 'M5.6 5.0H14.5M3.5 8.8H14.5M3.5 12.6H11.2',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'quote') {
    addSvgEl(svg, 'path', {
      d: 'M4.4 9.5C4.4 6.8 5.9 5.0 8.0 4.6M4.4 9.5H7.5V13.0H4.4V9.5ZM10.4 9.5C10.4 6.8 11.9 5.0 14.0 4.6M10.4 9.5H13.5V13.0H10.4V9.5Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'image') {
    addSvgEl(svg, 'rect', {
      x: 3.0,
      y: 3.6,
      width: 12.0,
      height: 10.8,
      rx: 1.6,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'circle', { cx: 6.4, cy: 6.9, r: 1.05, fill: 'currentColor' });
    addSvgEl(svg, 'path', {
      d: 'M4.0 12.8L7.6 9.3L10.3 11.8L12.1 10.1L14.2 12.8',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'upload') {
    addSvgEl(svg, 'path', {
      d: 'M9.0 11.6V4.0M6.2 6.8L9.0 4.0L11.8 6.8M4.0 12.8V14.2H14.0V12.8',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'dividerSingle') {
    addSvgEl(svg, 'path', {
      d: 'M3.0 9.0H15.0M9.0 7.6V10.4',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'dividerDouble') {
    addSvgEl(svg, 'path', {
      d: 'M3.0 7.3H15.0M3.0 10.7H15.0',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'dividerDiamond') {
    addSvgEl(svg, 'path', {
      d: 'M2.6 9.0H6.8M11.2 9.0H15.4M9.0 6.5L11.4 9.0L9.0 11.5L6.6 9.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'alignLeft') {
    addSvgEl(svg, 'path', {
      d: 'M3.5 5.2H14.5M3.5 9.0H11.0M3.5 12.8H13.2',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'alignCenter') {
    addSvgEl(svg, 'path', {
      d: 'M3.5 5.2H14.5M5.4 9.0H12.6M4.2 12.8H13.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'grip') {
    for (const cy of [4.8, 9.0, 13.2]) {
      addSvgEl(svg, 'circle', { cx: 6.8, cy, r: 1.0, fill: 'currentColor' });
      addSvgEl(svg, 'circle', { cx: 11.2, cy, r: 1.0, fill: 'currentColor' });
    }
    return svg;
  }

  if (name === 'up') {
    addSvgEl(svg, 'path', {
      d: 'M4.5 11.0L9.0 6.5L13.5 11.0',
      stroke: 'currentColor',
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'down') {
    addSvgEl(svg, 'path', {
      d: 'M4.5 7.0L9.0 11.5L13.5 7.0',
      stroke: 'currentColor',
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'leafAdd') {
    addSvgEl(svg, 'path', {
      d: 'M4.2 2.8H10.6L13.8 6.0V15.2H4.2V2.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M9.0 7.4V12.2M6.6 9.8H11.4',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'leafRemove') {
    addSvgEl(svg, 'path', {
      d: 'M4.2 2.8H10.6L13.8 6.0V15.2H4.2V2.8Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M6.6 9.8H11.4',
      stroke: 'currentColor',
      'stroke-width': 1.35,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'bookAdd') {
    addSvgEl(svg, 'rect', {
      x: 3.4,
      y: 2.6,
      width: 11.2,
      height: 12.8,
      rx: 1.4,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M6.0 2.6V15.4M10.4 6.6V11.4M8.0 9.0H12.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'openBook') {
    addSvgEl(svg, 'path', {
      d: 'M9.0 4.6C7.1 3.7 4.7 3.7 2.8 4.4V13.8C4.7 13.1 7.1 13.2 9.0 14.1C10.9 13.2 13.3 13.1 15.2 13.8V4.4C13.3 3.7 10.9 3.7 9.0 4.6Z',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M9.0 4.6V14.1',
      stroke: 'currentColor',
      'stroke-width': 1.15,
    });
    return svg;
  }

  if (name === 'compass') {
    addSvgEl(svg, 'circle', {
      cx: 9,
      cy: 9,
      r: 5.2,
      stroke: 'currentColor',
      'stroke-width': 1.15,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.0 2.2V4.6M9.0 13.4V15.8M2.2 9.0H4.6M13.4 9.0H15.8',
      stroke: 'currentColor',
      'stroke-width': 1.25,
      'stroke-linecap': 'round',
    });
    addSvgEl(svg, 'circle', { cx: 9, cy: 9, r: 1.35, fill: 'currentColor' });
    return svg;
  }

  if (name === 'eraser') {
    addSvgEl(svg, 'path', {
      d: 'M6.2 13.8L3.0 10.6L9.8 3.8L14.6 8.6L9.4 13.8H15.0M6.2 13.8H9.4M6.8 6.8L11.4 11.4',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'trash') {
    addSvgEl(svg, 'path', {
      d: 'M3.8 5.2H14.2M5.2 5.2L5.8 14.6H12.2L12.8 5.2M7.2 5.2V3.4H10.8V5.2',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    addSvgEl(svg, 'path', {
      d: 'M7.6 8.0V12.0M10.4 8.0V12.0',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'shelfToggle') {
    addSvgEl(svg, 'rect', {
      x: 3.0,
      y: 2.8,
      width: 12.0,
      height: 12.4,
      rx: 1.0,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'path', {
      d: 'M3.0 9.0H15.0M6.0 4.4V9.0M8.4 5.0V9.0M10.8 4.6V9.0M6.4 10.6V15.2M9.2 11.2V15.2M12.2 10.4V15.2',
      stroke: 'currentColor',
      'stroke-width': 1.15,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'filterAll') {
    for (const [cx, cy] of [
      [5.8, 5.8],
      [12.2, 5.8],
      [5.8, 12.2],
      [12.2, 12.2],
    ]) {
      addSvgEl(svg, 'rect', {
        x: cx - 1.8,
        y: cy - 1.8,
        width: 3.6,
        height: 3.6,
        rx: 0.7,
        stroke: 'currentColor',
        'stroke-width': 1.2,
      });
    }
    return svg;
  }

  if (name === 'filterInk') {
    addSvgEl(svg, 'rect', {
      x: 4.0,
      y: 2.8,
      width: 10.0,
      height: 12.4,
      rx: 1.2,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'path', {
      d: 'M6.4 6.6H11.6M6.4 9.2H11.6M6.4 11.8H9.8',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  if (name === 'filterBlank') {
    addSvgEl(svg, 'rect', {
      x: 4.0,
      y: 2.8,
      width: 10.0,
      height: 12.4,
      rx: 1.2,
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-dasharray': '2.2 1.8',
    });
    return svg;
  }

  if (name === 'filterPortal') {
    addSvgEl(svg, 'rect', {
      x: 4.0,
      y: 2.8,
      width: 10.0,
      height: 12.4,
      rx: 1.2,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'path', {
      d: 'M9.0 6.2L10.1 8.4L12.3 9.5L10.1 10.6L9.0 12.8L7.9 10.6L5.7 9.5L7.9 8.4Z',
      stroke: 'currentColor',
      'stroke-width': 1.05,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'chevronLeft') {
    addSvgEl(svg, 'path', {
      d: 'M11.2 4.6L6.8 9.0L11.2 13.4',
      stroke: 'currentColor',
      'stroke-width': 1.45,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'chevronRight') {
    addSvgEl(svg, 'path', {
      d: 'M6.8 4.6L11.2 9.0L6.8 13.4',
      stroke: 'currentColor',
      'stroke-width': 1.45,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'folderOpen') {
    addSvgEl(svg, 'path', {
      d: 'M2.6 5.0H7.0L8.6 6.8H15.4V13.8H2.6V5.0Z',
      stroke: 'currentColor',
      'stroke-width': 1.2,
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'importRun' || name === 'restoreJson') {
    addSvgEl(svg, 'path', {
      d: 'M9.0 3.2V11.0M6.0 8.2L9.0 11.2L12.0 8.2M3.6 12.4V14.4H14.4V12.4',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'exportJson') {
    addSvgEl(svg, 'path', {
      d: 'M9.0 11.2V3.4M6.0 6.2L9.0 3.2L12.0 6.2M3.6 12.4V14.4H14.4V12.4',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'syncSave') {
    addSvgEl(svg, 'circle', {
      cx: 9,
      cy: 9,
      r: 5.8,
      stroke: 'currentColor',
      'stroke-width': 1.2,
    });
    addSvgEl(svg, 'path', {
      d: 'M6.2 9.2L8.2 11.2L12.0 7.0',
      stroke: 'currentColor',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    return svg;
  }

  if (name === 'searchLens') {
    addSvgEl(svg, 'circle', {
      cx: 7.8,
      cy: 7.8,
      r: 4.2,
      stroke: 'currentColor',
      'stroke-width': 1.25,
    });
    addSvgEl(svg, 'path', {
      d: 'M10.9 10.9L14.6 14.6',
      stroke: 'currentColor',
      'stroke-width': 1.35,
      'stroke-linecap': 'round',
    });
    return svg;
  }

  // close
  addSvgEl(svg, 'path', {
    d: 'M5.0 5.0L13.0 13.0M13.0 5.0L5.0 13.0',
    stroke: 'currentColor',
    'stroke-width': 1.35,
    'stroke-linecap': 'round',
  });
  return svg;
}
