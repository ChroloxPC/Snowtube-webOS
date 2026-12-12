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

let vkOverlay = null;
let vkOpen = false;
let vkReturnFocus = null;
let vkOnSubmit = null;
let vkValue = '';
let vkShifted = false;
let vkMasked = true;
let vkPreviewEl = null;
let vkShiftBtn = null;
let vkMaskBtn = null;
const vkCharButtons = [];

const VK_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '_'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '.'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm']
];

const VK_SHIFT_CHAR_MAP = new Map([
  ['-', '!'],
  ['_', '@'],
  ['.', '#'],
  ['1', '$'],
  ['2', '%'],
  ['3', '^'],
  ['4', '&'],
  ['5', '*'],
  ['6', '('],
  ['7', ')'],
  ['8', '+'],
  ['9', '='],
  ['0', '/']
]);

function getVkChar(baseChar) {
  if (!vkShifted) return baseChar;
  if (VK_SHIFT_CHAR_MAP.has(baseChar)) {
    return VK_SHIFT_CHAR_MAP.get(baseChar);
  }
  return baseChar.toUpperCase();
}

function refreshVkView() {
  if (vkPreviewEl) {
    if (!vkValue) {
      vkPreviewEl.textContent = '(empty — use TV keys or Paste)';
    } else if (vkMasked) {
      vkPreviewEl.textContent = '•'.repeat(vkValue.length);
    } else {
      vkPreviewEl.textContent = vkValue;
    }
  }
  if (vkShiftBtn) {
    vkShiftBtn.classList.toggle('is-active', vkShifted);
  }
  if (vkMaskBtn) {
    vkMaskBtn.textContent = vkMasked ? 'Show' : 'Hide';
  }
  for (const item of vkCharButtons) {
    item.btn.textContent = getVkChar(item.base);
  }
}

function closeVirtualKeyboard() {
  if (!vkOverlay || !vkOpen) return;
  vkOverlay.classList.remove('is-open');
  vkOpen = false;
  if (vkReturnFocus instanceof HTMLElement) {
    vkReturnFocus.focus();
  }
}

function ensureVirtualKeyboard() {
  if (vkOverlay) return vkOverlay;

  const overlay = document.createElement('div');
  overlay.className = 'snowtube-vk-overlay';

  const dialog = document.createElement('div');
  dialog.className = 'snowtube-vk-dialog';

  const header = document.createElement('div');
  header.className = 'snowtube-vk-header';

  const title = document.createElement('div');
  title.className = 'snowtube-vk-title';
  title.textContent = '🔑 Discord Token Keyboard';

  const hint = document.createElement('div');
  hint.className = 'snowtube-vk-hint';
  hint.textContent = 'D-Pad + OK to type • Back to cancel';

  header.appendChild(title);
  header.appendChild(hint);
  dialog.appendChild(header);

  const preview = document.createElement('div');
  preview.className = 'snowtube-vk-preview';
  vkPreviewEl = preview;
  dialog.appendChild(preview);

  for (let r = 0; r < VK_ROWS.length; r++) {
    const rowEl = document.createElement('div');
    rowEl.className = 'snowtube-vk-row';

    if (r === 3) {
      const shiftBtn = document.createElement('button');
      shiftBtn.type = 'button';
      shiftBtn.className = 'snowtube-vk-key is-wide';
      shiftBtn.textContent = 'Shift';
      shiftBtn.addEventListener('click', () => {
        vkShifted = !vkShifted;
        refreshVkView();
      });
      vkShiftBtn = shiftBtn;
      rowEl.appendChild(shiftBtn);
    }

    for (const ch of VK_ROWS[r]) {
      const keyBtn = document.createElement('button');
      keyBtn.type = 'button';
      keyBtn.className = 'snowtube-vk-key';
      keyBtn.textContent = ch;
      keyBtn.addEventListener('click', () => {
        vkValue += getVkChar(ch);
        refreshVkView();
      });
      vkCharButtons.push({ btn: keyBtn, base: ch });
      rowEl.appendChild(keyBtn);
    }

    if (r === 3) {
      const bkBtn = document.createElement('button');
      bkBtn.type = 'button';
      bkBtn.className = 'snowtube-vk-key is-wide';
      bkBtn.textContent = '⌫ Del';
      bkBtn.addEventListener('click', () => {
        vkValue = vkValue.slice(0, -1);
        refreshVkView();
      });
      rowEl.appendChild(bkBtn);
    }

    dialog.appendChild(rowEl);
  }

  const actionRow = document.createElement('div');
  actionRow.className = 'snowtube-vk-row';

  const maskBtn = document.createElement('button');
  maskBtn.type = 'button';
  maskBtn.className = 'snowtube-vk-key is-wide';
  maskBtn.textContent = 'Show';
  maskBtn.addEventListener('click', () => {
    vkMasked = !vkMasked;
    refreshVkView();
  });
  vkMaskBtn = maskBtn;

  const pasteBtn = document.createElement('button');
  pasteBtn.type = 'button';
  pasteBtn.className = 'snowtube-vk-key is-wide';
  pasteBtn.textContent = 'Paste';
  pasteBtn.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard?.readText) {
        showNotification('Clipboard paste not supported here', 2200, 'yellow');
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (clip) {
        vkValue = clip.trim();
        refreshVkView();
      } else {
        showNotification('Clipboard is empty', 2000, 'yellow');
      }
    } catch {
      showNotification('Clipboard read blocked by TV browser', 2200, 'yellow');
    }
  });

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'snowtube-vk-key is-wide is-danger';
  clearBtn.textContent = 'Clear';
  clearBtn.addEventListener('click', () => {
    vkValue = '';
    refreshVkView();
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'snowtube-vk-key is-wide';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => {
    closeVirtualKeyboard();
  });

  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'snowtube-vk-key is-wide is-primary';
  doneBtn.textContent = 'Done & Connect';
  doneBtn.addEventListener('click', () => {
    const val = vkValue;
    const cb = vkOnSubmit;
    closeVirtualKeyboard();
    cb?.(val);
  });

  actionRow.appendChild(maskBtn);
  actionRow.appendChild(pasteBtn);
  actionRow.appendChild(clearBtn);
  actionRow.appendChild(cancelBtn);
  actionRow.appendChild(doneBtn);
  dialog.appendChild(actionRow);

  overlay.appendChild(dialog);
  document.body.appendChild(overlay);
  vkOverlay = overlay;
  return overlay;
}

function openVirtualKeyboard({ initialValue = '', returnFocusEl, onSubmit }) {
  const overlay = ensureVirtualKeyboard();
  vkValue = initialValue;
  vkReturnFocus = returnFocusEl ?? document.activeElement;
  vkOnSubmit = onSubmit;
  vkOpen = true;
  refreshVkView();
  overlay.classList.add('is-open');
  const firstKey = overlay.querySelector('.snowtube-vk-key');
  if (firstKey instanceof HTMLElement) {
    firstKey.focus();
  }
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
  tokenInput.type = 'text';
  tokenInput.autocomplete = 'off';
  tokenInput.spellcheck = false;
  tokenInput.className = 'snowtube-token-input is-masked';
  tokenInput.placeholder = 'Press OK for TV Keyboard or paste token…';

  let tokenMasked = true;
  const toggleMaskBtn = document.createElement('button');
  toggleMaskBtn.type = 'button';
  toggleMaskBtn.className = 'snowtube-ui-btn';
  toggleMaskBtn.textContent = 'Show';
  toggleMaskBtn.addEventListener('click', () => {
    tokenMasked = !tokenMasked;
    tokenInput.classList.toggle('is-masked', tokenMasked);
    toggleMaskBtn.textContent = tokenMasked ? 'Show' : 'Hide';
  });

  const tvKbBtn = document.createElement('button');
  tvKbBtn.type = 'button';
  tvKbBtn.className = 'snowtube-ui-btn';
  tvKbBtn.textContent = 'TV Keyboard';

  const pasteTokenBtn = document.createElement('button');
  pasteTokenBtn.type = 'button';
  pasteTokenBtn.className = 'snowtube-ui-btn';
  pasteTokenBtn.textContent = 'Paste';

  const connectTokenBtn = document.createElement('button');
  connectTokenBtn.type = 'button';
  connectTokenBtn.className = 'snowtube-ui-btn is-primary';
  connectTokenBtn.textContent = 'Connect Token';

  const feedback = document.createElement('div');
  feedback.className = 'snowtube-rpc-feedback';

  const submitToken = async (rawVal) => {
    const raw = rawVal.trim();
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
  };

  connectTokenBtn.addEventListener('click', () => {
    void submitToken(tokenInput.value);
  });

  const launchKeyboard = (returnEl) => {
    openVirtualKeyboard({
      initialValue: tokenInput.value,
      returnFocusEl: returnEl,
      onSubmit: (val) => {
        tokenInput.value = val;
        void submitToken(val);
      }
    });
  };

  tvKbBtn.addEventListener('click', () => launchKeyboard(tvKbBtn));
  tokenInput.addEventListener('snowtubeOpenKeyboard', () =>
    launchKeyboard(tokenInput)
  );

  pasteTokenBtn.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard?.readText) {
        feedback.textContent =
          'Clipboard unavailable — use TV Keyboard or LG ThinQ app.';
        return;
      }
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        tokenInput.value = text.trim();
        feedback.textContent = 'Pasted token from clipboard.';
      } else {
        feedback.textContent = 'Clipboard is empty.';
      }
    } catch {
      feedback.textContent =
        'Clipboard blocked — use TV Keyboard or LG ThinQ app.';
    }
  });

  tokenRow.appendChild(tokenInput);
  tokenRow.appendChild(tvKbBtn);
  tokenRow.appendChild(pasteTokenBtn);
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

function navigateCandidates(candidates, dir) {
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

function navigateOptionsPanel(panelRoot, dir) {
  const activePanel = panelRoot.querySelector('.snowtube-ui-panel.is-active');
  const candidates = [
    ...panelRoot.querySelectorAll('.snowtube-ui-tab'),
    ...(activePanel ? activePanel.querySelectorAll('button, input') : [])
  ].filter((el) => el instanceof HTMLElement && !el.disabled);

  navigateCandidates(candidates, dir);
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
    if (vkOpen) closeVirtualKeyboard();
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
  } else if (vkOpen && vkOverlay) {
    if (evt.type === 'keydown') {
      const vkButtons = [
        ...vkOverlay.querySelectorAll('.snowtube-vk-key')
      ].filter((el) => el instanceof HTMLElement);
      if (evt.keyCode in ARROW_KEY_CODE) {
        navigateCandidates(vkButtons, ARROW_KEY_CODE[evt.keyCode]);
      } else if (evt.keyCode === 13) {
        const activeEl = document.activeElement;
        if (
          evt instanceof KeyboardEvent &&
          activeEl instanceof HTMLElement &&
          vkOverlay.contains(activeEl)
        ) {
          activeEl.click();
        }
      } else if (evt.keyCode === 27 || evt.keyCode === 461) {
        closeVirtualKeyboard();
      }
    }
    evt.preventDefault();
    evt.stopPropagation();
    return false;
  } else if (optionsPanelVisible) {
    const activeEl = document.activeElement;
    const isTextInput =
      activeEl?.tagName === 'INPUT' &&
      (activeEl.type === 'text' || activeEl.type === 'password');

    if (evt.type === 'keydown') {
      if (evt.keyCode in ARROW_KEY_CODE) {
        navigateOptionsPanel(optionsPanel, ARROW_KEY_CODE[evt.keyCode]);
      } else if (evt.keyCode === 13) {
        if (isTextInput && activeEl instanceof HTMLElement) {
          activeEl.dispatchEvent(new CustomEvent('snowtubeOpenKeyboard'));
        } else if (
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
