import { DISCORD_RA_HASH } from './discord-auth';
import { initDiscordRemoteAuthPage } from './discord-remote-auth';

if (
  window.location.hostname === 'discord.com' &&
  window.location.hash === DISCORD_RA_HASH
) {
  initDiscordRemoteAuthPage();
} else {
  void import(/* webpackMode: "eager" */ './youtube-entry');
}
