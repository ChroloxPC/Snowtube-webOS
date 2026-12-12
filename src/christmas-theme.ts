import './christmas-theme.css';
import { configAddChangeListener, configRead } from './config';
import { createSnowflakeSvg, createSvgElement } from './svg-dom';

let playbackObserver: MutationObserver | null = null;
let playbackPoller: number | null = null;
let initialized = false;

const ambientLayers = new Map<string, HTMLElement>();

const FLAKE_GLYPHS = ['❄', '❅', '❆', '•'];

function ensureLayer(
  key: string,
  enabled: boolean,
  factory: () => HTMLElement
) {
  if (!document.body) return;

  if (enabled) {
    if (!ambientLayers.has(key)) {
      const el = factory();
      document.body.appendChild(el);
      ambientLayers.set(key, el);
    }
  } else {
    ambientLayers.get(key)?.remove();
    ambientLayers.delete(key);
  }
}

function createSnowLayer(): HTMLElement {
  const layer = document.createElement('div');
  layer.className = 'snowtube-snow-layer snowtube-xmas-ambient';

  for (let i = 0; i < 26; i++) {
    const flake = document.createElement('span');
    flake.className = 'snowtube-snowflake';
    flake.textContent = FLAKE_GLYPHS[i % FLAKE_GLYPHS.length] ?? '❄';
    const fontSize = i % 5 === 4 ? 9 : 10 + (i % 4) * 4;
    flake.style.left = `${(i * 3.9) % 99}%`;
    flake.style.fontSize = `${fontSize}px`;
    flake.style.opacity = `${0.3 + (i % 6) * 0.1}`;
    flake.style.animationDuration = `${6.5 + (i % 7) * 1.6}s`;
    flake.style.animationDelay = `-${(i * 1.7) % 12}s`;
    layer.appendChild(flake);
  }

  return layer;
}

function createLightsBar(): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'snowtube-lights-bar snowtube-xmas-ambient';

  for (let i = 0; i < 18; i++) {
    const bulb = document.createElement('span');
    bulb.className = 'snowtube-light-bulb';
    bar.appendChild(bulb);
  }

  return bar;
}

function createFrostVignette(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'snowtube-frost-vignette snowtube-xmas-ambient';
  return el;
}

function createAuroraLayer(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'snowtube-aurora snowtube-xmas-ambient';

  for (const tone of ['is-green', 'is-blue', 'is-violet']) {
    const band = document.createElement('span');
    band.className = `snowtube-aurora-band ${tone}`;
    el.appendChild(band);
  }

  return el;
}

function createStarfield(): HTMLElement {
  const layer = document.createElement('div');
  layer.className = 'snowtube-starfield snowtube-xmas-ambient';

  for (let i = 0; i < 18; i++) {
    const star = document.createElement('span');
    star.className = 'snowtube-star';
    if (i % 5 === 0) star.classList.add('is-big');
    star.style.left = `${(i * 5.7 + 3) % 97}%`;
    star.style.top = `${(i * 7.3 + 4) % 52}%`;
    star.style.animationDelay = `-${(i * 0.9) % 6}s`;
    star.style.animationDuration = `${2.4 + (i % 5) * 0.7}s`;
    layer.appendChild(star);
  }

  return layer;
}

function createSnowdrift(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'snowtube-snowdrift snowtube-xmas-ambient';

  const shimmer = document.createElement('span');
  shimmer.className = 'snowtube-snowdrift-shimmer';
  el.appendChild(shimmer);

  return el;
}

function createShootingStar(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'snowtube-shooting-star snowtube-xmas-ambient';
  return el;
}

function createSantaSvg(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 260 90',
    fill: 'none',
    'aria-hidden': 'true'
  });

  const reindeer = createSvgElement('g', {
    class: 'snowtube-santa-reindeer',
    fill: '#0d1b30'
  });
  reindeer.appendChild(
    createSvgElement('ellipse', { cx: '52', cy: '50', rx: '20', ry: '9' })
  );
  reindeer.appendChild(
    createSvgElement('ellipse', { cx: '86', cy: '54', rx: '17', ry: '8' })
  );
  for (const d of [
    'M70 48l14-12 4 4-10 12z',
    'M101 52l12-10 4 4-9 10z',
    'M80 34l-4-8 3-1 4 7zM84 32l2-9 3 1-1 8z',
    'M111 40l-3-8 3-1 3 7zM115 38l3-8 3 1-2 8z',
    'M38 56l-4 16h4l6-16zM52 57l-2 15h4l4-15zM88 58l-2 13h4l3-13zM100 58l1 13h4l-1-13z'
  ]) {
    reindeer.appendChild(createSvgElement('path', { d }));
  }
  svg.appendChild(reindeer);

  svg.appendChild(
    createSvgElement('path', {
      d: 'M150 46h52c8 0 14 6 14 12v4h-10l-2-6h-6l2 8h-46c-5 0-9-4-9-9s3-9 5-9z',
      fill: '#9b1118'
    })
  );
  svg.appendChild(
    createSvgElement('path', {
      d: 'M140 66h84l-4 6h-80c-6 0-10-2-10-6z',
      fill: '#ffd76a'
    })
  );
  svg.appendChild(
    createSvgElement('circle', { cx: '170', cy: '34', r: '7', fill: '#ffd9c2' })
  );
  svg.appendChild(
    createSvgElement('path', {
      d: 'M162 31c2-7 12-8 15-2l-3 5z',
      fill: '#d8232a'
    })
  );
  svg.appendChild(
    createSvgElement('path', {
      d: 'M176 28c5 2 6 7 3 10',
      stroke: '#ffffff',
      'stroke-width': '2'
    })
  );
  svg.appendChild(
    createSvgElement('rect', {
      x: '162',
      y: '42',
      width: '16',
      height: '10',
      rx: '4',
      fill: '#d8232a'
    })
  );

  return svg;
}

function createSantaFlyover(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'snowtube-santa snowtube-xmas-ambient';
  el.appendChild(createSantaSvg());

  const trail = document.createElement('span');
  trail.className = 'snowtube-santa-trail';
  el.appendChild(trail);

  return el;
}

function showInAppOpeningAnimation() {
  if (!configRead('enableChristmasTheme') || !document.body) return;

  const intro = document.createElement('div');
  intro.className = 'snowtube-xmas-intro';

  const badge = document.createElement('div');
  badge.className = 'snowtube-xmas-intro-badge';

  const ornament = document.createElement('div');
  ornament.className = 'snowtube-xmas-intro-ornament';
  ornament.appendChild(createSnowflakeSvg({ strokeWidth: 8 }));

  const textWrap = document.createElement('div');
  textWrap.className = 'snowtube-xmas-intro-text';

  const title = document.createElement('div');
  title.className = 'snowtube-xmas-intro-title';
  title.textContent = 'Snowtube ❄️';

  const sub = document.createElement('div');
  sub.className = 'snowtube-xmas-intro-sub';
  sub.textContent = 'Winter Edition';

  textWrap.appendChild(title);
  textWrap.appendChild(sub);
  badge.appendChild(ornament);
  badge.appendChild(textWrap);
  intro.appendChild(badge);
  document.body.appendChild(intro);

  window.setTimeout(() => {
    intro.classList.add('is-hidden');
    window.setTimeout(() => {
      intro.remove();
    }, 700);
  }, 1500);
}

function syncChristmasLayers() {
  if (!document.body) return;

  const themeEnabled = Boolean(configRead('enableChristmasTheme'));
  const snowEnabled = Boolean(configRead('enableChristmasSnow'));
  const lightsEnabled = Boolean(configRead('enableChristmasLights'));
  const hideInPlayback = Boolean(configRead('hideChristmasDuringPlayback'));

  document.body.classList.toggle('snowtube-xmas-active', themeEnabled);
  document.body.classList.toggle('snowtube-hide-in-playback', hideInPlayback);

  ensureLayer('aurora', themeEnabled, createAuroraLayer);
  ensureLayer('stars', themeEnabled, createStarfield);
  ensureLayer('snow', themeEnabled && snowEnabled, createSnowLayer);
  ensureLayer('lights', themeEnabled && lightsEnabled, createLightsBar);
  ensureLayer('vignette', themeEnabled, createFrostVignette);
  ensureLayer('drift', themeEnabled, createSnowdrift);
  ensureLayer(
    'shooting-star',
    themeEnabled && lightsEnabled,
    createShootingStar
  );
  ensureLayer('santa', themeEnabled && lightsEnabled, createSantaFlyover);
}

function updateFullscreenPlaybackClass() {
  if (!document.body) return;
  const watchEl = document.querySelector('ytlr-watch-default');
  const isWatchFocused = watchEl?.getAttribute('hybridnavfocusable') === 'true';
  document.body.classList.toggle('snowtube-playing-fullscreen', isWatchFocused);
}

function attachPlaybackTracker() {
  if (playbackPoller !== null) return;

  const tryObserveWatch = () => {
    const watchEl = document.querySelector('ytlr-watch-default');
    if (!watchEl) return false;

    updateFullscreenPlaybackClass();
    playbackObserver = new MutationObserver(() => {
      updateFullscreenPlaybackClass();
    });
    playbackObserver.observe(watchEl, {
      attributes: true,
      attributeFilter: ['hybridnavfocusable']
    });
    return true;
  };

  if (!tryObserveWatch()) {
    playbackPoller = window.setInterval(() => {
      if (tryObserveWatch() && playbackPoller !== null) {
        clearInterval(playbackPoller);
        playbackPoller = null;
      }
    }, 1000);
  }
}

export function initChristmasTheme() {
  if (initialized) return;
  initialized = true;

  const boot = () => {
    syncChristmasLayers();
    showInAppOpeningAnimation();
    attachPlaybackTracker();
  };

  if (document.body) {
    boot();
  } else {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  }

  for (const key of [
    'enableChristmasTheme',
    'enableChristmasSnow',
    'enableChristmasLights',
    'hideChristmasDuringPlayback'
  ]) {
    configAddChangeListener(key, () => {
      syncChristmasLayers();
      updateFullscreenPlaybackClass();
    });
  }
}
