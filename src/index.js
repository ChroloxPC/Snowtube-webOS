import './boot-splash.css';
import { extractLaunchParams, handleLaunch } from './utils';

function buildBootSplash() {
  const root = document.getElementById('snowtube-boot-root');
  if (!root) return null;

  const splash = document.createElement('div');
  splash.className = 'snowtube-boot';

  const bg = document.createElement('img');
  bg.className = 'snowtube-boot-bg';
  bg.src = 'splashBackground-v1.jpg';
  bg.alt = '';
  splash.appendChild(bg);

  const vignette = document.createElement('div');
  vignette.className = 'snowtube-boot-vignette';
  splash.appendChild(vignette);

  const aurora = document.createElement('div');
  aurora.className = 'snowtube-boot-aurora';
  splash.appendChild(aurora);

  const stars = document.createElement('div');
  stars.className = 'snowtube-boot-stars';
  for (let i = 0; i < 10; i++) {
    const star = document.createElement('span');
    star.className = 'snowtube-boot-star';
    star.style.left = `${(i * 9.7 + 2) % 98}%`;
    star.style.top = `${(i * 5.3 + 6) % 46}%`;
    star.style.animationDelay = `-${(i * 0.6) % 4}s`;
    star.style.animationDuration = `${1.8 + (i % 4) * 0.6}s`;
    stars.appendChild(star);
  }
  splash.appendChild(stars);

  const lights = document.createElement('div');
  lights.className = 'snowtube-boot-lights';
  for (let i = 0; i < 12; i++) {
    const bulb = document.createElement('span');
    bulb.className = 'snowtube-boot-bulb';
    lights.appendChild(bulb);
  }
  splash.appendChild(lights);

  const snow = document.createElement('div');
  snow.className = 'snowtube-boot-snow';
  for (let i = 0; i < 16; i++) {
    const flake = document.createElement('span');
    flake.className = 'snowtube-boot-flake';
    const size = 3 + (i % 5) * 1.5;
    flake.style.width = `${size}px`;
    flake.style.height = `${size}px`;
    flake.style.left = `${(i * 6.2) % 100}%`;
    flake.style.opacity = `${0.35 + (i % 4) * 0.15}`;
    flake.style.animationDuration = `${3.2 + (i % 5) * 0.8}s`;
    flake.style.animationDelay = `-${(i * 0.45) % 4}s`;
    snow.appendChild(flake);
  }
  splash.appendChild(snow);

  const center = document.createElement('div');
  center.className = 'snowtube-boot-dock';

  const badge = document.createElement('div');
  badge.className = 'snowtube-boot-badge';

  const logoImg = document.createElement('img');
  logoImg.className = 'snowtube-boot-logo';
  logoImg.src = 'extraLargeIcon.png';
  logoImg.alt = 'Snowtube Logo';
  badge.appendChild(logoImg);

  const textWrap = document.createElement('div');
  textWrap.className = 'snowtube-boot-copy';

  const title = document.createElement('div');
  title.className = 'snowtube-boot-title';
  title.textContent = 'Snowtube ❄️';
  textWrap.appendChild(title);

  const subtitle = document.createElement('div');
  subtitle.className = 'snowtube-boot-subtitle';
  subtitle.textContent = 'Winter Edition • PreMiD RPC';
  textWrap.appendChild(subtitle);

  badge.appendChild(textWrap);
  center.appendChild(badge);

  const bar = document.createElement('div');
  bar.className = 'snowtube-boot-bar';
  const fill = document.createElement('div');
  fill.className = 'snowtube-boot-bar-fill';
  bar.appendChild(fill);
  center.appendChild(bar);

  splash.appendChild(center);
  root.appendChild(splash);
  return splash;
}

function main() {
  const params = extractLaunchParams();
  const hasDeepLink = Boolean(params?.target || params?.contentTarget);

  if (hasDeepLink) {
    handleLaunch(params);
    return;
  }

  const splash = buildBootSplash();
  setTimeout(() => {
    if (splash) {
      splash.classList.add('is-exiting');
    }
    setTimeout(() => {
      handleLaunch(params);
    }, 160);
  }, 450);
}

main();
