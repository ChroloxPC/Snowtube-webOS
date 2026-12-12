#!/usr/bin/env node

const crypto = require('crypto');
const fs = require('fs');

const args = process.argv.slice(2);
const outfile = args[0];
if (!outfile) {
  throw new Error('Usage: gen-manifest <outfile> [--apps-json <path>]');
}

const appsJsonIdx = args.indexOf('--apps-json');
const appsJsonOut =
  appsJsonIdx !== -1 && args[appsJsonIdx + 1] ? args[appsJsonIdx + 1] : null;

const appinfo = require('../assets/appinfo.json');
const pkgJson = require('../package.json');
const ipkfile = `${appinfo.id}_${pkgJson.version}_all.ipk`;
const ipkBuf = fs.readFileSync(ipkfile);
const ipkhash = crypto.createHash('sha256').update(ipkBuf).digest('hex');

const repoRawBase =
  'https://raw.githubusercontent.com/ChroloxPC/Snowtube-webOS/main';
const releaseBase = `https://github.com/ChroloxPC/Snowtube-webOS/releases/download/v${pkgJson.version}`;
const iconUri = `${repoRawBase}/assets/largeIcon.png`;
const sourceUrl = 'https://github.com/ChroloxPC/Snowtube-webOS';

const manifest = {
  id: appinfo.id,
  version: pkgJson.version,
  type: appinfo.type,
  title: appinfo.title,
  appDescription: pkgJson.description,
  iconUri,
  sourceUrl,
  rootRequired: false,
  ipkUrl: `${releaseBase}/${ipkfile}`,
  ipkHash: {
    sha256: ipkhash
  },
  ipkSize: ipkBuf.length
};

fs.writeFileSync(outfile, JSON.stringify(manifest, null, 2));

if (appsJsonOut) {
  const appsRepo = {
    paging: {
      page: 1,
      count: 1,
      maxPage: 1,
      itemsTotal: 1,
      prevUrl: null,
      nextUrl: null
    },
    packages: [
      {
        id: appinfo.id,
        title: appinfo.title,
        iconUri,
        manifestUrl: `${releaseBase}/${outfile}`,
        manifest,
        pool: 'main',
        category: 'streaming',
        requirements: {
          webosRelease: '>=4.0'
        },
        screenshots: [
          {
            url: `${repoRawBase}/screenshots/snowtube-live-tv.png`,
            caption: 'Snowtube Settings on LG webOS TV',
            width: 1920,
            height: 1080
          },
          {
            url: `${repoRawBase}/screenshots/snowtube-rpc-preview.png`,
            caption: 'Discord QR & PreMiD Rich Presence',
            width: 1280,
            height: 720
          }
        ],
        shortDescription:
          'Winter Christmas Ad-Free YouTube with SponsorBlock & PreMiD Discord RPC',
        fullDescriptionUrl: `${repoRawBase}/repo/description.html`
      }
    ]
  };
  fs.writeFileSync(appsJsonOut, `${JSON.stringify(appsRepo, null, 2)}\n`);
}
