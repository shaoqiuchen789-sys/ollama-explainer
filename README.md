# ✨ Ollama Explainer

A Chrome extension that lets you select any text on any webpage and get an instant AI explanation — powered entirely by your **local Ollama model**. No API keys, no accounts, no data sent to the cloud.

![Demo: select text → explanation appears inline](https://img.shields.io/badge/status-working-brightgreen) ![Manifest V3](https://img.shields.io/badge/manifest-v3-blue) ![Local AI](https://img.shields.io/badge/AI-local%20%2F%20Ollama-purple)

---

## How it works

1. Select any text on any webpage
2. A **✨ Explain** button floats above your selection
3. Click it — an AI explanation expands **inline**, pushing the page content down
4. Ask follow-up questions in the chat area that appears
5. Close with ✕ when done

The AI automatically gets context about:
- The page title and URL
- The section heading your text falls under
- The full surrounding paragraph

---

## Requirements

- [Ollama](https://ollama.com/download) installed and running locally
- At least one model pulled, e.g. `ollama pull llama3.2`
- Google Chrome

---

## Installation

### 1. Set up Ollama

Install Ollama from [ollama.com](https://ollama.com/download), then pull a model:

```bash
ollama pull llama3.2
```

Allow cross-origin requests (required for the extension to reach Ollama):

**macOS / Linux:**
```bash
launchctl setenv OLLAMA_ORIGINS "*"   # macOS
# or add to ~/.bashrc / ~/.zshrc:
export OLLAMA_ORIGINS="*"
```

**Windows** (run PowerShell as Administrator):
```powershell
[System.Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "*", "Machine")
```

Then restart Ollama (quit from the system tray and reopen).

### 2. Install the Chrome extension

1. Clone or download this repo
2. Open Chrome and go to `chrome://extensions`
3. Enable **Developer mode** (toggle in the top-right)
4. Click **Load unpacked** and select the repo folder
5. Done — the extension is active on all pages

---

## Usage

- **Select text** on any webpage → click the floating **✨ Explain** button
- Or **right-click** selected text and look for the button
- The explanation appears inline, pushing page content down
- Type follow-up questions in the input box and press **Enter** or click ➤
- Click **✕** to close the explanation

---

## Privacy

All AI inference runs locally on your machine via Ollama. No text you highlight is ever sent to an external server. The only network request is to `http://localhost:11434`.

---

## Customizing the model

The extension automatically uses the first model returned by `ollama list`. To use a specific model, open `content.js` and change the `ollamaModel` detection logic, or simply make your preferred model the first one listed:

```bash
ollama pull mistral        # faster, lighter
ollama pull llama3.2       # good balance
ollama pull llama3.1:70b   # more capable, needs more RAM
```

---

## License

MIT
