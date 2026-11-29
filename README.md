# Local Lens

A Chrome extension that summarizes web pages and discussions with a local LLM through [Ollama](https://ollama.com). Page content goes only to Ollama on your computer.

- **Hacker News and Reddit:** loads all comments, also those on "More" pages and behind "load more comments" links. The default prompt gives the left, right, and neutral view for each main debate.
- **Amazon reviews:** gives the negative, positive, and neutral view for each main theme, common problems, and signs of fake reviews. On the "all reviews" page, the extension presses the page's own "Show 10 more reviews" button until all reviews are loaded (up to "Max comments"). On a product page it reads only the reviews shown there.
- **Any other page:** summarizes the main text.
- **Ask about the page:** type a question such as "List all book titles". The question runs on the same content as the summary (all comments, all reviews, or the page text). Long pages are split, each part is asked, and the answers are merged.
- **Site profiles:** each profile has a URL pattern, a content source, and a prompt. Edit them on the Settings page.
- **Long threads:** if a thread does not fit in the model context, the extension reads it in parts, makes notes for each part, and then writes the summary from the notes.

## Setup

1. Install Ollama and get the model:

   ```sh
   ollama pull gemma4:12b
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

If you used an earlier version, click **Reset to defaults** and then **Save** on the Settings page to get new profiles.

## Model choice

The default is `gemma4:12b` (8 GB download). It fits a Mac with 24 GB memory with room for a 32K token context. On a Mac with more memory or disk, try a larger model and select it in Settings.

## Development

There is no build step. After you change a file, click the reload icon on the extension card in `chrome://extensions`.

```sh
npm test                                              # unit tests
node test/extract-live.mjs <thread url>               # load a real thread
node test/summarize-live.mjs <hn thread url> [model]  # full run against Ollama
```

## License

MIT. See [LICENSE](LICENSE).
