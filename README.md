<div align="center">

<img src="./assets/icon-512.png" alt="Snowtube App Icon" width="144" height="144" />

# ❄️ Snowtube for LG webOS

**Winter Christmas Ad-Free YouTube for LG webOS TVs with Standalone PreMiD Discord Rich Presence**

_Ad-Free Playback • SponsorBlock • Festive Winter UI & Animations • Standalone Discord QR & Phone Wi-Fi Paste RPC_

<p>
  <a href="https://github.com/ChroloxPC/Snowtube-webOS/releases">
    <img src="https://img.shields.io/github/v/release/ChroloxPC/Snowtube-webOS?style=for-the-badge&color=d8232a&logo=github" alt="Latest Release" />
  </a>
  <a href="https://github.com/ChroloxPC/Snowtube-webOS/actions/workflows/main.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/ChroloxPC/Snowtube-webOS/main.yml?style=for-the-badge&label=Build&logo=githubactions&logoColor=white" alt="Build Status" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-23A55A?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/Platform-LG%20webOS%20TV-0f2747?style=for-the-badge&logo=lg&logoColor=white" alt="LG webOS TV" />
  <img src="https://img.shields.io/badge/Discord%20RPC-PreMiD%20YouTube-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="PreMiD Discord RPC" />
</p>

</div>

---

## 📸 Visual Preview

<p align="center">
  <img src="./screenshots/snowtube-live-tv.png" alt="Snowtube Running Live on LG webOS TV" width="88%" />
</p>

<p align="center">
  <img src="./assets/splashBackground-v1.jpg" alt="Snowtube Winter Christmas Splash Screen" width="88%" />
</p>

|                     Snowtube Settings (`[GREEN]` Button)                     |                       Discord QR Login & PreMiD Rich Presence                        |
| :--------------------------------------------------------------------------: | :----------------------------------------------------------------------------------: |
| ![Snowtube Settings UI Preview](./screenshots/snowtube-settings-preview.png) | ![Discord QR & PreMiD Rich Presence Preview](./screenshots/snowtube-rpc-preview.png) |

---

## ✨ Features

### 🎄 Winter Christmas Theme & Animations

- **Custom Identity & Icons**: Rebranded as **Snowtube ❄️** (`youtube.leanback.v4`) with custom Winter Christmas launcher icons, recents card, and deep midnight-navy tile styling.
- **Animated Boot Opening Sequence**: Midnight aurora sky, twinkling starfield, fairy lights, falling snow, and a spinning snowflake ornament on startup (automatically skipped on voice/deep-link launches).
- **In-App Festive Motion**: Frost-glass opening reveal, animated aurora bands, falling snowfall, twinkling holiday lights garland, shooting star, Santa sleigh flyover, and a candy-cane trimmed settings menu.
- **Smart Playback Focus**: Automatically fades out and pauses ambient snow/lights during fullscreen video playback so your screen stays distraction-free (configurable in settings).

### 🎮 Standalone PreMiD YouTube Discord Rich Presence

- **Runs Natively on TV**: Connects directly from your LG TV to Discord Gateway (`wss://gateway.discord.gg/?v=10`) with **no PC or PreMiD desktop bridge required**.
- **Authentic PreMiD Integration**: Uses PreMiD's YouTube Discord application (`463097721130188830`) with `Watching YouTube` status, video title & channel name, synced progress timestamps, video thumbnail artwork (`external-assets`), Snowtube app icon while browsing, `Watch Video` / `View Channel` buttons, and browsing status.
- **Two Easy Authorization Methods Built Into Settings (Powered by Bundled webOS Service)**:
  - **Discord App QR (Remote Auth v2)**: Ephemeral 2048-bit RSA-OAEP handshake over a Desktop session right from your TV — scan with the Discord mobile app and approve.
  - **Phone Wi-Fi Paste (Local LAN QR)**: Starts a private PIN-protected Wi-Fi page right on your TV (`http://<tv-ip>:<port>/?k=<pin>`) — scan with your regular phone camera and send your Discord token straight to the TV over local Wi-Fi.

### 🛡️ Ad-Free YouTube & TV Enhancements

- **Ad Blocking & SponsorBlock**: Strips home/search/video ads and skips sponsor, intro, outro, interaction, self-promo, music off-topic, and preview segments (`sponsor.ajay.app`).
- **TV Controls & Quality**: Force max resolution playback, upgrade thumbnails, remove Shorts, remove end screens, hide YouTube logo, bypass account picker, on-screen clock, and **Audio-Only Mode** (`[BLUE]` button).

---

## 📋 Requirements

### TV Requirements

- **LG Smart TV running webOS** (Developer Mode enabled **or** rooted with [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel)).
- **Uninstall the official YouTube app** on your TV before installing Snowtube (Snowtube uses app ID `youtube.leanback.v4`).
- **Optional (for Discord RPC)**: A Discord account (authorize via QR scan or Phone Wi-Fi Paste inside Snowtube settings).

### Build Requirements (if building from source / CLI deployment)

- **Node.js** `>= 22`
- **pnpm** (`10.x` or later via `corepack enable`)
- **Git**

---

## 📦 Installation Guide

### Method 1: Homebrew Channel Store (On-TV Custom Repository)

1. Uninstall the official YouTube app from your LG TV.
2. Open **Homebrew Channel** on your TV → go to **Settings** (⚙️) → **Repositories** → **Add repository**.
3. Enter this repository URL and save:
   ```text
   https://raw.githubusercontent.com/ChroloxPC/Snowtube-webOS/main/apps.json
   ```
4. Return to the app list and install **Snowtube ❄️** directly from the store (future releases update straight from Homebrew Channel).

---

### Method 2: Quick Install (Prebuilt `.ipk` via Dev Manager)

1. Download the latest `youtube.leanback.v4_*_all.ipk` from the [**Releases**](https://github.com/ChroloxPC/Snowtube-webOS/releases) page.
2. Uninstall the official YouTube app from your LG TV.
3. Install [**webOS Dev Manager**](https://github.com/webosbrew/dev-manager-desktop) on Windows, macOS, or Linux.
4. Connect to your TV (Developer Mode or Rooted SSH) and click **Install** → select the downloaded `.ipk`.

---

### Method 3: Windows (`CMD` — Command Prompt)

1. **Install prerequisites** (run in `cmd`):
   ```bat
   winget install OpenJS.NodeJS.LTS
   winget install Git.Git
   ```
   Open a **new** Command Prompt window, then enable `pnpm`:
   ```bat
   corepack enable
   corepack prepare pnpm@latest --activate
   ```
2. **Clone, install dependencies, and build the `.ipk`**:
   ```bat
   git clone https://github.com/ChroloxPC/Snowtube-webOS.git
   cd Snowtube-webOS
   pnpm install
   pnpm run build
   pnpm run package
   ```
3. **Register your LG TV** (Developer Mode app open on TV, Key Server enabled):

   ```bat
   pnpm exec ares-setup-device
   ```

   - Select **add** → enter your TV IP, keep defaults, and enter the 6-character passphrase shown on the TV.
   - Verify with:

   ```bat
   pnpm exec ares-setup-device --list
   ```

4. **Install and launch Snowtube on the TV**:
   ```bat
   pnpm run deploy
   pnpm run launch
   ```

---

### Method 4: Linux (`Bash / Zsh`)

1. **Install Node.js >= 22, pnpm, and Git**:
   - **Ubuntu / Debian**:
     ```sh
     curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
     sudo apt-get install -y nodejs git
     sudo corepack enable
     ```
   - **Arch Linux**:
     ```sh
     sudo pacman -S nodejs pnpm git
     ```
2. **Clone, build, and package the `.ipk`**:
   ```sh
   git clone https://github.com/ChroloxPC/Snowtube-webOS.git
   cd Snowtube-webOS
   pnpm install
   pnpm run build
   pnpm run package
   ```
3. **Connect your TV and deploy**:
   ```sh
   pnpm exec ares-setup-device
   pnpm run deploy
   pnpm run launch
   ```

---

### Method 5: macOS (`Terminal`)

1. **Install prerequisites with Homebrew**:
   ```sh
   brew install node@22 pnpm git
   ```
2. **Clone, build, and package the `.ipk`**:
   ```sh
   git clone https://github.com/ChroloxPC/Snowtube-webOS.git
   cd Snowtube-webOS
   pnpm install
   pnpm run build
   pnpm run package
   ```
3. **Connect your TV and deploy**:
   ```sh
   pnpm exec ares-setup-device
   pnpm run deploy
   pnpm run launch
   ```

---

### Method 6: Android (`Termux`)

1. **Install packages in Termux**:
   ```sh
   pkg update && pkg upgrade -y
   pkg install -y nodejs-lts pnpm git
   ```
   _(Optional, only needed if you want to regenerate PNG icons from `art/_.svg`via`tools/render-assets.sh`: `pkg install -y librsvg python python-pillow`)\*
2. **Clone, build, and package the `.ipk`**:
   ```sh
   git clone https://github.com/ChroloxPC/Snowtube-webOS.git
   cd Snowtube-webOS
   pnpm install
   pnpm run build
   pnpm run package
   ```
3. **Connect your LG TV on the same Wi-Fi and deploy**:
   ```sh
   pnpm exec ares-setup-device
   pnpm run deploy
   pnpm run launch
   ```

---

### Rooted TV SSH Setup (Optional — All Platforms)

If your TV is rooted via **webOS Homebrew Channel** (instead of using LG Developer Mode):

1. Enable SSH in the Homebrew Channel app on your TV.
2. Generate an SSH key (`ssh-keygen -t ed25519` or `ssh-keygen -t rsa`) and append the `.pub` key to `/home/root/.ssh/authorized_keys` on the TV.
3. Add the TV to `ares-setup-device` (on Windows CMD, Linux, macOS, or Termux):
   ```sh
   pnpm exec ares-setup-device -a webos \
     -i "username=root" \
     -i "privatekey=id_ed25519" \
     -i "host=TV_IP" \
     -i "port=22"
   ```
4. Deploy and launch:
   ```sh
   pnpm run deploy && pnpm run launch
   ```

---

## 🎮 Setting Up PreMiD YouTube Discord RPC

1. Open **Snowtube ❄️** on your LG TV.
2. Press the 🟩 **Green** button on your LG remote to open **❄️ Snowtube Settings**.
3. Navigate to the **Discord RPC (PreMiD)** tab.
4. Select **Sign in with QR / Phone Wi-Fi** and choose your preferred method:
   - **Discord App QR**: Scan the displayed QR inside the Discord mobile app (**Profile → Settings → Scan QR Code**) and approve login.
   - **Phone Wi-Fi Paste**: Scan the displayed QR with your normal phone camera (or open the LAN URL shown on screen) on the same Wi-Fi, paste your token, and tap **Send to TV**.
5. Customize what appears on Discord:
   - Toggle **Enable PreMiD YouTube Discord Rich Presence**
   - Toggle **Show video thumbnail as Discord large image**
   - Toggle **Show Watch Video & View Channel buttons**
   - Toggle **Show video playback progress timestamps**
   - Toggle **Show browsing status when not watching a video**

> [!NOTE]
> Standalone Discord Gateway presence uses your Discord user session directly from the TV because LG webOS has no local Discord desktop client. Use at your own discretion regarding Discord account policies.

---

## 🕹️ Remote Control Shortcuts

| Remote Key              | Action                                                         |
| :---------------------- | :------------------------------------------------------------- |
| 🟩 **Green**            | Open / Close **❄️ Snowtube Settings**                          |
| 🟦 **Blue**             | Toggle **Audio-Only Mode**                                     |
| ◀️🔼▶️🔽 **D-Pad / OK** | Navigate settings tabs, toggles, and QR / Wi-Fi login controls |
| ↩️ **Back**             | Close settings / cancel QR login                               |

---

## 🔄 Autostart & Debugging

### Enable Autostart (Rooted TV via SSH / Telnet)

```sh
luna-send-pub -n 1 'luna://com.webos.service.eim/addDevice' '{"appId":"youtube.leanback.v4","pigImage":"","mvpdIcon":""}'
```

Disable autostart:

```sh
luna-send-pub -n 1 'luna://com.webos.service.eim/deleteDevice' '{"appId":"youtube.leanback.v4"}'
```

### Chrome DevTools Inspection

```sh
pnpm run inspect
```

---

## 🧪 Development Scripts

| Command                | Description                                                  |
| :--------------------- | :----------------------------------------------------------- |
| `pnpm run build`       | Production Webpack bundle (`dist/`)                          |
| `pnpm run build:dev`   | Development bundle with inline source maps                   |
| `pnpm run package`     | Package `dist/` into `youtube.leanback.v4_<version>_all.ipk` |
| `pnpm run lint:all`    | Run `eslint`, `tsc -b`, and `prettier --check`               |
| `pnpm run test:compat` | Verify ES5 browser compatibility via `es-check`              |

---

## 🙏 Credits & License

- Built on [**webosbrew/youtube-webos**](https://github.com/webosbrew/youtube-webos) (`GPL-3.0-only`).
- Discord Rich Presence schema & YouTube application assets compatible with [**PreMiD**](https://github.com/PreMiD/PreMiD).
- Licensed under the **MIT License** — see [LICENSE](./LICENSE).
