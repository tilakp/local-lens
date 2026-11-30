<p align="center"><img src="icons/icon128.png" width="96" height="96" alt="Local Lens icon"></p>

<h1 align="center">Local Lens</h1>

A Chrome extension that summarizes web pages and discussions with a local LLM through [Ollama](https://ollama.com). Page content goes only to Ollama on your computer.

- **Hacker News and Reddit:** loads all comments, also those on "More" pages and behind "load more comments" links. The default prompt gives the left, right, and neutral view for each main debate.
- **Amazon reviews:** gives the negative, positive, and neutral view for each main theme, common problems, and signs of fake reviews. On the "all reviews" page, the extension presses the page's own "Show 10 more reviews" button until all reviews are loaded (up to "Max comments"). On a product page it reads only the reviews shown there.
- **Any other page:** summarizes the main text.
- **Ask about the page:** click the speech bubble icon and type a question such as "List all book titles". The question runs on the same content as the summary (all comments, all reviews, or the page text). Long pages are split, each part is asked, and the answers are merged.
- **Reading fonts and a speed test:** research found that each person reads fastest in a different font, up to 35% faster than in their slowest ([Wallace et al., ACM TOCHI 2022](https://dl.acm.org/doi/10.1145/3502222)). Settings offers 5 fonts and a text size control. **Find my fastest font** is a 3-minute test: read short passages in each font, answer a question after each, and it ranks the fonts by your reading speed.
- **Site profiles:** each profile has a URL pattern, a content source, and a prompt. Edit them on the Settings page.
- **Long threads:** if a thread does not fit in the model context, the extension reads it in parts, makes notes for each part, and then writes the summary from the notes.

## Setup

1. Install Ollama and get the model:

   ```sh
   ollama pull gemma4:e4b
   ```

2. Let Chrome extensions call Ollama. Ollama refuses requests from extensions (HTTP 403) unless you allow them:

   ```sh
   launchctl setenv OLLAMA_ORIGINS "chrome-extension://*"
   ```

   Then quit Ollama from the menu bar and open it again. This setting is lost when you restart the Mac. To keep it, add the line to a login item, or run it again after each restart.

   Check it: this must print `200`.

   ```sh
   curl -s -o /dev/null -w "%{http_code}\n" -H "Origin: chrome-extension://x" http://localhost:11434/api/tags
   ```

3. Load the extension: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select this folder.

4. Open a Hacker News or Reddit thread or an Amazon product, click the extension icon, and click **Summarize**.

Settings keep only your changes. Built-in prompts and profiles that you do not edit get improvements from updates, and edited profiles show **Restore default**.

## Model choice

The default is `gemma4:e4b` (6.6 GB download). Measured on a base Apple M2 with 24 GB memory:

| Model | Reads (tokens/s) | 143-comment thread | Notes |
|---|---|---|---|
| `gemma4:e4b` | 453 | 77 s | Best balance. Close to the 12B in quality. |
| `gemma4:12b` | 43 | 233 s | Most accurate, but too slow for long threads on a base M2. |
| `qwen3.5:4b` | 294 | 124 s | Follows the template less well and adds facts that are not in the thread. |

A 549-comment Hacker News thread takes about 4 minutes with `gemma4:e4b`.

For this extension, reading speed matters most, because a long thread is 30K to 100K tokens. A base M2 has 100 GB/s memory bandwidth. On an M-series Pro, Max, or Ultra chip, `gemma4:12b` or a larger model is a good choice. Select it in Settings.

## Development

There is no build step. After you change a file, click the reload icon on the extension card in `chrome://extensions`.

```sh
npm test                                              # unit tests
node test/extract-live.mjs <thread url>               # load a real thread
node test/summarize-live.mjs <hn thread url> [model]  # full run against Ollama
```

## License

MIT. See [LICENSE](LICENSE).

The fonts [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), [Lexend](https://github.com/googlefonts/lexend), and [Literata](https://github.com/googlefonts/literata) are included under the SIL Open Font License. See [fonts/licenses/](fonts/licenses/).

The icon is based on [Lucide](https://lucide.dev) (`scan-text`), under the ISC License. See [icons/LICENSE-lucide.txt](icons/LICENSE-lucide.txt). To render the PNGs again, run `icons/build.sh`.
