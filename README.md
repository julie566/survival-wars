<p align="center">
  <img src="docs/readme/hero.png" alt="survival wars: a calm line-art dog sitting on a chair. i'm fine, the job market is not" width="720">
</p>

<h1 align="center">survival wars</h1>

<p align="center">
  a telegram bot and mini app that reads remote job boards for me<br>
  and only sends product design roles i can actually apply to from georgia
</p>

<p align="center">
  <img alt="telegram bot and mini app" src="https://img.shields.io/badge/telegram-bot%20%2B%20mini%20app-26A5E4?style=flat-square&logo=telegram&logoColor=white">
  <img alt="supabase" src="https://img.shields.io/badge/supabase-postgres%20%2B%20edge%20functions-3ECF8E?style=flat-square&logo=supabase&logoColor=white">
  <img alt="typescript" src="https://img.shields.io/badge/typescript-deno%20%2B%20preact-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="wcag aa" src="https://img.shields.io/badge/wcag-aa-0e1014?style=flat-square">
</p>

---

## why

remote job boards are loud. half of the "remote" roles quietly mean "remote, if you live in the us", the same job shows up on five sites, and the good ones are gone in a day. i wanted something that does the scrolling for me, filters out what i can't apply to, and stays quiet unless it's worth my attention.

## what it does

- **collects** fresh jobs every hour from 5 remote job boards, the career pages of 30 companies, and public telegram channels
- **filters** by role, by where the company hires (open to georgia, worldwide, emea, europe), and by my own exclusion list. us-only roles that pretend to be remote are dropped
- **merges duplicates**, so one job posted on three sites shows up once, with all three sources
- **ranks** jobs higher for the work i'm best at: b2b saas, fintech, dashboards, data-heavy products
- **notifies** me about every fresh match right away, with when it was posted. it stays quiet from 23:00 to 09:00 and sends the night's jobs as one list in the morning
- **keeps the feed fresh:** jobs posted more than 4 days ago leave the feed, saved and applied ones stay
- **builds search links** for linkedin and google, so i can check them myself in one tap

<p align="center">
  <img src="docs/readme/screens.png" alt="three screens of the mini app: the jobs feed, the search link builder and settings" width="900">
</p>

## the mini app

| screen | what's on it |
|---|---|
| **jobs** | new, saved and applied tabs. the strong match comes first as a card, jobs with an unclear location go below under "check location". save, hide and applied all have undo |
| **links** | pick linkedin or google, roles and a time range (last hour, day or week). it shows the exact query, then opens it in the browser |
| **settings** | instant alerts and pause, roles, excluded words, companies to watch (paste a careers page link), telegram channels |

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

- **schedule:** `pg_cron` runs each source on its own rhythm: company pages every 10 minutes, boards and channels hourly, and fewer runs for boards that ask for fewer requests
- **first read is silent:** a new source only fills the database. alerts start with jobs that appear after that, so a new company never floods the chat
- **duplicates:** jobs are matched first by the company's own job link, then by company and role within three weeks
- **location:** the job's own "who can apply" wins over a board's "worldwide" label. if a posting never says, it goes to "check location" instead of an alert

## ground rules

these were set before any code was written, and the code sticks to them:

- **no scraping linkedin or google.** the server never sends them a request. the app only builds a search link, and i open it myself
- **no userbots.** telegram channels are read only through their public web preview, with no account and no login
- **sources get credit.** every job links back to the board it came from, as the boards' terms ask, and request limits are respected
- **secrets stay secret.** the bot token and keys live in supabase secrets and vault. there are none in this repository
- **private by design.** the bot and the app answer exactly one telegram account. the app checks telegram's signature on every request

## design

i'm a product designer, so the interface got the same care as a product, not a side project:

- **dark only**, calm colors, no emoji or mascots in the app
- **accessible:** text contrast at wcag aa or better, touch targets of 44 px and up, labels for every icon button, visible focus, nothing told by color alone
- **adhd-friendly:** one main action per card, plain words instead of abbreviations ("1 day ago", not "1d"), and an explanation where the app holds something back
- **inter**, lowercase interface copy, no dot separators and no all caps
- respects telegram's safe areas and back button

## stack

| part | tech |
|---|---|
| database and schedule | supabase postgres, `pg_cron`, `pg_net`, vault |
| collectors, bot, api | supabase edge functions, typescript on deno |
| mini app | preact and vite, hosted on vercel |
| messaging | telegram bot api with webhooks, telegram mini apps |
| tests | 185 server tests and 28 app tests, most of them on real saved responses from each source |

## run your own

the setup guide is in [docs/setup.md](docs/setup.md): the secrets to add, the schedule, and the queries for checking what was collected and why something was filtered out. the filters live in the app's settings, so roles, excluded words and companies can be changed without touching code.

---

<p align="center">
  designed and built by <a href="https://www.linkedin.com/in/yuliya-s-uxui">yuliya s</a>, a product designer in tbilisi
</p>
