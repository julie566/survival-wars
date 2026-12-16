<p align="center">
  <img src="docs/readme/hero.png" alt="survival wars: a calm line-art dog sitting on a chair. i'm fine, the job market is not" width="720">
</p>

<h1 align="center">survival wars</h1>

<p align="center">
  telegram bot and mini app that finds remote product design jobs open to people in georgia
</p>

<p align="center">
  <img alt="telegram bot and mini app" src="https://img.shields.io/badge/telegram-bot%20%2B%20mini%20app-26A5E4?style=flat-square&logo=telegram&logoColor=white">
  <img alt="supabase" src="https://img.shields.io/badge/supabase-postgres%20%2B%20edge%20functions-3ECF8E?style=flat-square&logo=supabase&logoColor=white">
  <img alt="typescript" src="https://img.shields.io/badge/typescript-deno%20%2B%20preact-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="wcag aa" src="https://img.shields.io/badge/wcag-aa-0e1014?style=flat-square">
</p>

---

## why

"remote" often means "remote, if you live in the us", one job shows up on five sites, and good roles close in a day

## what it does

- **collects** jobs from 5 job boards, 55 company career pages and 11 telegram channels
- **filters** by role, by where the company hires and by my exclusion list
- **merges duplicates** into one job with every source
- **ranks** b2b saas, fintech and data-heavy products higher
- **alerts** right away with when the job was posted, quiet 23:00 to 09:00, the night's jobs come as one list
- **keeps the feed fresh:** jobs older than 4 days leave, saved and applied stay
- **builds search links** for linkedin and google

<p align="center">
  <img src="docs/readme/screens.png" alt="three screens of the mini app: the jobs feed, the search link builder and settings" width="900">
</p>

## the mini app

| screen | what's on it |
|---|---|
| **jobs** | new, saved, applied. strong match on top, unclear location under "check location", undo for every action |
| **links** | linkedin or google, roles, last hour, day or week, the exact query |
| **settings** | alerts, pause, roles, excluded words, companies, telegram channels |

## how it works

```mermaid
flowchart LR
  subgraph sources
    A[job boards<br>remotive, remote ok,<br>himalayas, wwr, jobicy]
    B[career pages<br>greenhouse, lever, ashby]
    C[public telegram channels<br>t.me/s web preview]
  end
  A & B & C --> D[collect<br>on a schedule]
  D --> E[filter, score,<br>merge duplicates]
  E --> F[(postgres)]
  F --> G[telegram bot<br>alerts as jobs appear]
  F --> H[mini app<br>feed and settings]
```

- **schedule:** company pages every 10 minutes, boards and channels hourly
- **first read is silent:** a new source fills the database without alerts
- **duplicates:** matched by job link, then by company and role
- **location:** the job's own "who can apply" beats a board's label, unclear ones are marked "check location"

## ground rules

- **no linkedin or google scraping:** the app only builds links
- **no userbots:** channels are read from the public web preview, no login
- **sources get credit:** every job links back, request limits respected
- **no secrets in the repo:** keys live in supabase secrets and vault
- **one user:** the bot and app answer one telegram account, every request is signed

## design

- dark only, calm colors, no emoji or mascots
- wcag aa contrast, 44 px touch targets, labeled icon buttons, visible focus
- adhd-friendly: one main action per card, plain words, a reason wherever something is held back
- inter, lowercase, no dot separators, no all caps
- telegram safe areas and back button

## stack

| part | tech |
|---|---|
| database and schedule | supabase postgres, `pg_cron`, `pg_net`, vault |
| collectors, bot, api | supabase edge functions, typescript on deno |
| mini app | preact and vite on vercel |
| messaging | telegram bot api, telegram mini apps |
| tests | 185 server and 28 app tests, mostly on real saved responses |

## run your own

setup, secrets and checks are in [docs/setup.md](docs/setup.md). filters live in the app's settings

---

<p align="center">
  designed and built by <a href="https://www.linkedin.com/in/yuliya-s-uxui">yuliya s</a>, product designer in tbilisi
</p>
