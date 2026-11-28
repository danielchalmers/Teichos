# <img src="public/assets/icons/icon.svg" width="32" height="32" align="absmiddle" alt="" /> Teichos: Website Blocker

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/jgioiclbfmdjhonplpifidmmbadbadfa)](https://chromewebstore.google.com/detail/teichos-page-blocker/jgioiclbfmdjhonplpifidmmbadbadfa)
[![Privacy Policy](https://img.shields.io/badge/privacy-policy-blue.svg)](PRIVACY_POLICY.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Build Status](https://github.com/danielchalmers/Teichos/actions/workflows/ci.yml/badge.svg)](https://github.com/danielchalmers/Teichos/actions/workflows/ci.yml)

Teichos is a free, open-source website blocker for Chrome and other Chromium browsers. Block distracting sites all the time, or only during the hours that matter to you, like work, study, or sleep. No account, no tracking, no data leaves your browser.

<img width="1280" height="720" alt="Teichos hero image" src="https://github.com/user-attachments/assets/c65b4a38-cfb7-431d-b461-211dd9dcbe7f" />

## Features

- **Scheduled groups.** Sort filters into groups and give each one a schedule. Block social media during work hours, everything at bedtime, or a site around the clock.
- **Flexible filters.** Block a whole site by its domain, subdomains included, or match text anywhere in the address, an exact URL, or a regular expression. Name each filter so your list stays readable.
- **Exceptions.** Keep the pages you still need, like a specific playlist on an otherwise blocked YouTube.
- **Blocks from the popup.** Block the site you're on without opening Settings: with no end, in the group of your choice, or as a temporary block that expires on its own.
- **Snooze.** Pause all filtering for a set time when you genuinely need a break. A "zz" badge on the toolbar icon shows while it lasts.
- **A calm block page.** Give each group a message of its own to show there. See which filter caught the page, and continue anyway when you really mean to. It's a speed bump, not a brick wall.
- **Private & synced.** Settings sync through your browser profile. There's no account, no analytics, and no third-party servers ([privacy policy](PRIVACY_POLICY.md)).

## Get Teichos

**Chrome, Edge, Brave, and other Chromium browsers:**

1. Install [Teichos from the Chrome Web Store](https://chromewebstore.google.com/detail/teichos-page-blocker/jgioiclbfmdjhonplpifidmmbadbadfa). On Edge or Brave, allow extensions from the Chrome Web Store when prompted.
2. Pin the Teichos icon to your toolbar for quick access to blocking the site you're on and to snooze.
3. Set up your filters and schedules in **Settings**, which opens in a tab once Teichos is installed. To come back to it, click the gear in the popup.

**Build from source:**

```sh
git clone https://github.com/danielchalmers/Teichos.git
cd Teichos
npm install
npm run build
```

Then load the unpacked extension: open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `.output/chrome-mv3`.

To work on Teichos, `npm run dev` opens Chrome with it loaded and reloads it after each save.

## Quick start

To block the site you're on, click the Teichos icon, then **+**. Pick how long, or **No end**, and click **Block**.

For schedules, exceptions and other kinds of filter:

1. Open **Settings** (the gear in the popup) and pick a group: the default **24/7 (Always Active)** group blocks around the clock, or click **New group** to create one like "Work Hours" with its own days and times.
2. Click **New filter** in that group and enter a site, like `reddit.com`. That blocks the whole site, including `old.reddit.com`, without touching other sites that happen to mention it.
3. Browse as usual. Matching pages are blocked as soon as you open them.

## Related

[Dayboard](https://github.com/danielchalmers/Dayboard) replaces the new tab page with a board of small widgets: clocks, countdowns, notes, todos, and habits.
