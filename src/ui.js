/*global __YTAF_VERSION__*/
import {
  configAddChangeListener,
  configRead,
  configWrite,
  configGetDesc
} from './config.js';
import {
  loginWithDiscordToken,
  signOutDiscord,
  startQrRemoteAuthFlow
} from './discord-auth';
import {
  discordRpcEvents,
  getDiscordRpcStatus,
  reconnectDiscordRpc
} from './discord-rpc';
import './ui.css';
import { requireElement } from './player_api/helpers';
import { createSnowflakeSvg } from './svg-dom';

const ARROW_KEY_CODE = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };

const colorCodeMap = new Map([
  [403, 'red'],

  [404, 'green'],
  [172, 'green'],

  [405, 'yellow'],
  [170, 'yellow'],

  [406, 'blue'],
  [167, 'blue'],
  [191, 'blue']
]);

/**
 * Returns the name of the color button associated with a code or null if not a color button.
 * @param {number} charCode KeyboardEvent.charCode property from event
 * @returns {string | null} Color name or null
 */
function getKeyColor(charCode) {
  if (colorCodeMap.has(charCode)) {
    return colorCodeMap.get(charCode);
  }

  return null;
}

function createConfigCheckbox(key) {
  const elmInput = document.createElement('input');
  elmInput.type = 'checkbox';
  elmInput.checked = configRead(key);

  /** @type {(evt: Event) => void} */
  const changeHandler = (evt) => {
    configWrite(key, evt.target.checked);
  };

  elmInput.addEventListener('change', changeHandler);

  configAddChangeListener(key, (evt) => {
    elmInput.checked = evt.detail.newValue;
  });

  const elmLabel = document.createElement('label');
  elmLabel.appendChild(elmInput);
  // Use non-breaking space (U+00A0)
  elmLabel.appendChild(document.createTextNode('\u00A0' + configGetDesc(key)));

  return elmLabel;
}

function createDiscordRpcSection() {
  const wrap = document.createElement('div');

  const statusCard = document.createElement('div');
  statusCard.className = 'snowtube-rpc-card';

  const statusRow = document.createElement('div');
  statusRow.className = 'snowtube-rpc-status-row';

  const dot = document.createElement('span');
  dot.className = 'snowtube-rpc-dot';

  const statusText = document.createElement('span');
  statusRow.appendChild(dot);
  statusRow.appendChild(statusText);

  const activityLine = document.createElement('div');
  activityLine.className = 'snowtube-rpc-activity';

  statusCard.appendChild(statusRow);
  statusCard.appendChild(activityLine);
  wrap.appendChild(statusCard);

  const applyStatus = (status) => {
    dot.className = `snowtube-rpc-dot state-${status.state}`;
    statusText.textContent = status.message;
    activityLine.textContent = `PreMiD YouTube Activity: ${status.activitySummary}`;
  };
  applyStatus(getDiscordRpcStatus());
  discordRpcEvents.addEventListener('statusChange', (evt) => {
    applyStatus(evt.detail);
  });

  const actions = document.createElement('div');
  actions.className = 'snowtube-rpc-actions';

  const qrBtn = document.createElement('button');
  qrBtn.type = 'button';
  qrBtn.className = 'snowtube-ui-btn is-primary';
  qrBtn.textContent = 'Sign in with Discord QR Code';
  qrBtn.addEventListener('click', () => {
    startQrRemoteAuthFlow();
  });

  const reconnectBtn = document.createElement('button');
  reconnectBtn.type = 'button';
  reconnectBtn.className = 'snowtube-ui-btn';
  reconnectBtn.textContent = 'Reconnect RPC';
  reconnectBtn.addEventListener('click', () => {
    reconnectDiscordRpc();
    feedback.textContent = 'Reconnecting to Discord Gateway…';
  });

  const signOutBtn = document.createElement('button');
  signOutBtn.type = 'button';
  signOutBtn.className = 'snowtube-ui-btn is-danger';
  signOutBtn.textContent = 'Sign Out';
  signOutBtn.addEventListener('click', () => {
    signOutDiscord();
    feedback.textContent = 'Signed out of Discord.';
  });

  actions.appendChild(qrBtn);
  actions.appendChild(reconnectBtn);
  actions.appendChild(signOutBtn);
  wrap.appendChild(actions);

  const tokenRow = document.createElement('div');
  tokenRow.className = 'snowtube-token-row';

  const tokenInput = document.createElement('input');
  tokenInput.type = 'password';
  tokenInput.className = 'snowtube-token-input';
  tokenInput.placeholder = 'Or paste Discord Authorization Token…';

  const toggleMaskBtn = document.createElement('button');
  toggleMaskBtn.type = 'button';
  toggleMaskBtn.className = 'snowtube-ui-btn';
  toggleMaskBtn.textContent = 'Show';
  toggleMaskBtn.addEventListener('click', () => {
    const isHidden = tokenInput.type === 'password';
    tokenInput.type = isHidden ? 'text' : 'password';
    toggleMaskBtn.textContent = isHidden ? 'Hide' : 'Show';
  });

  const connectTokenBtn = document.createElement('button');
  connectTokenBtn.type = 'button';
  connectTokenBtn.className = 'snowtube-ui-btn is-primary';
  connectTokenBtn.textContent = 'Connect Token';

  const feedback = document.createElement('div');
  feedback.className = 'snowtube-rpc-feedback';

  connectTokenBtn.addEventListener('click', async () => {
    const raw = tokenInput.value.trim();
    if (!raw) {
      feedback.textContent = 'Enter a Discord authorization token first.';
      return;
    }
    feedback.textContent = 'Verifying token with Discord…';
    try {
      const auth = await loginWithDiscordToken(raw);
      tokenInput.value = '';
      feedback.textContent = `Authorized as @${auth.user?.username ?? 'Discord User'}!`;
    } catch (err) {
      feedback.textContent =
        err instanceof Error ? err.message : 'Token authorization failed.';
    }
  });

  tokenRow.appendChild(tokenInput);
  tokenRow.appendChild(toggleMaskBtn);
  tokenRow.appendChild(connectTokenBtn);
  wrap.appendChild(tokenRow);
  wrap.appendChild(feedback);

  wrap.appendChild(createConfigCheckbox('enableDiscordRpc'));
  wrap.appendChild(createConfigCheckbox('discordRpcThumbnail'));
  wrap.appendChild(createConfigCheckbox('discordRpcButtons'));
  wrap.appendChild(createConfigCheckbox('discordRpcTimestamps'));
  wrap.appendChild(createConfigCheckbox('discordRpcBrowsing'));

  return wrap;
}

function navigateOptionsPanel(panelRoot, dir) {
  const activePanel = panelRoot.querySelector('.snowtube-ui-panel.is-active');
  const candidates = [
    ...panelRoot.querySelectorAll('.snowtube-ui-tab'),
    ...(activePanel ? activePanel.querySelectorAll('button, input') : [])
  ].filter((el) => el instanceof HTMLElement && !el.disabled);

  if (candidates.length === 0) return;

  const current =
    document.activeElement instanceof HTMLElement &&
    candidates.includes(document.activeElement)
      ? document.activeElement
      : candidates[0];

  if (!candidates.includes(document.activeElement)) {
    current.focus();
    return;
  }

  const curRect = current.getBoundingClientRect();
  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;

  let best = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - curCx;
    const dy = cy - curCy;

    let valid = false;
    let primary = 0;
    let secondary = 0;

    if (dir === 'left' && dx < -4 && Math.abs(dy) < 40) {
      valid = true;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (dir === 'right' && dx > 4 && Math.abs(dy) < 40) {
      valid = true;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (dir === 'up' && dy < -4) {
      valid = true;
      primary = -dy;
      secondary = Math.abs(dx);
    } else if (dir === 'down' && dy > 4) {
      valid = true;
      primary = dy;
      secondary = Math.abs(dx);
    }

    if (!valid) continue;
    const score = primary + secondary * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) {
    best.focus();
    if (best.classList.contains('snowtube-ui-tab')) {
      best.click();
    } else {
      best.scrollIntoView({ block: 'nearest' });
    }
  }
}

function createOptionsPanel() {
  const elmContainer = document.createElement('div');

  elmContainer.classList.add('ytaf-ui-container');
  elmContainer.style['display'] = 'none';
  elmContainer.setAttribute('tabindex', 0);

  elmContainer.addEventListener(
    'focus',
    () => console.debug('Options panel focused!'),
    true
  );
  elmContainer.addEventListener(
    'blur',
    () => console.debug('Options panel blurred!'),
    true
  );

  const header = document.createElement('div');
  header.className = 'snowtube-ui-header';

  const headingWrap = document.createElement('div');
  headingWrap.className = 'snowtube-ui-heading';

  const elmHeading = document.createElement('h1');
  elmHeading.textContent = '❄️ Snowtube Settings';

  const subtitle = document.createElement('div');
  subtitle.className = 'snowtube-ui-subtitle';
  subtitle.textContent = 'Winter Edition • PreMiD RPC';

  headingWrap.appendChild(elmHeading);
  headingWrap.appendChild(subtitle);

  const ornament = document.createElement('div');
  ornament.className = 'snowtube-ui-ornament';
  const ornamentString = document.createElement('span');
  ornamentString.className = 'snowtube-ui-ornament-string';
  const ornamentBall = document.createElement('span');
  ornamentBall.className = 'snowtube-ui-ornament-ball';
  ornamentBall.appendChild(createSnowflakeSvg({ strokeWidth: 9 }));
  ornament.appendChild(ornamentString);
  ornament.appendChild(ornamentBall);

  header.appendChild(headingWrap);
  header.appendChild(ornament);
  elmContainer.appendChild(header);

  const tabBar = document.createElement('div');
  tabBar.className = 'snowtube-ui-tabs';

  const bodyWrap = document.createElement('div');
  bodyWrap.className = 'snowtube-ui-body';

  const tabDefs = [
    { id: 'general', label: 'General' },
    { id: 'sponsorblock', label: 'SponsorBlock' },
    { id: 'christmas', label: 'Winter Theme' },
    { id: 'discord', label: 'Discord RPC (PreMiD)' }
  ];

  const panels = new Map();
  const tabButtons = new Map();

  const activateTab = (tabId) => {
    for (const [id, btn] of tabButtons) {
      btn.classList.toggle('is-active', id === tabId);
    }
    for (const [id, panel] of panels) {
      panel.classList.toggle('is-active', id === tabId);
    }
  };

  for (const def of tabDefs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'snowtube-ui-tab';
    btn.textContent = def.label;
    btn.addEventListener('click', () => activateTab(def.id));
    tabBar.appendChild(btn);
    tabButtons.set(def.id, btn);

    const panel = document.createElement('div');
    panel.className = 'snowtube-ui-panel';
    bodyWrap.appendChild(panel);
    panels.set(def.id, panel);
  }

  const generalPanel = panels.get('general');
  generalPanel.appendChild(createConfigCheckbox('enableAdBlock'));
  generalPanel.appendChild(createConfigCheckbox('upgradeThumbnails'));
  generalPanel.appendChild(createConfigCheckbox('hideLogo'));
  generalPanel.appendChild(createConfigCheckbox('showWatch'));
  generalPanel.appendChild(createConfigCheckbox('removeShorts'));
  generalPanel.appendChild(createConfigCheckbox('forceHighResVideo'));
  generalPanel.appendChild(createConfigCheckbox('removeEndscreen'));
  generalPanel.appendChild(createConfigCheckbox('autoAccountSelect'));

  const sponsorPanel = panels.get('sponsorblock');
  sponsorPanel.appendChild(createConfigCheckbox('enableSponsorBlock'));
  const elmBlock = document.createElement('blockquote');
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockSponsor'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockIntro'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockOutro'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockInteraction'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockSelfPromo'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockMusicOfftopic'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockPreview'));
  sponsorPanel.appendChild(elmBlock);
  const elmSponsorLink = document.createElement('small');
  elmSponsorLink.className = 'ytaf-ui-sponsor';
  elmSponsorLink.textContent =
    'Sponsor segments skipping - https://sponsor.ajay.app';
  sponsorPanel.appendChild(elmSponsorLink);

  const christmasPanel = panels.get('christmas');
  christmasPanel.appendChild(createConfigCheckbox('enableChristmasTheme'));
  christmasPanel.appendChild(createConfigCheckbox('enableChristmasSnow'));
  christmasPanel.appendChild(createConfigCheckbox('enableChristmasLights'));
  christmasPanel.appendChild(
    createConfigCheckbox('hideChristmasDuringPlayback')
  );

  const discordPanel = panels.get('discord');
  discordPanel.appendChild(createDiscordRpcSection());

  activateTab('general');

  elmContainer.appendChild(tabBar);
  elmContainer.appendChild(bodyWrap);

  const version = document.createElement('div');
  version.className = 'ytaf-ui-version';
  version.textContent = `Snowtube v${__YTAF_VERSION__}`;

  elmContainer.appendChild(version);

  return elmContainer;
}

const optionsPanel = createOptionsPanel();
document.body.appendChild(optionsPanel);

let optionsPanelVisible = false;

/**
 * Show or hide the options panel.
 * @param {boolean} [visible=true] Whether to show the options panel.
 */
function showOptionsPanel(visible) {
  visible ??= true;

  if (visible && !optionsPanelVisible) {
    console.debug('Showing and focusing options panel!');
    document.body.classList.add('snowtube-settings-open');
    optionsPanel.style.display = 'flex';
    const firstTab = optionsPanel.querySelector('.snowtube-ui-tab');
    if (firstTab instanceof HTMLElement) {
      firstTab.focus();
    } else {
      optionsPanel.focus();
    }
    optionsPanelVisible = true;
  } else if (!visible && optionsPanelVisible) {
    console.debug('Hiding options panel!');
    document.body.classList.remove('snowtube-settings-open');
    optionsPanel.style.display = 'none';
    optionsPanel.blur();
    optionsPanelVisible = false;
  }
}

window.ytaf_showOptionsPanel = showOptionsPanel;

let lastColorActionTime = 0;
const COLOR_ACTION_COOLDOWN_MS = 300;

const eventHandler = (evt) => {
  const keyColor = getKeyColor(evt.charCode || evt.keyCode);
  if (keyColor === 'green') {
    evt.preventDefault();
    evt.stopPropagation();

    if (evt.type === 'keydown') {
      const now = Date.now();
      if (now - lastColorActionTime >= COLOR_ACTION_COOLDOWN_MS) {
        lastColorActionTime = now;
        // Toggle visibility.
        showOptionsPanel(!optionsPanelVisible);
      }
    }
    return false;
  } else if (optionsPanelVisible) {
    const activeEl = document.activeElement;
    const isTextInput =
      activeEl?.tagName === 'INPUT' &&
      (activeEl.type === 'text' || activeEl.type === 'password');

    if (evt.type === 'keydown') {
      if (evt.keyCode in ARROW_KEY_CODE) {
        if (
          isTextInput &&
          (ARROW_KEY_CODE[evt.keyCode] === 'left' ||
            ARROW_KEY_CODE[evt.keyCode] === 'right')
        ) {
          return true;
        }
        navigateOptionsPanel(optionsPanel, ARROW_KEY_CODE[evt.keyCode]);
      } else if (evt.keyCode === 13) {
        if (isTextInput) return true;
        if (
          evt instanceof KeyboardEvent &&
          activeEl instanceof HTMLElement &&
          optionsPanel.contains(activeEl)
        ) {
          activeEl.click();
        }
      } else if (evt.keyCode === 27 || evt.keyCode === 461) {
        showOptionsPanel(false);
      } else if (isTextInput) {
        return true;
      }
    } else if (isTextInput) {
      return true;
    }

    evt.preventDefault();
    evt.stopPropagation();
    return false;
  } else if (keyColor === 'blue') {
    evt.preventDefault();
    evt.stopPropagation();

    if (evt.type === 'keydown') {
      const now = Date.now();
      if (now - lastColorActionTime >= COLOR_ACTION_COOLDOWN_MS) {
        lastColorActionTime = now;
        // Toggle Audio-Only mode.
        initAudioOnlyToggle();
      }
    }
    return false;
  }
  return true;
};

window.addEventListener('keydown', eventHandler, true);
window.addEventListener('keypress', eventHandler, true);
window.addEventListener('keyup', eventHandler, true);

const COLOR_MAP = {
  red: 'rgba(255, 0, 0, 0.9)',
  green: 'rgba(0, 162, 0, 0.9)',
  yellow: 'rgba(255, 255, 0, 0.9)',
  blue: 'rgba(0, 128, 255, 0.9)',
  grey: 'rgba(255, 255, 255, 0.5)',
  none: 'rgba(0, 0, 0, 0)'
};

export function showNotification(text, time = 3000, color = 'grey') {
  if (!document.querySelector('.ytaf-notification-container')) {
    console.debug('Adding notification container');
    const c = document.createElement('div');
    c.classList.add('ytaf-notification-container');
    document.body.appendChild(c);
  }

  const elm = document.createElement('div');
  const elmInner = document.createElement('div');
  elmInner.innerText = text;
  elmInner.classList.add('message');
  elmInner.classList.add('message-hidden');
  elm.appendChild(elmInner);
  document.querySelector('.ytaf-notification-container').appendChild(elm);
  elmInner.style.borderColor = COLOR_MAP[color] || color;

  setTimeout(() => {
    elmInner.classList.remove('message-hidden');
  }, 100);
  setTimeout(() => {
    elmInner.classList.add('message-hidden');
    setTimeout(() => {
      elm.remove();
    }, 1000);
  }, time);
}

/**
 * Initialize ability to hide YouTube logo in top right corner.
 */
function initHideLogo() {
  const style = document.createElement('style');
  document.head.appendChild(style);

  /** @type {(hide: boolean) => void} */
  const setHidden = (hide) => {
    const visibility = hide ? 'hidden' : 'visible';
    style.textContent = `ytlr-redux-connect-ytlr-logo-entity { visibility: ${visibility}; }`;
  };

  setHidden(configRead('hideLogo'));

  configAddChangeListener('hideLogo', (evt) => {
    setHidden(evt.detail.newValue);
  });
}

function applyUIFixes() {
  try {
    const bodyClasses = document.body.classList;

    const observer = new MutationObserver(function bodyClassCallback(
      _records,
      _observer
    ) {
      try {
        if (bodyClasses.contains('app-quality-root')) {
          bodyClasses.remove('app-quality-root');
        }
      } catch (e) {
        console.error('error in <body> class observer callback:', e);
      }
    });

    observer.observe(document.body, {
      subtree: false,
      childList: false,
      attributes: true,
      attributeFilter: ['class'],
      characterData: false
    });
  } catch (e) {
    console.error('error setting up <body> class observer:', e);
  }
}

let audioOnlyEnabled = false;
let overlayObserver = null;

async function initAudioOnlyToggle() {
  const elVideo = await requireElement('video', HTMLVideoElement);

  audioOnlyEnabled = !audioOnlyEnabled;
  elVideo.style.visibility = audioOnlyEnabled ? 'hidden' : '';

  const AUDIO_OVERLAY_SELECTOR = '.ytLrAudioPlayerOverlayAudioMode';
  const YTAF_OVERLAY_CLASS = 'ytaf-ui-watchControl-overlayMessage';

  const applyAudioOverlayFilter = () => {
    const node = document.querySelector(AUDIO_OVERLAY_SELECTOR);
    if (!node) return;
    if (audioOnlyEnabled) {
      node.style.setProperty('filter', 'brightness(0)', 'important');
    } else {
      node.style.removeProperty('filter');
    }
  };
  applyAudioOverlayFilter();

  showNotification(
    `Audio-Only mode: ${audioOnlyEnabled ? 'Enabled' : 'Disabled'}`,
    2000,
    'blue'
  );

  const controlsContainer = await requireElement(
    '[idomkey="controls"]',
    HTMLElement
  );

  const updateOverlay = (root = controlsContainer) => {
    let overlay = root.querySelector(`.${YTAF_OVERLAY_CLASS}`);

    if (!audioOnlyEnabled) {
      overlay?.remove();
      return;
    }

    if (overlay) return;

    overlay = Object.assign(document.createElement('div'), {
      textContent: 'Audio-Only Mode Enabled - Press [BLUE] to toggle',
      className: YTAF_OVERLAY_CLASS
    });
    root.prepend(overlay);
  };
  updateOverlay();

  if (overlayObserver) overlayObserver.disconnect();
  overlayObserver = new MutationObserver(() => {
    updateOverlay();
    applyAudioOverlayFilter();
  });

  overlayObserver.observe(controlsContainer, {
    childList: true,
    subtree: true
  });
}

applyUIFixes();
initHideLogo();

setTimeout(() => {
  showNotification('Press [GREEN] to open Snowtube ❄️ settings', 2400, 'green');
});
