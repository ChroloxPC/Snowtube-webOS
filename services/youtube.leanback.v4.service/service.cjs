'use strict';

const crypto = require('crypto');
const http = require('http');
const https = require('https');
const os = require('os');
const tls = require('tls');
const url = require('url');
const Service = require('webos-service');

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SUPER_PROPERTIES = Buffer.from(
  JSON.stringify({
    os: 'Windows',
    browser: 'Chrome',
    device: '',
    system_locale: 'en-US',
    browser_user_agent: DESKTOP_UA,
    browser_version: '131.0.0.0',
    os_version: '10',
    referrer: '',
    referring_domain: '',
    referrer_current: '',
    referring_domain_current: '',
    release_channel: 'stable',
    client_build_number: 349508,
    client_event_source: null
  }),
  'utf8'
).toString('base64');

const service = new Service('youtube.leanback.v4.service');

function httpsRequest(targetUrl, options) {
  return new Promise((resolve, reject) => {
    const parsed = url.parse(targetUrl);
    const reqOpts = {
      hostname: parsed.hostname,
      port: parsed.port || 443,
      path: parsed.path || '/',
      method: (options && options.method) || 'GET',
      headers: (options && options.headers) || {}
    };

    const req = https.request(reqOpts, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode || 0,
          headers: res.headers || {},
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });

    req.setTimeout(15000, () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
    if (options && options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

async function fetchDiscordCookies() {
  try {
    const resp = await httpsRequest('https://discord.com/login', {
      method: 'GET',
      headers: {
        'User-Agent': DESKTOP_UA,
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    const rawCookies = resp.headers['set-cookie'];
    if (!Array.isArray(rawCookies)) return '';
    return rawCookies
      .map((line) => String(line).split(';')[0].trim())
      .filter(Boolean)
      .join('; ');
  } catch (err) {
    console.warn('[snowtube-service] Cookie prefetch skipped:', err.message);
    return '';
  }
}

async function fetchDiscordUser(token) {
  const resp = await httpsRequest('https://discord.com/api/v9/users/@me', {
    method: 'GET',
    headers: {
      Authorization: token,
      'User-Agent': DESKTOP_UA,
      'X-Super-Properties': SUPER_PROPERTIES,
      Origin: 'https://discord.com',
      Referer: 'https://discord.com/channels/@me'
    }
  });

  if (resp.statusCode < 200 || resp.statusCode >= 300) {
    throw new Error('Discord rejected token (HTTP ' + resp.statusCode + ')');
  }

  const data = JSON.parse(resp.body);
  return {
    id: data.id,
    username: data.username,
    globalName: data.global_name || null,
    avatar: data.avatar || null,
    discriminator: data.discriminator || '0'
  };
}

function parseScannedUserPayload(payload) {
  const parts = String(payload || '').split(':');
  if (parts.length < 4) return null;
  const discriminator = parts[0] || '0';
  const id = parts[1] || '';
  const username = parts.slice(3).join(':');
  return { id, username, discriminator };
}

function encodeWsFrame(opcode, payloadBuf) {
  const mask = crypto.randomBytes(4);
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }

  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) {
    masked[i] = payloadBuf[i] ^ mask[i % 4];
  }
  return Buffer.concat([header, mask, masked]);
}

function connectRemoteAuthWs(cookies, handlers) {
  let closed = false;
  let upgraded = false;
  let recvBuf = Buffer.alloc(0);

  const socket = tls.connect(
    443,
    'remote-auth-gateway.discord.gg',
    { servername: 'remote-auth-gateway.discord.gg' },
    () => {
      const wsKey = crypto.randomBytes(16).toString('base64');
      const reqLines = [
        'GET /?v=2 HTTP/1.1',
        'Host: remote-auth-gateway.discord.gg',
        'Upgrade: websocket',
        'Connection: Upgrade',
        'Sec-WebSocket-Key: ' + wsKey,
        'Sec-WebSocket-Version: 13',
        'Origin: https://discord.com',
        'User-Agent: ' + DESKTOP_UA,
        'Accept-Language: en-US,en;q=0.9'
      ];
      if (cookies) {
        reqLines.push('Cookie: ' + cookies);
      }
      reqLines.push('', '');
      socket.write(reqLines.join('\r\n'));
    }
  );

  function closeNow() {
    if (closed) return;
    closed = true;
    try {
      socket.end(encodeWsFrame(0x08, Buffer.alloc(0)));
    } catch (err) {
      void err;
    }
    try {
      socket.destroy();
    } catch (err) {
      void err;
    }
  }

  function sendJson(obj) {
    if (closed || !upgraded) return;
    socket.write(encodeWsFrame(0x01, Buffer.from(JSON.stringify(obj), 'utf8')));
  }

  socket.on('data', (chunk) => {
    if (closed) return;
    recvBuf = Buffer.concat([recvBuf, chunk]);

    if (!upgraded) {
      const idx = recvBuf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      const head = recvBuf.slice(0, idx).toString('utf8');
      const statusLine = head.split('\r\n')[0] || '';
      if (statusLine.indexOf('101') === -1) {
        closeNow();
        handlers.onError(new Error('Gateway handshake failed: ' + statusLine));
        return;
      }
      recvBuf = recvBuf.slice(idx + 4);
      upgraded = true;
    }

    while (recvBuf.length >= 2) {
      const b0 = recvBuf[0];
      const b1 = recvBuf[1];
      const opcode = b0 & 0x0f;
      const isMasked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (recvBuf.length < 4) break;
        payloadLen = recvBuf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (recvBuf.length < 10) break;
        const hi = recvBuf.readUInt32BE(2);
        const lo = recvBuf.readUInt32BE(6);
        payloadLen = hi * 4294967296 + lo;
        offset = 10;
      }

      const totalNeeded = offset + (isMasked ? 4 : 0) + payloadLen;
      if (recvBuf.length < totalNeeded) break;

      let maskKey = null;
      if (isMasked) {
        maskKey = recvBuf.slice(offset, offset + 4);
        offset += 4;
      }

      const payload = Buffer.from(recvBuf.slice(offset, offset + payloadLen));
      recvBuf = recvBuf.slice(offset + payloadLen);

      if (maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] = payload[i] ^ maskKey[i % 4];
        }
      }

      if (opcode === 0x09) {
        socket.write(encodeWsFrame(0x0a, payload));
      } else if (opcode === 0x08) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
        const reason =
          payload.length > 2 ? payload.slice(2).toString('utf8') : '';
        closed = true;
        try {
          socket.destroy();
        } catch (err) {
          void err;
        }
        handlers.onClose(code, reason);
        return;
      } else if (opcode === 0x01) {
        handlers.onMessage(payload.toString('utf8'));
      }
    }
  });

  socket.on('error', (err) => {
    if (closed) return;
    closed = true;
    handlers.onError(err);
  });

  socket.on('close', () => {
    if (closed) return;
    closed = true;
    handlers.onClose(1006, '');
  });

  return { sendJson, close: closeNow };
}

function base64Url(buf) {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function generateRsaKeyPair() {
  return new Promise((resolve, reject) => {
    crypto.generateKeyPair(
      'rsa',
      {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'der' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
      },
      (err, publicKeyDer, privateKeyPem) => {
        if (err) reject(err);
        else resolve({ publicKeyDer, privateKeyPem });
      }
    );
  });
}

let activeRemoteAuth = null;

function stopActiveRemoteAuth() {
  if (!activeRemoteAuth) return;
  const cur = activeRemoteAuth;
  activeRemoteAuth = null;
  cur.cancelled = true;
  if (cur.heartbeatTimer) clearInterval(cur.heartbeatTimer);
  if (cur.refreshTimer) clearTimeout(cur.refreshTimer);
  if (cur.ws) cur.ws.close();
}

service.register(
  'remoteAuth',
  (message) => {
    stopActiveRemoteAuth();

    const state = {
      cancelled: false,
      heartbeatTimer: null,
      refreshTimer: null,
      ws: null
    };
    activeRemoteAuth = state;

    const sendState = (payload) => {
      if (state.cancelled) return;
      message.respond(
        Object.assign(
          {
            returnValue: true,
            subscribed: Boolean(message.isSubscription)
          },
          payload
        )
      );
    };

    const startSession = async () => {
      if (state.cancelled || activeRemoteAuth !== state) return;
      if (state.heartbeatTimer) {
        clearInterval(state.heartbeatTimer);
        state.heartbeatTimer = null;
      }
      if (state.refreshTimer) {
        clearTimeout(state.refreshTimer);
        state.refreshTimer = null;
      }
      if (state.ws) {
        state.ws.close();
        state.ws = null;
      }

      try {
        sendState({
          state: 'connecting',
          text: 'Preparing Desktop Discord Remote Auth session…'
        });

        const pairPromise = generateRsaKeyPair();
        const cookiesPromise = fetchDiscordCookies();
        const pair = await pairPromise;
        const cookies = await cookiesPromise;
        if (state.cancelled || activeRemoteAuth !== state) return;

        let localWs = null;
        localWs = connectRemoteAuthWs(cookies, {
          onMessage: async (raw) => {
            if (state.cancelled || state.ws !== localWs) return;
            let msg;
            try {
              msg = JSON.parse(raw);
            } catch (err) {
              void err;
              return;
            }

            try {
              if (msg.op === 'hello') {
                const hb = msg.heartbeat_interval || 41250;
                state.heartbeatTimer = setInterval(() => {
                  if (!state.cancelled && state.ws === localWs) {
                    localWs.sendJson({ op: 'heartbeat' });
                  }
                }, hb);
                localWs.sendJson({
                  op: 'init',
                  encoded_public_key: pair.publicKeyDer.toString('base64')
                });
              } else if (msg.op === 'nonce_proof' && msg.encrypted_nonce) {
                const dec = crypto.privateDecrypt(
                  {
                    key: pair.privateKeyPem,
                    padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
                    oaepHash: 'sha256'
                  },
                  Buffer.from(msg.encrypted_nonce, 'base64')
                );
                const digest = crypto.createHash('sha256').update(dec).digest();
                localWs.sendJson({
                  op: 'nonce_proof',
                  proof: base64Url(digest)
                });
              } else if (msg.op === 'pending_remote_init' && msg.fingerprint) {
                const raUrl = 'https://discord.com/ra/' + msg.fingerprint;
                sendState({
                  state: 'qr',
                  fingerprint: msg.fingerprint,
                  url: raUrl,
                  text: 'Scan inside Discord mobile app: Settings -> Scan QR Code'
                });
                state.refreshTimer = setTimeout(() => {
                  if (!state.cancelled && activeRemoteAuth === state) {
                    void startSession();
                  }
                }, 110000);
              } else if (msg.op === 'pending_ticket') {
                if (state.refreshTimer) {
                  clearTimeout(state.refreshTimer);
                  state.refreshTimer = null;
                }
                let username = '';
                if (msg.encrypted_user_payload) {
                  const dec = crypto.privateDecrypt(
                    {
                      key: pair.privateKeyPem,
                      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
                      oaepHash: 'sha256'
                    },
                    Buffer.from(msg.encrypted_user_payload, 'base64')
                  );
                  const parsed = parseScannedUserPayload(dec.toString('utf8'));
                  if (parsed && parsed.username) {
                    username = parsed.username;
                  }
                }
                sendState({
                  state: 'scanned',
                  username,
                  text: username
                    ? 'Scanned by @' +
                      username +
                      '! Tap "Yes, log me in" on your phone.'
                    : 'QR scanned! Tap "Yes, log me in" on your phone.'
                });
              } else if (msg.op === 'pending_login' && msg.ticket) {
                sendState({
                  state: 'exchanging',
                  text: 'Confirming Discord authorization…'
                });
                const loginHeaders = {
                  'Content-Type': 'application/json',
                  'User-Agent': DESKTOP_UA,
                  'X-Super-Properties': SUPER_PROPERTIES,
                  Origin: 'https://discord.com',
                  Referer: 'https://discord.com/login'
                };
                if (cookies) loginHeaders.Cookie = cookies;

                const loginResp = await httpsRequest(
                  'https://discord.com/api/v9/users/@me/remote-auth/login',
                  {
                    method: 'POST',
                    headers: loginHeaders,
                    body: JSON.stringify({ ticket: msg.ticket })
                  }
                );
                if (loginResp.statusCode < 200 || loginResp.statusCode >= 300) {
                  const isCaptcha =
                    loginResp.body && loginResp.body.indexOf('captcha') !== -1;
                  throw new Error(
                    isCaptcha
                      ? 'Discord requested a captcha check. Please switch to "Phone Wi-Fi Paste" on this screen.'
                      : 'Ticket exchange failed (HTTP ' +
                          loginResp.statusCode +
                          ')'
                  );
                }

                const parsed = JSON.parse(loginResp.body);
                if (!parsed.encrypted_token) {
                  throw new Error('Missing encrypted_token from Discord');
                }
                const token = crypto
                  .privateDecrypt(
                    {
                      key: pair.privateKeyPem,
                      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
                      oaepHash: 'sha256'
                    },
                    Buffer.from(parsed.encrypted_token, 'base64')
                  )
                  .toString('utf8');

                let user = null;
                try {
                  user = await fetchDiscordUser(token);
                } catch (err) {
                  void err;
                }

                sendState({
                  state: 'authorized',
                  token,
                  user,
                  text:
                    user && user.username
                      ? 'Authorized as @' + user.username + '!'
                      : 'Authorized!'
                });
                stopActiveRemoteAuth();
              } else if (msg.op === 'cancel') {
                sendState({
                  state: 'cancelled',
                  text: 'Cancelled on mobile device. Press Refresh to try again.'
                });
                stopActiveRemoteAuth();
              }
            } catch (err) {
              sendState({
                state: 'error',
                errorText: err && err.message ? err.message : String(err)
              });
              stopActiveRemoteAuth();
            }
          },
          onClose: (code) => {
            if (state.cancelled || state.ws !== localWs) return;
            if (code !== 1000) {
              sendState({
                state: 'error',
                errorText:
                  'Discord Remote Auth closed (' +
                  code +
                  '). Press Refresh or try Phone Wi-Fi Paste.'
              });
            }
          },
          onError: (err) => {
            if (state.cancelled || state.ws !== localWs) return;
            sendState({
              state: 'error',
              errorText:
                'Connection error: ' +
                (err && err.message ? err.message : String(err))
            });
          }
        });
        state.ws = localWs;
      } catch (err) {
        sendState({
          state: 'error',
          errorText: err && err.message ? err.message : String(err)
        });
      }
    };

    void startSession();
  },
  () => {
    stopActiveRemoteAuth();
  }
);

function getLanIpv4Address() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  const names = Object.keys(ifaces);
  for (let i = 0; i < names.length; i++) {
    const list = ifaces[names[i]] || [];
    for (let j = 0; j < list.length; j++) {
      const info = list[j];
      if (!info || info.internal || info.family !== 'IPv4') continue;
      candidates.push(info.address);
    }
  }
  const preferred = candidates.find(
    (ip) =>
      ip.indexOf('192.168.') === 0 ||
      ip.indexOf('10.') === 0 ||
      ip.indexOf('172.') === 0
  );
  return preferred || candidates[0] || '127.0.0.1';
}

function buildLanPasteHtml(pin) {
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>Snowtube TV — Discord Login</title>',
    '<style>',
    '* { box-sizing: border-box; }',
    'body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; background: linear-gradient(180deg, #071426 0%, #0f2747 100%); color: #f4f8ff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }',
    '.card { width: 100%; max-width: 440px; background: rgba(12, 27, 52, 0.96); border: 1.5px solid rgba(160, 214, 255, 0.35); border-radius: 20px; padding: 24px; box-shadow: 0 20px 50px rgba(0,0,0,0.5); }',
    'h1 { margin: 0 0 8px 0; font-size: 22px; }',
    'p { margin: 0 0 14px 0; font-size: 14px; line-height: 1.5; color: #c7e0ff; }',
    'input { width: 100%; padding: 14px 12px; border-radius: 12px; border: 1.5px solid rgba(160,214,255,0.4); background: rgba(6,14,28,0.85); color: #fff; font-size: 15px; margin-bottom: 12px; }',
    '.row { display: flex; gap: 10px; }',
    'button { flex: 1; padding: 13px 14px; border-radius: 12px; border: 0; font-size: 15px; font-weight: 700; cursor: pointer; }',
    '.primary { background: #2d7ff9; color: #fff; }',
    '.secondary { flex: 0 0 auto; background: rgba(255,255,255,0.12); color: #e2eeff; }',
    '.status { margin-top: 14px; font-size: 14px; font-weight: 600; min-height: 20px; color: #9ad8ff; }',
    '.status.err { color: #ff8e99; }',
    '.status.ok { color: #7dffb3; }',
    '</style>',
    '</head>',
    '<body>',
    '<div class="card">',
    '<h1>❄️ Snowtube TV Discord Link</h1>',
    '<p>Paste your Discord token below and tap <strong>Send to TV</strong>. Sent directly over your home Wi-Fi to your LG TV (no external servers).</p>',
    '<input id="tok" type="password" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Paste Discord authorization token…">',
    '<div class="row">',
    '<button type="button" class="secondary" id="toggleBtn">Show</button>',
    '<button type="button" class="primary" id="sendBtn">Send to TV</button>',
    '</div>',
    '<div id="status" class="status"></div>',
    '</div>',
    '<script>',
    'var pin = ' + JSON.stringify(pin) + ';',
    'var tok = document.getElementById("tok");',
    'var toggleBtn = document.getElementById("toggleBtn");',
    'var sendBtn = document.getElementById("sendBtn");',
    'var statusEl = document.getElementById("status");',
    'toggleBtn.onclick = function() {',
    '  var masked = tok.type === "password";',
    '  tok.type = masked ? "text" : "password";',
    '  toggleBtn.textContent = masked ? "Hide" : "Show";',
    '};',
    'sendBtn.onclick = function() {',
    '  var val = (tok.value || "").trim().replace(/^["\x27]+|["\x27]+$/g, "");',
    '  if (!val) { statusEl.className = "status err"; statusEl.textContent = "Please paste a token first."; return; }',
    '  sendBtn.disabled = true;',
    '  statusEl.className = "status";',
    '  statusEl.textContent = "Verifying with Discord & sending to TV…";',
    '  fetch("/submit?k=" + encodeURIComponent(pin), {',
    '    method: "POST",',
    '    headers: { "Content-Type": "application/json" },',
    '    body: JSON.stringify({ token: val })',
    '  }).then(function(r) {',
    '    return r.json().then(function(d) { return { ok: r.ok, d: d }; });',
    '  }).then(function(res) {',
    '    if (!res.ok || !res.d.ok) throw new Error((res.d && res.d.error) || "Failed");',
    '    statusEl.className = "status ok";',
    '    statusEl.textContent = "Connected @" + ((res.d.user && res.d.user.username) || "Discord") + "! Check your TV.";',
    '  }).catch(function(err) {',
    '    sendBtn.disabled = false;',
    '    statusEl.className = "status err";',
    '    statusEl.textContent = err.message || String(err);',
    '  });',
    '};',
    '</script>',
    '</body>',
    '</html>'
  ].join('\n');
}

let activeLanPaste = null;

function stopActiveLanPaste() {
  if (!activeLanPaste) return;
  const cur = activeLanPaste;
  activeLanPaste = null;
  cur.cancelled = true;
  if (cur.idleTimer) clearTimeout(cur.idleTimer);
  if (cur.server) {
    try {
      cur.server.close();
    } catch (err) {
      void err;
    }
  }
}

service.register(
  'lanPaste',
  (message) => {
    stopActiveLanPaste();

    const pin = crypto.randomBytes(8).toString('hex');
    const state = {
      cancelled: false,
      idleTimer: null,
      server: null
    };
    activeLanPaste = state;

    const sendState = (payload) => {
      if (state.cancelled) return;
      message.respond(
        Object.assign(
          {
            returnValue: true,
            subscribed: Boolean(message.isSubscription)
          },
          payload
        )
      );
    };

    const server = http.createServer((req, res) => {
      const parsed = url.parse(req.url || '/', true);
      const reqPin = parsed.query && parsed.query.k;
      if (reqPin !== pin) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Invalid or expired session link. Scan the latest QR on TV.');
        return;
      }

      if (req.method === 'GET' && parsed.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(buildLanPasteHtml(pin));
        return;
      }

      if (req.method === 'POST' && parsed.pathname === '/submit') {
        const chunks = [];
        let total = 0;
        req.on('data', (chunk) => {
          total += chunk.length;
          if (total <= 8192) chunks.push(chunk);
        });
        req.on('end', async () => {
          try {
            const body = JSON.parse(
              Buffer.concat(chunks).toString('utf8') || '{}'
            );
            const cleanToken = String(body.token || '')
              .trim()
              .replace(/^["']+|["']+$/g, '');
            if (!cleanToken) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: false, error: 'Empty token' }));
              return;
            }
            const user = await fetchDiscordUser(cleanToken);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, user }));
            sendState({
              state: 'authorized',
              token: cleanToken,
              user,
              text: 'Authorized as @' + user.username + ' via Phone Wi-Fi!'
            });
            setTimeout(stopActiveLanPaste, 800);
          } catch (err) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                ok: false,
                error: err && err.message ? err.message : String(err)
              })
            );
          }
        });
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    state.server = server;
    state.idleTimer = setTimeout(() => {
      sendState({
        state: 'error',
        errorText: 'Phone Wi-Fi session timed out. Press Refresh to reopen.'
      });
      stopActiveLanPaste();
    }, 300000);

    server.on('error', (err) => {
      sendState({
        state: 'error',
        errorText:
          'LAN server error: ' +
          (err && err.message ? err.message : String(err))
      });
      stopActiveLanPaste();
    });

    server.listen(0, '0.0.0.0', () => {
      if (state.cancelled || activeLanPaste !== state) return;
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const ip = getLanIpv4Address();
      const pasteUrl = 'http://' + ip + ':' + port + '/?k=' + pin;
      sendState({
        state: 'ready',
        url: pasteUrl,
        text: 'Scan with your normal Phone Camera or open ' + pasteUrl
      });
    });
  },
  () => {
    stopActiveLanPaste();
  }
);

service.register('ping', (message) => {
  message.respond({ returnValue: true, ok: true });
});
