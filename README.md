# <img src="public/assets/icons/icon.svg" width="32" height="32" align="absmiddle" alt="" /> Teichos: Website Blocker

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/jgioiclbfmdjhonplpifidmmbadbadfa)](https://chromewebstore.google.com/detail/teichos-page-blocker/jgioiclbfmdjhonplpifidmmbadbadfa)
[![Privacy Policy](https://img.shields.io/badge/privacy-policy-blue.svg)](PRIVACY_POLICY.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Build Status](https://github.com/danielchalmers/Teichos/actions/workflows/ci.yml/badge.svg)](https://github.com/danielchalmers/Teichos/actions/workflows/ci.yml)

Teichos is a free, open-source website blocker for Chrome and other Chromium browsers. Block distracting sites all the time, or only during the hours that matter to you, like work, study, or sleep. No account, no tracking, no data leaves your browser.

<img width="1280" height="720" alt="Teichos hero image" src="https://github.com/user-attachments/assets/c65b4a38-cfb7-431d-b461-211dd9dcbe7f" />

## ✨ Features

- Group filters under their own schedules, such as blocking social media during work hours, distracting sites at bedtime, or a domain 24/7.
- Match domains with plain text, exact URLs, or regular expressions, with optional labels to keep your list readable.
- Add exceptions for pages you still need, like a specific YouTube playlist on an otherwise blocked domain.
- Set temporary, auto-expiring blocks right from the toolbar popup.
- Snooze all filtering for a set time when you need a break.
- The block page shows which filter matched and lets you continue anyway when you mean to.
- Settings sync through your browser profile, with no account, analytics, or third-party servers ([privacy policy](PRIVACY_POLICY.md)).

## 📦 Get Teichos

1. Install [from the Chrome Web Store](https://chromewebstore.google.com/detail/teichos-website-blocker/jgioiclbfmdjhonplpifidmmbadbadfa). On Edge or Brave, allow extensions from the Chrome Web Store when prompted.
2. Pin the Teichos icon to your toolbar for quick access to temporary blocks and snooze.
3. Right-click the icon and choose **Options** to set up your filters and schedules.

## 🚀 Quick start

1. Open **Options** and click **New Filter**.
2. Enter a URL pattern. Typing `reddit` is enough to block the whole site.
3. Pick a group: **Always Active** blocks it 24/7, or create a group like "Work Hours" with its own days and times.
4. Browse as usual. Matching pages are blocked before they load.

## 🛠️ Development

Teichos is built with [WXT](https://wxt.dev) and TypeScript as a Manifest V3 extension, and tested with Vitest and Playwright.

**Build from source:**

```sh
git clone https://github.com/danielchalmers/Teichos.git
cd Teichos
npm install
npm run build
```

Then load the unpacked extension: open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `.output/chrome-mv3`.
