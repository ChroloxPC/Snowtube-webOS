import './discord-auth-screen.css';
import {
  DISCORD_RA_URL,
  type DiscordUserProfile,
  type StoredDiscordAuth
} from './discord-auth';
import { renderQrCanvasElement } from './discord-qr';

const SERVICE_URI = 'luna://youtube.leanback.v4.service';

interface PalmServiceBridgeInstance {
  onservicecallback: ((raw: string) => void) | null;
  call: (uri: string, payload: string) => void;
  cancel: () => void;
}

interface PalmServiceBridgeCtor {
  new (): PalmServiceBridgeInstance;
}

interface ServiceEventPayload {
  returnValue?: boolean;
  errorText?: string;
  state?: string;
  url?: string;
  text?: string;
  username?: string;
  token?: string;
  user?: DiscordUserProfile | null;
}

export interface DiscordAuthModalOptions {
  returnFocusEl?: HTMLElement | null;
  onAuthorized: (auth: StoredDiscordAuth) => void;
}

type AuthMode = 'remoteAuth' | 'lanPaste';

function getPalmServiceBridge(): PalmServiceBridgeCtor | null {
  const win = window as unknown as {
    PalmServiceBridge?: PalmServiceBridgeCtor;
  };
  return typeof win.PalmServiceBridge === 'function'
    ? win.PalmServiceBridge
    : null;
}

let authOverlay: HTMLElement | null = null;
let authModalOpen = false;
let currentMode: AuthMode = 'remoteAuth';
let activeBridge: PalmServiceBridgeInstance | null = null;
let returnFocusTarget: HTMLElement | null = null;
let authorizedCallback: ((auth: StoredDiscordAuth) => void) | null = null;
let focusIndex = 0;

let qrBoxEl: HTMLElement | null = null;
let statusEl: HTMLElement | null = null;
let urlEl: HTMLElement | null = null;
let hintEl: HTMLElement | null = null;
let discordQrBtn: HTMLButtonElement | null = null;
let lanPasteBtn: HTMLButtonElement | null = null;
let refreshBtn: HTMLButtonElement | null = null;
let closeBtn: HTMLButtonElement | null = null;
let focusOrder: HTMLButtonElement[] = [];

function stopBridge() {
  if (activeBridge) {
    try {
      activeBridge.onservicecallback = null;
      activeBridge.cancel();
    } catch {
      // Ignore bridge cancellation errors
    }
    activeBridge = null;
  }
}

function updateModeUi(mode: AuthMode) {
  discordQrBtn?.classList.toggle('is-active', mode === 'remoteAuth');
  lanPasteBtn?.classList.toggle('is-active', mode === 'lanPaste');

  if (!urlEl || !hintEl) return;
  if (mode === 'remoteAuth') {
    urlEl.style.display = 'none';
    urlEl.textContent = '';
    hintEl.textContent =
      'Open Discord mobile app -> Profile -> Settings -> Scan QR Code. If Discord refuses the scan, switch to "Phone Wi-Fi Paste" above!';
  } else {
    hintEl.textContent =
      'Scan this QR with your normal phone camera (or open the URL above on your phone/PC on the same Wi-Fi), paste your Discord token, and tap Send to TV.';
  }
}

function startMode(mode: AuthMode) {
  currentMode = mode;
  updateModeUi(mode);
  stopBridge();

  if (!qrBoxEl || !statusEl || !urlEl) return;

  const BridgeCtor = getPalmServiceBridge();
  if (!BridgeCtor) {
    qrBoxEl.textContent = 'Bridge unavailable';
    statusEl.textContent =
      'webOS service bridge unavailable. Launching browser QR fallback…';
    window.setTimeout(() => {
      if (authModalOpen) {
        window.location.href = DISCORD_RA_URL;
      }
    }, 1000);
    return;
  }

  qrBoxEl.textContent = 'Loading QR…';
  statusEl.textContent =
    mode === 'remoteAuth'
      ? 'Starting Desktop Discord Remote Auth…'
      : 'Starting local Wi-Fi link server…';

  const bridge = new BridgeCtor();
  activeBridge = bridge;
  bridge.onservicecallback = (raw: string) => {
    if (!authModalOpen || activeBridge !== bridge) return;
    let msg: ServiceEventPayload;
    try {
      msg = JSON.parse(raw) as ServiceEventPayload;
    } catch {
      return;
    }

    if (msg.returnValue === false || msg.state === 'error') {
      if (qrBoxEl) qrBoxEl.textContent = 'Error';
      if (statusEl) {
        statusEl.textContent =
          msg.errorText || 'Service error. Try Phone Wi-Fi Paste or Refresh.';
      }
      return;
    }

    if (msg.text && statusEl) {
      statusEl.textContent = msg.text;
    }

    if ((msg.state === 'qr' || msg.state === 'ready') && msg.url && qrBoxEl) {
      qrBoxEl.replaceChildren(renderQrCanvasElement(msg.url));
      if (msg.state === 'ready' && urlEl) {
        urlEl.textContent = msg.url;
        urlEl.style.display = 'block';
      }
    } else if (msg.state === 'authorized' && msg.token) {
      const auth: StoredDiscordAuth = {
        token: msg.token.trim(),
        user: msg.user ?? null
      };
      const cb = authorizedCallback;
      stopBridge();
      cb?.(auth);
      window.setTimeout(() => {
        closeDiscordAuthModal();
      }, 650);
    } else if (msg.state === 'cancelled' && qrBoxEl) {
      qrBoxEl.textContent = 'Cancelled';
    }
  };

  bridge.call(`${SERVICE_URI}/${mode}`, JSON.stringify({ subscribe: true }));
}

function ensureAuthOverlay(): HTMLElement {
  if (authOverlay && authOverlay.isConnected) {
    return authOverlay;
  }

  const overlay = document.createElement('div');
  overlay.className = 'st-ra-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const card = document.createElement('div');
  card.className = 'st-ra-card';

  const qrBox = document.createElement('div');
  qrBox.className = 'st-ra-qr-box';
  qrBox.textContent = 'Starting service…';

  const info = document.createElement('div');
  info.className = 'st-ra-info';

  const tabs = document.createElement('div');
  tabs.className = 'st-ra-tabs';

  const dQrBtn = document.createElement('button');
  dQrBtn.type = 'button';
  dQrBtn.className = 'st-ra-btn is-active';
  dQrBtn.textContent = 'Discord App QR';
  dQrBtn.addEventListener('click', () => startMode('remoteAuth'));

  const lPasteBtn = document.createElement('button');
  lPasteBtn.type = 'button';
  lPasteBtn.className = 'st-ra-btn';
  lPasteBtn.textContent = 'Phone Wi-Fi Paste';
  lPasteBtn.addEventListener('click', () => startMode('lanPaste'));

  tabs.appendChild(dQrBtn);
  tabs.appendChild(lPasteBtn);

  const title = document.createElement('h2');
  title.className = 'st-ra-title';
  title.textContent = '❄️ Discord TV Sign In';

  const status = document.createElement('p');
  status.className = 'st-ra-status';

  const url = document.createElement('p');
  url.className = 'st-ra-url';

  const hint = document.createElement('p');
  hint.className = 'st-ra-hint';

  const actions = document.createElement('div');
  actions.className = 'st-ra-actions';

  const refBtn = document.createElement('button');
  refBtn.type = 'button';
  refBtn.className = 'st-ra-btn';
  refBtn.textContent = 'Refresh';
  refBtn.addEventListener('click', () => startMode(currentMode));

  const clsBtn = document.createElement('button');
  clsBtn.type = 'button';
  clsBtn.className = 'st-ra-btn';
  clsBtn.textContent = 'Close';
  clsBtn.addEventListener('click', () => closeDiscordAuthModal());

  actions.appendChild(refBtn);
  actions.appendChild(clsBtn);

  info.appendChild(tabs);
  info.appendChild(title);
  info.appendChild(status);
  info.appendChild(url);
  info.appendChild(hint);
  info.appendChild(actions);

  card.appendChild(qrBox);
  card.appendChild(info);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  authOverlay = overlay;
  qrBoxEl = qrBox;
  statusEl = status;
  urlEl = url;
  hintEl = hint;
  discordQrBtn = dQrBtn;
  lanPasteBtn = lPasteBtn;
  refreshBtn = refBtn;
  closeBtn = clsBtn;
  focusOrder = [dQrBtn, lPasteBtn, refBtn, clsBtn];

  return overlay;
}

export function isDiscordAuthModalOpen(): boolean {
  return authModalOpen;
}

export function closeDiscordAuthModal() {
  if (!authModalOpen) return;
  authModalOpen = false;
  stopBridge();
  authOverlay?.classList.remove('is-open');
  const target = returnFocusTarget;
  returnFocusTarget = null;
  authorizedCallback = null;
  if (target && target.isConnected) {
    target.focus();
  }
}

export function openDiscordAuthModal(options: DiscordAuthModalOptions) {
  const overlay = ensureAuthOverlay();
  returnFocusTarget =
    options.returnFocusEl ??
    (document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null);
  authorizedCallback = options.onAuthorized;
  authModalOpen = true;
  overlay.classList.add('is-open');
  focusIndex = 1;
  lanPasteBtn?.focus();
  startMode('remoteAuth');
  focusIndex = 3;
  closeBtn?.focus();
}

export function handleDiscordAuthModalKeyEvent(evt: KeyboardEvent): boolean {
  if (!authModalOpen || !authOverlay) return false;
  if (evt.type === 'keydown') {
    const code = evt.keyCode;
    if (code === 27 || code === 461 || evt.key === 'Escape') {
      closeDiscordAuthModal();
    } else if (code === 37 || code === 38) {
      focusIndex = (focusIndex - 1 + focusOrder.length) % focusOrder.length;
      focusOrder[focusIndex]?.focus();
    } else if (code === 39 || code === 40) {
      focusIndex = (focusIndex + 1) % focusOrder.length;
      focusOrder[focusIndex]?.focus();
    } else if (code === 13) {
      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLElement && authOverlay.contains(activeEl)) {
        activeEl.click();
      } else {
        focusOrder[focusIndex]?.click();
      }
    }
  }
  evt.preventDefault();
  evt.stopPropagation();
  return true;
}
