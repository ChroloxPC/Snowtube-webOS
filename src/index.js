import './boot-splash.css';
import { extractLaunchParams, handleLaunch } from './utils';

function buildBootSplash() {
  const root = document.getElementById('snowtube-boot-root');
  if (!root) return null;

  const splash = document.createElement('div');
  splash.className = 'snowtube-boot';

  const aurora = document.createElement('div');
  aurora.className = 'snowtube-boot-aurora';
  splash.appendChild(aurora);

  const stars = document.createElement('div');
  stars.className = 'snowtube-boot-stars';
  for (let i = 0; i < 14; i++) {
    const star = document.createElement('span');
    star.className = 'snowtube-boot-star';
    star.style.left = `${(i * 7.1 + 2) % 98}%`;
    star.style.top = `${(i * 5.3 + 6) % 46}%`;
    star.style.animationDelay = `-${(i * 0.6) % 4}s`;
    star.style.animationDuration = `${1.8 + (i % 4) * 0.6}s`;
    stars.appendChild(star);
  }
  splash.appendChild(stars);

  const lights = document.createElement('div');
  lights.className = 'snowtube-boot-lights';
  for (let i = 0; i < 16; i++) {
    const bulb = document.createElement('span');
    bulb.className = 'snowtube-boot-bulb';
    lights.appendChild(bulb);
  }
  splash.appendChild(lights);

  const snow = document.createElement('div');
  snow.className = 'snowtube-boot-snow';
  for (let i = 0; i < 28; i++) {
    const flake = document.createElement('span');
    flake.className = 'snowtube-boot-flake';
    const size = 3 + (i % 5) * 1.5;
    flake.style.width = `${size}px`;
    flake.style.height = `${size}px`;
    flake.style.left = `${(i * 3.7) % 100}%`;
    flake.style.opacity = `${0.35 + (i % 4) * 0.15}`;
    flake.style.animationDuration = `${3.2 + (i % 5) * 0.8}s`;
    flake.style.animationDelay = `-${(i * 0.45) % 4}s`;
    snow.appendChild(flake);
  }
  splash.appendChild(snow);

  const center = document.createElement('div');
  center.className = 'snowtube-boot-center';

  const ornament = document.createElement('div');
  ornament.className = 'snowtube-boot-ornament';
  ornament.innerHTML =
    '<svg class="snowtube-boot-flake-svg" viewBox="-60 -60 120 120" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round">' +
    '<line x1="0" y1="-44" x2="0" y2="44"/>' +
    '<line x1="-38" y1="-22" x2="38" y2="22"/>' +
    '<line x1="-38" y1="22" x2="38" y2="-22"/>' +
    '<g stroke-width="5">' +
    '<line x1="0" y1="-28" x2="-11" y2="-39"/><line x1="0" y1="-28" x2="11" y2="-39"/>' +
    '<line x1="0" y1="28" x2="-11" y2="39"/><line x1="0" y1="28" x2="11" y2="39"/>' +
    '<line x1="-24" y1="-14" x2="-36" y2="-8"/><line x1="-24" y1="-14" x2="-30" y2="-27"/>' +
    '<line x1="24" y1="14" x2="36" y2="8"/><line x1="24" y1="14" x2="30" y2="27"/>' +
    '<line x1="-24" y1="14" x2="-36" y2="8"/><line x1="-24" y1="14" x2="-30" y2="27"/>' +
    '<line x1="24" y1="-14" x2="36" y2="-8"/><line x1="24" y1="-14" x2="30" y2="-27"/>' +
    '</g></svg>';
  center.appendChild(ornament);

  const title = document.createElement('div');
  title.className = 'snowtube-boot-title';
  title.textContent = 'Snowtube ❄️';
  center.appendChild(title);

  const subtitle = document.createElement('div');
  subtitle.className = 'snowtube-boot-subtitle';
  subtitle.textContent = 'Winter Edition • PreMiD RPC';
  center.appendChild(subtitle);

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
    }, 240);
  }, 950);
}

main();
