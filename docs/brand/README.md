# Bot pictures

The idea: a calm dog sitting on a chair in profile, eyes closed, fine with everything. Original monochrome line art on the dark theme background.

- `cover-640x360.png`: the picture shown in an empty chat before Start (@BotFather, Edit Bot, Edit Description Picture).
- `avatar-640.png`: the bot's profile picture (@BotFather, Edit Bot, Edit Botpic). Telegram crops it to a circle.
- `web/public/cover-chair.png` (1280×720): sent with the /start greeting, served by the Mini App host. Give a new picture a new file name: Telegram caches pictures by URL.

Sources: `cover.html`, `avatar.html` and the shared drawing in `chair.js`, Inter, colors from `web/src/styles.css`. To re-render, put
`inter.woff2` next to them and run headless Chrome, for example:

```bash
chrome --headless=new --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=2 --window-size=640,360 --screenshot=cover.png cover.html
```
