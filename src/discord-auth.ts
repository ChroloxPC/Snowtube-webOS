import { CustomEventTarget, TypedCustomEvent } from './custom-event-target';

export const DISCORD_AUTH_STORAGE_KEY = 'snowtube-discord-auth';
export const DISCORD_RA_HASH = '#snowtube-discord-ra';
export const DISCORD_RA_URL = `https://discord.com/robots.txt${DISCORD_RA_HASH}`;
export const DISCORD_TRANSFER_PREFIX = 'SNOWTUBE_DISCORD_AUTH:';

export interface DiscordUserProfile {
  id: string;
  username: string;
  globalName: string | null;
  discriminator: string;
  avatar: string | null;
}

export interface StoredDiscordAuth {
  token: string;
  user: DiscordUserProfile | null;
}

interface AuthEventMap {
  authChange: CustomEvent<StoredDiscordAuth | null>;
}

class DiscordAuthBus extends CustomEventTarget<AuthEventMap> {
  emit(auth: StoredDiscordAuth | null) {
    this.dispatchEvent(new TypedCustomEvent('authChange', { detail: auth }));
  }
}

export const discordAuthEvents = new DiscordAuthBus();

export function readStoredDiscordAuth(): StoredDiscordAuth | null {
  try {
    const raw = window.localStorage.getItem(DISCORD_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDiscordAuth>;
    if (!parsed || typeof parsed.token !== 'string' || !parsed.token.trim()) {
      return null;
    }
    return {
      token: parsed.token.trim(),
      user: parsed.user ?? null
    };
  } catch (err) {
    console.warn('[discord-auth] Failed to parse stored auth:', err);
    return null;
  }
}

export function writeStoredDiscordAuth(auth: StoredDiscordAuth | null) {
  try {
    if (!auth) {
      window.localStorage.removeItem(DISCORD_AUTH_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        DISCORD_AUTH_STORAGE_KEY,
        JSON.stringify(auth)
      );
    }
  } catch (err) {
    console.warn('[discord-auth] Failed to write auth to localStorage:', err);
  }
  discordAuthEvents.emit(auth);
}

export async function fetchDiscordUser(
  token: string
): Promise<DiscordUserProfile> {
  const cleanToken = token.trim().replace(/^["']|["']$/g, '');
  if (!cleanToken) {
    throw new Error('Discord token cannot be empty.');
  }

  const resp = await fetch('https://discord.com/api/v9/users/@me', {
    method: 'GET',
    headers: {
      Authorization: cleanToken
    }
  });

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(`Discord rejected this token (HTTP ${resp.status}).`);
    }
    throw new Error(`Discord API returned HTTP ${resp.status}.`);
  }

  const data = (await resp.json()) as {
    id: string;
    username: string;
    global_name?: string | null;
    discriminator?: string;
    avatar?: string | null;
  };

  return {
    id: data.id,
    username: data.username,
    globalName: data.global_name ?? null,
    discriminator: data.discriminator ?? '0',
    avatar: data.avatar ?? null
  };
}

export async function loginWithDiscordToken(
  rawToken: string
): Promise<StoredDiscordAuth> {
  const cleanToken = rawToken.trim().replace(/^["']|["']$/g, '');
  const user = await fetchDiscordUser(cleanToken);
  const auth: StoredDiscordAuth = { token: cleanToken, user };
  writeStoredDiscordAuth(auth);
  return auth;
}

export function signOutDiscord() {
  writeStoredDiscordAuth(null);
}

export function startQrRemoteAuthFlow() {
  window.location.href = DISCORD_RA_URL;
}

export function consumeCrossOriginAuthTransfer(): StoredDiscordAuth | null {
  try {
    if (
      typeof window.name !== 'string' ||
      !window.name.startsWith(DISCORD_TRANSFER_PREFIX)
    ) {
      return null;
    }

    const payload = window.name.slice(DISCORD_TRANSFER_PREFIX.length);
    window.name = '';

    const parsed = JSON.parse(payload) as Partial<StoredDiscordAuth>;
    if (!parsed || typeof parsed.token !== 'string' || !parsed.token.trim()) {
      return null;
    }

    const auth: StoredDiscordAuth = {
      token: parsed.token.trim(),
      user: parsed.user ?? null
    };
    writeStoredDiscordAuth(auth);
    return auth;
  } catch (err) {
    console.warn('[discord-auth] Failed to consume QR auth transfer:', err);
    window.name = '';
    return null;
  }
}

export function formatDiscordDisplayName(
  user: DiscordUserProfile | null | undefined
): string {
  if (!user) return 'Discord User';
  if (user.globalName) {
    return `${user.globalName} (@${user.username})`;
  }
  if (user.discriminator && user.discriminator !== '0') {
    return `${user.username}#${user.discriminator}`;
  }
  return `@${user.username}`;
}
