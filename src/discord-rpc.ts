import { configAddChangeListener, configRead } from './config';
import { CustomEventTarget, TypedCustomEvent } from './custom-event-target';
import {
  consumeCrossOriginAuthTransfer,
  discordAuthEvents,
  fetchDiscordUser,
  formatDiscordDisplayName,
  readStoredDiscordAuth,
  signOutDiscord,
  writeStoredDiscordAuth,
  type DiscordUserProfile,
  type StoredDiscordAuth
} from './discord-auth';
import { getPlayerManager, PlayerMode, type PlayerManager } from './player_api';
import { showNotification } from './ui';

export const PREMID_YOUTUBE_APP_ID = '463097721130188830';
const DISCORD_GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';
const MIN_PRESENCE_INTERVAL_MS = 2500;
const SEEK_DRIFT_THRESHOLD_MS = 3500;

export type DiscordConnectionState =
  | 'disabled'
  | 'signed_out'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface DiscordRpcStatus {
  state: DiscordConnectionState;
  message: string;
  user: DiscordUserProfile | null;
  activitySummary: string;
}

interface RpcEventMap {
  statusChange: CustomEvent<DiscordRpcStatus>;
}

class DiscordRpcEventBus extends CustomEventTarget<RpcEventMap> {
  emit(status: DiscordRpcStatus) {
    this.dispatchEvent(
      new TypedCustomEvent('statusChange', { detail: status })
    );
  }
}

export const discordRpcEvents = new DiscordRpcEventBus();

interface ExtendedVideoData {
  video_id?: string;
  title?: string;
  author?: string;
  isLive?: boolean;
}

interface OEmbedInfo {
  title: string;
  authorName: string;
  authorUrl: string | null;
}

interface GatewayPayload {
  op: number;
  t?: string | null;
  s?: number | null;
  d?: unknown;
}

interface DiscordActivityPayload {
  name: string;
  type: number;
  application_id: string;
  details?: string;
  state?: string;
  timestamps?: {
    start?: number;
    end?: number;
  };
  assets?: {
    large_image?: string;
    large_text?: string;
    small_image?: string;
    small_text?: string;
  };
  buttons?: string[];
  metadata?: {
    button_urls: string[];
  };
}

let statusSnapshot: DiscordRpcStatus = {
  state: 'signed_out',
  message: 'Not signed in to Discord',
  user: null,
  activitySummary: 'Idle'
};

const oembedCache = new Map<string, OEmbedInfo | null>();
const oembedInFlight = new Map<string, Promise<OEmbedInfo | null>>();
const externalAssetCache = new Map<string, string | null>();
const externalAssetInFlight = new Map<string, Promise<string | null>>();

let ws: WebSocket | null = null;
let heartbeatTimer: number | null = null;
let reconnectTimer: number | null = null;
let pollTimer: number | null = null;
let lastSeq: number | null = null;
let isReady = false;
let reconnectAttempts = 0;
let currentAuth: StoredDiscordAuth | null = null;
let playerMgr: PlayerManager | null = null;
let browsingStartMs = Date.now();
let liveWatchVideoId: string | null = null;
let liveWatchStartMs = Date.now();
let lastSentAt = 0;
let lastSentSignature = '';
let lastSentStartMs: number | null = null;
let pendingFlushTimer: number | null = null;
let awaitingHeartbeatAck = false;
let initialized = false;

const MAX_METADATA_CACHE_ENTRIES = 250;

function cacheSet<K, V>(cache: Map<K, V>, key: K, value: V) {
  if (cache.size >= MAX_METADATA_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function updateStatus(partial: Partial<DiscordRpcStatus>) {
  statusSnapshot = { ...statusSnapshot, ...partial };
  discordRpcEvents.emit(statusSnapshot);
}

export function getDiscordRpcStatus(): DiscordRpcStatus {
  return statusSnapshot;
}

function clampDiscordText(text: string | undefined | null, max = 128): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

async function fetchOEmbedMetadata(
  videoId: string
): Promise<OEmbedInfo | null> {
  if (oembedCache.has(videoId)) {
    return oembedCache.get(videoId) ?? null;
  }
  const existing = oembedInFlight.get(videoId);
  if (existing) return existing;

  const task = (async () => {
    try {
      const targetUrl = encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      );
      const resp = await fetch(
        `https://www.youtube.com/oembed?url=${targetUrl}&format=json`
      );
      if (!resp.ok) {
        cacheSet(oembedCache, videoId, null);
        return null;
      }
      const data = (await resp.json()) as {
        title?: string;
        author_name?: string;
        author_url?: string;
      };
      const info: OEmbedInfo = {
        title: data.title ?? '',
        authorName: data.author_name ?? '',
        authorUrl: data.author_url ?? null
      };
      cacheSet(oembedCache, videoId, info);
      return info;
    } catch {
      oembedCache.set(videoId, null);
      return null;
    } finally {
      oembedInFlight.delete(videoId);
    }
  })();

  oembedInFlight.set(videoId, task);
  return task;
}

async function resolveExternalThumbnail(
  imageUrl: string,
  token: string
): Promise<string | null> {
  if (externalAssetCache.has(imageUrl)) {
    return externalAssetCache.get(imageUrl) ?? null;
  }
  const existing = externalAssetInFlight.get(imageUrl);
  if (existing) return existing;

  const task = (async () => {
    try {
      const resp = await fetch(
        `https://discord.com/api/v9/applications/${PREMID_YOUTUBE_APP_ID}/external-assets`,
        {
          method: 'POST',
          headers: {
            Authorization: token,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ urls: [imageUrl] })
        }
      );
      if (!resp.ok) {
        cacheSet(externalAssetCache, imageUrl, null);
        return null;
      }
      const items = (await resp.json()) as Array<{
        external_asset_path?: string;
      }>;
      const assetPath = items?.[0]?.external_asset_path;
      const resolved = assetPath ? `mp:${assetPath}` : null;
      cacheSet(externalAssetCache, imageUrl, resolved);
      return resolved;
    } catch {
      externalAssetCache.set(imageUrl, null);
      return null;
    } finally {
      externalAssetInFlight.delete(imageUrl);
    }
  })();

  externalAssetInFlight.set(imageUrl, task);
  return task;
}

function detectBrowsingContext(): { details: string; smallImage: string } {
  const hash = (window.location.hash || '').toLowerCase();
  if (hash.includes('search')) {
    return { details: 'Searching YouTube', smallImage: 'search' };
  }
  if (hash.includes('subscriptions')) {
    return { details: 'Viewing Subscriptions', smallImage: 'reading' };
  }
  if (hash.includes('library') || hash.includes('history')) {
    return { details: 'Browsing Library', smallImage: 'reading' };
  }
  if (hash.includes('gaming')) {
    return { details: 'Browsing YouTube Gaming', smallImage: 'reading' };
  }
  if (hash.includes('music')) {
    return { details: 'Browsing YouTube Music', smallImage: 'reading' };
  }
  if (hash.includes('settings')) {
    return { details: 'Configuring YouTube', smallImage: 'reading' };
  }
  return { details: 'Browsing YouTube', smallImage: 'reading' };
}

function isWatchViewOpen(): boolean {
  const watchEl = document.querySelector('ytlr-watch-default');
  if (watchEl?.getAttribute('hybridnavfocusable') === 'true') {
    return true;
  }
  const hash = (window.location.hash || '').toLowerCase();
  return hash.includes('/watch') || hash.includes('/shorts');
}

function readDomVideoMetadata(): { title: string; author: string } {
  const titleEl = document.querySelector(
    'ytlr-video-title-tray .ytLrVideoTitleTrayTitle, ytlr-player-overlay .yt-formatted-string, .ytp-title-link'
  );
  const authorEl = document.querySelector(
    'ytlr-video-owner-renderer .yt-formatted-string, ytlr-channel-metadata .yt-formatted-string'
  );
  return {
    title: titleEl?.textContent?.trim() ?? '',
    author: authorEl?.textContent?.trim() ?? ''
  };
}

async function buildPreMiDYouTubeActivity(
  token: string
): Promise<DiscordActivityPayload | null> {
  const player = playerMgr?.player;
  const videoEl = document.querySelector('video');
  const videoData = (player?.getVideoData?.() ?? {}) as ExtendedVideoData;
  const videoId = videoData.video_id || null;
  const isInlinePreview = Boolean(player?.isInline?.());
  const watchActive = Boolean(
    videoId &&
    !isInlinePreview &&
    (isWatchViewOpen() ||
      playerMgr?.playerMode === PlayerMode.SHORTS ||
      (videoEl && !videoEl.paused && videoEl.readyState >= 2))
  );

  if (!watchActive || !videoId) {
    if (!configRead('discordRpcBrowsing')) {
      return null;
    }
    const ctx = detectBrowsingContext();
    return {
      name: 'YouTube',
      type: 3,
      application_id: PREMID_YOUTUBE_APP_ID,
      details: ctx.details,
      state: 'Snowtube ❄️ • webOS TV',
      timestamps: { start: browsingStartMs },
      assets: {
        large_image: 'yt_lg',
        large_text: 'Snowtube ❄️',
        small_image: ctx.smallImage,
        small_text: 'Browsing'
      }
    };
  }

  let title = clampDiscordText(videoData.title);
  let author = clampDiscordText(videoData.author);
  let authorUrl: string | null = null;

  const cachedOembed = oembedCache.get(videoId);
  if (cachedOembed) {
    if (!title) title = clampDiscordText(cachedOembed.title);
    if (!author) author = clampDiscordText(cachedOembed.authorName);
    authorUrl = cachedOembed.authorUrl;
  } else if (!title || !author || configRead('discordRpcButtons')) {
    void fetchOEmbedMetadata(videoId).then((info) => {
      if (info) schedulePresenceSync();
    });
  }

  if (!title || !author) {
    const domMeta = readDomVideoMetadata();
    if (!title) title = clampDiscordText(domMeta.title);
    if (!author) author = clampDiscordText(domMeta.author);
  }

  const stateObj = player?.getPlayerStateObject?.();
  const isPaused = Boolean(stateObj?.isPaused ?? videoEl?.paused ?? false);
  const durationSec =
    videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
  const currentSec =
    videoEl && Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0;
  const isLive = Boolean(
    videoData.isLive ||
    (videoEl &&
      videoEl.readyState >= 1 &&
      (!Number.isFinite(videoEl.duration) || videoEl.duration === 0))
  );

  if (liveWatchVideoId !== videoId) {
    liveWatchVideoId = videoId;
    liveWatchStartMs = Date.now();
  }

  let timestamps: { start?: number; end?: number } | undefined;
  if (configRead('discordRpcTimestamps') && !isPaused) {
    if (isLive) {
      timestamps = { start: liveWatchStartMs };
    } else if (durationSec > 0) {
      const now = Date.now();
      const start = Math.floor(now - currentSec * 1000);
      const end = Math.floor(
        now + Math.max(0, durationSec - currentSec) * 1000
      );
      timestamps = { start, end };
    }
  }

  let largeImage = 'yt_lg';
  if (configRead('discordRpcThumbnail')) {
    const thumbUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const cachedThumb = externalAssetCache.get(thumbUrl);
    if (cachedThumb) {
      largeImage = cachedThumb;
    } else if (cachedThumb === undefined) {
      void resolveExternalThumbnail(thumbUrl, token).then((resolved) => {
        if (resolved) schedulePresenceSync();
      });
    }
  }

  let smallImage = isPaused ? 'pause' : 'play';
  let smallText = isPaused ? 'Paused' : 'Playing';
  if (isLive) {
    smallImage = 'live';
    smallText = isPaused ? 'Paused (Live)' : 'Live';
  }

  const activity: DiscordActivityPayload = {
    name: 'YouTube',
    type: 3,
    application_id: PREMID_YOUTUBE_APP_ID,
    details: title || 'Watching YouTube Video',
    state: author || 'YouTube',
    assets: {
      large_image: largeImage,
      large_text: title || 'YouTube on Snowtube ❄️',
      small_image: smallImage,
      small_text: smallText
    }
  };

  if (timestamps) {
    activity.timestamps = timestamps;
  }

  if (configRead('discordRpcButtons')) {
    const watchUrl =
      playerMgr?.playerMode === PlayerMode.SHORTS
        ? `https://www.youtube.com/shorts/${videoId}`
        : `https://www.youtube.com/watch?v=${videoId}`;

    if (authorUrl) {
      activity.buttons = ['Watch Video', 'View Channel'];
      activity.metadata = { button_urls: [watchUrl, authorUrl] };
    } else {
      activity.buttons = ['Watch Video'];
      activity.metadata = { button_urls: [watchUrl] };
    }
  }

  return activity;
}

function activitySignature(activity: DiscordActivityPayload | null): string {
  if (!activity) return 'null';
  return JSON.stringify({
    details: activity.details,
    state: activity.state,
    assets: activity.assets,
    buttons: activity.buttons,
    metadata: activity.metadata,
    hasTimestamps: Boolean(activity.timestamps),
    hasEnd: Boolean(activity.timestamps?.end)
  });
}

function sendGatewayPayload(payload: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendPresence(activity: DiscordActivityPayload | null) {
  if (!isReady || !ws || ws.readyState !== WebSocket.OPEN) return;

  const activities = activity ? [activity] : [];
  sendGatewayPayload({
    op: 3,
    d: {
      since: activity ? 0 : null,
      activities,
      status: 'online',
      afk: false
    }
  });

  lastSentAt = Date.now();
  lastSentSignature = activitySignature(activity);
  lastSentStartMs = activity?.timestamps?.start ?? null;

  const summary = activity
    ? `${activity.details ?? 'YouTube'}${activity.state ? ` — ${activity.state}` : ''}`
    : 'No active presence';
  updateStatus({ activitySummary: summary });
}

async function flushPresence(force = false) {
  if (pendingFlushTimer !== null) {
    clearTimeout(pendingFlushTimer);
    pendingFlushTimer = null;
  }

  if (!isReady || !currentAuth || !configRead('enableDiscordRpc')) {
    return;
  }

  const activity = await buildPreMiDYouTubeActivity(currentAuth.token);
  const sig = activitySignature(activity);
  const nextStart = activity?.timestamps?.start ?? null;
  const startDrifted =
    lastSentStartMs !== null && nextStart !== null
      ? Math.abs(nextStart - lastSentStartMs) > SEEK_DRIFT_THRESHOLD_MS
      : lastSentStartMs !== nextStart;

  if (!force && sig === lastSentSignature && !startDrifted) {
    return;
  }

  const elapsed = Date.now() - lastSentAt;
  if (!force && elapsed < MIN_PRESENCE_INTERVAL_MS) {
    pendingFlushTimer = window.setTimeout(() => {
      void flushPresence(false);
    }, MIN_PRESENCE_INTERVAL_MS - elapsed);
    return;
  }

  sendPresence(activity);
}

function schedulePresenceSync() {
  if (!isReady) return;
  if (pendingFlushTimer !== null) return;
  pendingFlushTimer = window.setTimeout(() => {
    void flushPresence(false);
  }, 350);
}

function stopTimers() {
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (pendingFlushTimer !== null) {
    clearTimeout(pendingFlushTimer);
    pendingFlushTimer = null;
  }
}

function disconnectGateway(clearPresenceFirst = false) {
  if (clearPresenceFirst && isReady) {
    try {
      sendPresence(null);
    } catch {
      // Ignore send errors while disconnecting
    }
  }
  stopTimers();
  isReady = false;
  lastSentSignature = '';
  lastSentStartMs = null;

  if (ws) {
    const oldWs = ws;
    ws = null;
    try {
      oldWs.close(1000, 'Client disconnect');
    } catch {
      // Ignore close error
    }
  }
}

function scheduleReconnect() {
  if (!currentAuth || !configRead('enableDiscordRpc')) return;
  if (reconnectTimer !== null) return;

  const delayMs = Math.min(30000, 2000 * Math.pow(2, reconnectAttempts));
  reconnectAttempts += 1;
  updateStatus({
    state: 'reconnecting',
    message: `Reconnecting in ${Math.round(delayMs / 1000)}s…`
  });

  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    connectGateway();
  }, delayMs);
}

function connectGateway() {
  disconnectGateway(false);
  lastSeq = null;
  awaitingHeartbeatAck = false;

  if (!configRead('enableDiscordRpc')) {
    updateStatus({
      state: 'disabled',
      message: 'Discord Rich Presence disabled in settings',
      activitySummary: 'Disabled'
    });
    return;
  }

  currentAuth = readStoredDiscordAuth();
  if (!currentAuth) {
    updateStatus({
      state: 'signed_out',
      message: 'Not signed in — use QR Code or Token in settings',
      user: null,
      activitySummary: 'Idle'
    });
    return;
  }

  updateStatus({
    state: 'connecting',
    message: 'Connecting to Discord Gateway…',
    user: currentAuth.user
  });

  const socket = new WebSocket(DISCORD_GATEWAY_URL);
  ws = socket;

  socket.addEventListener('message', (event) => {
    if (ws !== socket) return;

    let payload: GatewayPayload;
    try {
      payload = JSON.parse(String(event.data)) as GatewayPayload;
    } catch {
      return;
    }

    if (typeof payload.s === 'number') {
      lastSeq = payload.s;
    }

    switch (payload.op) {
      case 10: {
        // Hello
        const hello = payload.d as { heartbeat_interval?: number };
        const hbInterval = hello?.heartbeat_interval ?? 41250;

        if (heartbeatTimer !== null) clearInterval(heartbeatTimer);
        heartbeatTimer = window.setInterval(() => {
          if (awaitingHeartbeatAck) {
            // Previous heartbeat was never acknowledged: zombie connection.
            disconnectGateway(false);
            scheduleReconnect();
            return;
          }
          awaitingHeartbeatAck = true;
          sendGatewayPayload({ op: 1, d: lastSeq });
        }, hbInterval);

        sendGatewayPayload({
          op: 2,
          d: {
            token: currentAuth!.token,
            capabilities: 0,
            properties: {
              os: 'Linux',
              browser: 'Chrome',
              device: 'Snowtube webOS'
            },
            presence: {
              status: 'online',
              since: 0,
              activities: [],
              afk: false
            },
            compress: false
          }
        });
        break;
      }

      case 1: {
        // Server requested heartbeat
        sendGatewayPayload({ op: 1, d: lastSeq });
        break;
      }

      case 11: {
        // Heartbeat acknowledged
        awaitingHeartbeatAck = false;
        break;
      }

      case 7: {
        // Reconnect requested
        disconnectGateway(false);
        scheduleReconnect();
        break;
      }

      case 9: {
        // Invalid session
        disconnectGateway(false);
        scheduleReconnect();
        break;
      }

      case 0: {
        if (payload.t === 'READY') {
          const readyData = payload.d as {
            user?: {
              id: string;
              username: string;
              global_name?: string | null;
              discriminator?: string;
              avatar?: string | null;
            };
          };
          isReady = true;
          reconnectAttempts = 0;

          if (readyData?.user && currentAuth) {
            const profile: DiscordUserProfile = {
              id: readyData.user.id,
              username: readyData.user.username,
              globalName: readyData.user.global_name ?? null,
              discriminator: readyData.user.discriminator ?? '0',
              avatar: readyData.user.avatar ?? null
            };
            currentAuth = { token: currentAuth.token, user: profile };
            // Persist fresh user profile without emitting authChange loop
            window.localStorage.setItem(
              'snowtube-discord-auth',
              JSON.stringify(currentAuth)
            );
          }

          const display = formatDiscordDisplayName(currentAuth?.user);
          updateStatus({
            state: 'connected',
            message: `Connected as ${display}`,
            user: currentAuth?.user ?? null
          });
          void flushPresence(true);
        }
        break;
      }

      default:
        break;
    }
  });

  socket.addEventListener('close', (evt) => {
    if (ws !== socket) return;
    isReady = false;
    awaitingHeartbeatAck = false;
    stopTimers();
    ws = null;

    if (evt.code === 4004) {
      updateStatus({
        state: 'error',
        message: 'Discord authentication failed (token invalid/expired).'
      });
      signOutDiscord();
      showNotification(
        'Discord RPC token expired or invalid. Please sign in again.',
        4000,
        'red'
      );
      return;
    }

    if (
      evt.code === 4010 ||
      evt.code === 4011 ||
      evt.code === 4012 ||
      evt.code === 4013 ||
      evt.code === 4014
    ) {
      updateStatus({
        state: 'error',
        message: `Discord Gateway refused the connection (code ${evt.code}). Check the app version.`
      });
      return;
    }

    if (evt.code !== 1000) {
      scheduleReconnect();
    }
  });

  socket.addEventListener('error', () => {
    if (ws !== socket) return;
    updateStatus({
      state: 'error',
      message: 'Discord Gateway connection error'
    });
  });
}

export function reconnectDiscordRpc() {
  reconnectAttempts = 0;
  connectGateway();
}

async function attachPlayerHooks(attempt = 0): Promise<void> {
  if (playerMgr) return;
  try {
    const mgr = await getPlayerManager();
    playerMgr = mgr;
    mgr.addEventListener('newVideo', () => {
      liveWatchVideoId = null;
      schedulePresenceSync();
    });
    mgr.addEventListener('playbackStart', () => {
      schedulePresenceSync();
    });
    try {
      mgr.player.addEventListener('onStateChange', () => {
        schedulePresenceSync();
      });
    } catch (err) {
      console.warn('[discord-rpc] Player state hook warning:', err);
    }
  } catch (err) {
    console.warn('[discord-rpc] PlayerManager attach warning:', err);
    if (attempt < 5) {
      window.setTimeout(
        () => {
          void attachPlayerHooks(attempt + 1);
        },
        3000 * (attempt + 1)
      );
    }
  }
}

export function initDiscordRpc() {
  if (initialized) return;
  initialized = true;

  const transferred = consumeCrossOriginAuthTransfer();
  if (transferred) {
    const display = formatDiscordDisplayName(transferred.user);
    showNotification(`Discord RPC connected as ${display} ❄️`, 3500, 'green');
  } else {
    // Refresh cached user profile silently if token exists
    const stored = readStoredDiscordAuth();
    if (stored && !stored.user) {
      void fetchDiscordUser(stored.token)
        .then((user) => {
          writeStoredDiscordAuth({ token: stored.token, user });
        })
        .catch(() => {
          // Gateway connect will handle invalid tokens
        });
    }
  }

  discordAuthEvents.addEventListener('authChange', () => {
    reconnectAttempts = 0;
    connectGateway();
  });

  configAddChangeListener('enableDiscordRpc', (evt) => {
    const enabled = Boolean(
      (evt as CustomEvent<{ newValue: boolean }>).detail.newValue
    );
    if (!enabled) {
      disconnectGateway(true);
      updateStatus({
        state: 'disabled',
        message: 'Discord Rich Presence disabled in settings',
        activitySummary: 'Disabled'
      });
    } else {
      connectGateway();
    }
  });

  for (const key of [
    'discordRpcThumbnail',
    'discordRpcButtons',
    'discordRpcTimestamps',
    'discordRpcBrowsing'
  ]) {
    configAddChangeListener(key, () => {
      void flushPresence(true);
    });
  }

  window.addEventListener('hashchange', () => {
    browsingStartMs = Date.now();
    schedulePresenceSync();
  });

  if (pollTimer === null) {
    pollTimer = window.setInterval(() => {
      if (isReady) {
        void flushPresence(false);
      }
    }, 5000);
  }

  void attachPlayerHooks();
  connectGateway();
}
