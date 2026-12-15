# Survival Wars brand assets

- `cover-640x360.png`: the picture shown in an empty chat before Start (@BotFather, Edit Bot, Edit Description Picture).
- `avatar-640.png`: the bot's profile photo (@BotFather, Edit Bot, Edit Botpic).
- `web/public/cover.png` (1280×720): sent with the /start greeting, served by the Mini App host.

Sources: `cover.html` and `avatar.html`, Inter, colors from `web/src/styles.css`. To re-render, put
`inter.woff2` (from `web/node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2`)
next to them and run headless Chrome:

```bash
chrome --headless=new --hide-scrollbars --force-device-scale-factor=2 --window-size=640,360 --screenshot=cover.png cover.html
```
