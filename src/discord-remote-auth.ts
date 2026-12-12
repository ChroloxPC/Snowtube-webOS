import qrcode from 'qrcode-generator';
import {
  DISCORD_TRANSFER_PREFIX,
  fetchDiscordUser,
  type DiscordUserProfile
} from './discord-auth';

const REMOTE_AUTH_WS_URL = 'wss://remote-auth-gateway.discord.gg/?v=2';
const YOUTUBE_TV_URL =
  'https://www.youtube.com/tv?env_forceFullAnimation=1&env_enableWebSpeech=1&env_enableVoice=1#/';

interface RemoteAuthMessage {
  op: string;
  heartbeat_interval?: number;
  encrypted_nonce?: string;
  fingerprint?: string;
  encrypted_user_payload?: string;
  ticket?: string;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function arrayBufferToBase64Url(buf: ArrayBuffer): string {
  return arrayBufferToBase64(buf)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function renderQrCanvasElement(url: string): HTMLCanvasElement {
  const qr = qrcode(0, 'L');
  qr.addData(url);
  qr.make();

  const count = qr.getModuleCount();
  const margin = 4;
  const cellSize = 11;
  const totalPx = (count + margin * 2) * cellSize;

  const canvas = document.createElement('canvas');
  canvas.width = totalPx;
  canvas.height = totalPx;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.imageRendering = 'pixelated';

  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Slightly softer white reduces OLED/LED bloom on TV cameras in dim rooms.
    ctx.fillStyle = '#f2f5f9';
    ctx.fillRect(0, 0, totalPx, totalPx);
    ctx.fillStyle = '#000000';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(
            (c + margin) * cellSize,
            (r + margin) * cellSize,
            cellSize,
            cellSize
          );
        }
      }
    }
  }

  return canvas;
}

function parseScannedUserPayload(payload: string): {
  id: string;
  username: string;
  discriminator: string;
} | null {
  // Discord format: discriminator:id:avatar_hash:username
  const parts = payload.split(':');
  if (parts.length < 4) return null;
  const [discriminator = '0', id = '', , ...rest] = parts;
  const username = rest.join(':');
  return { id, username, discriminator };
}

export function initDiscordRemoteAuthPage() {
  const boot = () => {
    mountDiscordRemoteAuthPage();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}

function mountDiscordRemoteAuthPage() {
  const returnToSnowtube = () => {
    window.location.href = YOUTUBE_TV_URL;
  };

  if (document.head) {
    document.head.replaceChildren();
  }
  if (document.body) {
    document.body.replaceChildren();
  }

  const head = document.head ?? document.createElement('head');
  const titleTag = document.createElement('title');
  titleTag.textContent = 'Snowtube ❄️ — Discord QR Sign In';
  head.appendChild(titleTag);
  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
      background: linear-gradient(180deg, #050d1c 0%, #0d2140 52%, #16355c 100%);
      color: #f4f8ff;
      font-family: 'Segoe UI', Roboto, Arial, sans-serif;
    }
    .st-ra-wrap {
      position: fixed; top: 0; right: 0; bottom: 0; left: 0; display: flex; align-items: center; justify-content: center;
      padding: 40px;
    }
    .st-ra-card {
      width: 1080px; max-width: 94vw;
      background: rgba(10, 23, 46, 0.96);
      border: 2px solid rgba(155, 210, 255, 0.35);
      border-radius: 28px;
      padding: 38px 44px;
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.65);
      display: grid;
      grid-template-columns: 470px 1fr;
      gap: 42px;
      align-items: center;
    }
    .st-ra-qr-box {
      width: 460px; height: 460px;
      background: #f2f5f9;
      border-radius: 20px;
      padding: 14px;
      display: flex; align-items: center; justify-content: center;
      color: #11223a;
      font-size: 22px;
      font-weight: 700;
      text-align: center;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
    }
    .st-ra-title {
      margin: 0 0 10px 0;
      font-size: 32px;
      font-weight: 800;
      color: #ffffff;
    }
    .st-ra-status {
      margin: 0 0 18px 0;
      font-size: 20px;
      line-height: 1.45;
      color: #bfe0ff;
    }
    .st-ra-hint {
      margin: 0 0 24px 0;
      font-size: 16px;
      line-height: 1.5;
      color: rgba(220, 236, 255, 0.78);
    }
    .st-ra-actions {
      display: flex;
      gap: 14px;
      flex-wrap: wrap;
    }
    .st-ra-btn {
      font-size: 20px;
      font-weight: 700;
      padding: 12px 24px;
      border-radius: 14px;
      border: 2px solid rgba(160, 210, 255, 0.35);
      background: rgba(25, 55, 98, 0.85);
      color: #ffffff;
      cursor: pointer;
    }
    .st-ra-btn:focus {
      outline: 4px solid #ffd76a;
      background: #1f4f8e;
    }
  `;
  head.appendChild(style);
  if (!head.parentNode) {
    document.documentElement.appendChild(head);
  }

  const body = document.body ?? document.createElement('body');
  const wrap = document.createElement('div');
  wrap.className = 'st-ra-wrap';

  const card = document.createElement('div');
  card.className = 'st-ra-card';

  const qrBox = document.createElement('div');
  qrBox.className = 'st-ra-qr-box';
  qrBox.textContent = 'Generating QR…';

  const info = document.createElement('div');
  const title = document.createElement('h1');
  title.className = 'st-ra-title';
  title.textContent = '❄️ Discord QR Login';

  const statusEl = document.createElement('p');
  statusEl.className = 'st-ra-status';
  statusEl.textContent = 'Connecting to Discord Remote Auth…';

  const hintEl = document.createElement('p');
  hintEl.className = 'st-ra-hint';
  hintEl.textContent =
    'Must use Discord Mobile App: Profile (bottom right) → Settings (⚙️) → Scan QR Code (not your phone camera app). Auto-refreshes every 110s.';

  const actions = document.createElement('div');
  actions.className = 'st-ra-actions';

  const retryBtn = document.createElement('button');
  retryBtn.className = 'st-ra-btn';
  retryBtn.textContent = 'Refresh QR';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'st-ra-btn';
  cancelBtn.textContent = 'Back to Snowtube';

  actions.appendChild(retryBtn);
  actions.appendChild(cancelBtn);
  info.appendChild(title);
  info.appendChild(statusEl);
  info.appendChild(hintEl);
  info.appendChild(actions);

  card.appendChild(qrBox);
  card.appendChild(info);
  wrap.appendChild(card);
  body.appendChild(wrap);
  if (!body.parentNode) {
    document.documentElement.appendChild(body);
  }

  let activeWs: WebSocket | null = null;
  let heartbeatTimer: number | null = null;
  let refreshTimer: number | null = null;
  let keyPair: CryptoKeyPair | null = null;
  let cancelled = false;

  const cleanup = () => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (refreshTimer !== null) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    if (activeWs) {
      try {
        activeWs.close();
      } catch {
        // Ignore close errors
      }
      activeWs = null;
    }
  };

  cancelBtn.addEventListener('click', () => {
    cancelled = true;
    cleanup();
    returnToSnowtube();
  });

  document.addEventListener('keydown', (evt) => {
    if (evt.keyCode === 27 || evt.keyCode === 461 || evt.key === 'Escape') {
      evt.preventDefault();
      cancelled = true;
      cleanup();
      returnToSnowtube();
    } else if (evt.keyCode === 37 || evt.keyCode === 38) {
      retryBtn.focus();
    } else if (evt.keyCode === 39 || evt.keyCode === 40) {
      cancelBtn.focus();
    }
  });

  const startSession = async () => {
    cleanup();
    if (!window.crypto?.subtle) {
      qrBox.textContent = 'Unavailable';
      statusEl.textContent =
        'WebCrypto RSA-OAEP is unavailable on this webOS browser. Please go back and use Token Login.';
      return;
    }

    qrBox.textContent = 'Generating QR…';
    statusEl.textContent = 'Generating 2048-bit RSA keypair…';

    try {
      keyPair = await window.crypto.subtle.generateKey(
        {
          name: 'RSA-OAEP',
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256'
        },
        true,
        ['decrypt']
      );
    } catch (err) {
      statusEl.textContent = `Crypto error: ${err instanceof Error ? err.message : String(err)}`;
      return;
    }

    statusEl.textContent = 'Connecting to Discord Remote Auth…';
    const ws = new WebSocket(REMOTE_AUTH_WS_URL);
    activeWs = ws;

    ws.addEventListener('message', async (event) => {
      if (cancelled || activeWs !== ws) return;

      let msg: RemoteAuthMessage;
      try {
        msg = JSON.parse(String(event.data)) as RemoteAuthMessage;
      } catch {
        return;
      }

      try {
        switch (msg.op) {
          case 'hello': {
            const hbMs = msg.heartbeat_interval ?? 41250;
            heartbeatTimer = window.setInterval(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ op: 'heartbeat' }));
              }
            }, hbMs);

            const spki = await window.crypto.subtle.exportKey(
              'spki',
              keyPair!.publicKey
            );
            ws.send(
              JSON.stringify({
                op: 'init',
                encoded_public_key: arrayBufferToBase64(spki)
              })
            );
            break;
          }

          case 'nonce_proof': {
            if (!msg.encrypted_nonce) break;
            const decrypted = await window.crypto.subtle.decrypt(
              { name: 'RSA-OAEP' },
              keyPair!.privateKey,
              base64ToArrayBuffer(msg.encrypted_nonce)
            );
            const digest = await window.crypto.subtle.digest(
              'SHA-256',
              decrypted
            );
            ws.send(
              JSON.stringify({
                op: 'nonce_proof',
                proof: arrayBufferToBase64Url(digest)
              })
            );
            break;
          }

          case 'pending_remote_init': {
            if (!msg.fingerprint) break;
            const raUrl = `https://discord.com/ra/${msg.fingerprint}`;
            qrBox.replaceChildren(renderQrCanvasElement(raUrl));
            statusEl.textContent =
              'Scan this QR code inside the Discord mobile app!';
            if (refreshTimer !== null) clearTimeout(refreshTimer);
            refreshTimer = window.setTimeout(() => {
              if (!cancelled && activeWs === ws) {
                void startSession();
              }
            }, 110000);
            break;
          }

          case 'pending_ticket': {
            if (refreshTimer !== null) {
              clearTimeout(refreshTimer);
              refreshTimer = null;
            }
            let scannedText = 'QR scanned!';
            if (msg.encrypted_user_payload) {
              const dec = await window.crypto.subtle.decrypt(
                { name: 'RSA-OAEP' },
                keyPair!.privateKey,
                base64ToArrayBuffer(msg.encrypted_user_payload)
              );
              const decoded = new TextDecoder().decode(dec);
              const parsed = parseScannedUserPayload(decoded);
              if (parsed?.username) {
                scannedText = `Scanned by @${parsed.username}!`;
              }
            }
            statusEl.textContent = `${scannedText} Tap "Yes, log me in" on your phone.`;
            break;
          }

          case 'pending_login': {
            if (!msg.ticket) break;
            statusEl.textContent = 'Exchanging login ticket…';
            const resp = await fetch(
              'https://discord.com/api/v9/users/@me/remote-auth/login',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ticket: msg.ticket })
              }
            );
            if (!resp.ok) {
              throw new Error(`Ticket exchange failed (HTTP ${resp.status})`);
            }
            const data = (await resp.json()) as { encrypted_token?: string };
            if (!data.encrypted_token) {
              throw new Error('Missing encrypted_token in response');
            }

            const tokenBuf = await window.crypto.subtle.decrypt(
              { name: 'RSA-OAEP' },
              keyPair!.privateKey,
              base64ToArrayBuffer(data.encrypted_token)
            );
            const token = new TextDecoder().decode(tokenBuf);

            let user: DiscordUserProfile | null = null;
            try {
              user = await fetchDiscordUser(token);
            } catch {
              user = null;
            }

            window.name = `${DISCORD_TRANSFER_PREFIX}${JSON.stringify({
              token,
              user
            })}`;
            statusEl.textContent = user
              ? `Authorized as @${user.username}! Returning to Snowtube…`
              : 'Authorized! Returning to Snowtube…';
            cleanup();
            window.setTimeout(returnToSnowtube, 500);
            break;
          }

          case 'cancel': {
            statusEl.textContent =
              'Login cancelled on mobile device. Press Refresh QR to try again.';
            qrBox.textContent = 'Cancelled';
            cleanup();
            break;
          }

          default:
            break;
        }
      } catch (err) {
        statusEl.textContent = `QR Login error: ${err instanceof Error ? err.message : String(err)}`;
        cleanup();
      }
    });

    ws.addEventListener('close', (evt) => {
      if (cancelled || activeWs !== ws) return;
      if (evt.code !== 1000 && evt.code !== 1005) {
        statusEl.textContent = `Remote Auth closed (${evt.code}). Press Refresh QR to retry.`;
      }
    });

    ws.addEventListener('error', () => {
      if (cancelled || activeWs !== ws) return;
      statusEl.textContent =
        'Could not connect to Discord Remote Auth. Check internet or try Token Login.';
    });
  };

  retryBtn.addEventListener('click', () => {
    void startSession();
  });

  cancelBtn.focus();
  void startSession();
}
