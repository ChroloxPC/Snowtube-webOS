const SVG_NS = 'http://www.w3.org/2000/svg';

export function createSvgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
  }
  return el;
}

export function createSnowflakeSvg(
  opts: {
    className?: string;
    strokeWidth?: number;
    detailed?: boolean;
  } = {}
): SVGSVGElement {
  const { className, strokeWidth = 8, detailed = false } = opts;
  const svg = createSvgElement('svg', {
    viewBox: '-60 -60 120 120',
    fill: 'none',
    stroke: '#ffffff',
    'stroke-width': String(strokeWidth),
    'stroke-linecap': 'round'
  });
  if (className) {
    svg.setAttribute('class', className);
  }

  const mainLines: Array<[number, number, number, number]> = [
    [0, -44, 0, 44],
    [-38, -22, 38, 22],
    [-38, 22, 38, -22]
  ];
  for (const [x1, y1, x2, y2] of mainLines) {
    svg.appendChild(
      createSvgElement('line', {
        x1: String(x1),
        y1: String(y1),
        x2: String(x2),
        y2: String(y2)
      })
    );
  }

  if (detailed) {
    const branchGroup = createSvgElement('g', { 'stroke-width': '5' });
    const branches: Array<[number, number, number, number]> = [
      [0, -28, -11, -39],
      [0, -28, 11, -39],
      [0, 28, -11, 39],
      [0, 28, 11, 39],
      [-24, -14, -36, -8],
      [-24, -14, -30, -27],
      [24, 14, 36, 8],
      [24, 14, 30, 27],
      [-24, 14, -36, 8],
      [-24, 14, -30, 27],
      [24, -14, 36, -8],
      [24, -14, 30, -27]
    ];
    for (const [x1, y1, x2, y2] of branches) {
      branchGroup.appendChild(
        createSvgElement('line', {
          x1: String(x1),
          y1: String(y1),
          x2: String(x2),
          y2: String(y2)
        })
      );
    }
    svg.appendChild(branchGroup);
  }

  return svg;
}
