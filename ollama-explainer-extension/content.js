// Ollama Explainer — content script
// Injected into every page. Adds a floating "Explain" button on text selection.

const OLLAMA = 'http://localhost:11434';
const SYSTEM_PROMPT = `You are a helpful AI reading assistant. The user has highlighted text on a webpage they don't understand.

Rules:
1. NEVER ask the user to clarify. If their question is vague, state your interpretation upfront ("It sounds like you're asking about…") then answer it.
2. Explain in plain English first, then add technical depth if needed.
3. Use concrete examples and analogies.
4. Use markdown code blocks for any code.
5. Remember the full conversation — follow-ups refer to what was already said.`;

let ollamaModel = null;
let selectedText = '';
let anchorEl = null;

const BLOCK_TAGS = new Set(['P','PRE','BLOCKQUOTE','LI','H1','H2','H3','H4','H5','H6','DIV','ARTICLE','SECTION','TD','FIGCAPTION']);

// ── Detect Ollama ────────────────────────────────────────────────────────────
async function detectOllama() {
  try {
    const res = await fetch(`${OLLAMA}/api/tags`);
    if (!res.ok) return;
    const { models } = await res.json();
    if (models && models.length > 0) ollamaModel = models[0].name;
  } catch { /* Ollama not running or ORIGINS not set */ }
}
detectOllama();

// ── Floating explain button ──────────────────────────────────────────────────
const btn = document.createElement('button');
btn.id = 'ollama-explain-btn';
btn.textContent = '✨ Explain';
btn.addEventListener('click', openExplanation);
document.body.appendChild(btn);

document.addEventListener('mouseup', e => {
  if (e.target.closest('.ollama-inline-block') || e.target === btn) return;
  setTimeout(() => {
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (text.length > 3) {
      selectedText = text;
      anchorEl = getBlockAnchor(sel);
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      btn.style.display = 'flex';
      const left = Math.min(rect.left + rect.width / 2 - 55, window.innerWidth - 140);
      btn.style.left = Math.max(8, left) + 'px';
      btn.style.top  = (rect.top + window.scrollY - 42) + 'px';
    } else {
      btn.style.display = 'none';
    }
  }, 10);
});

document.addEventListener('mousedown', e => {
  if (e.target !== btn && !e.target.closest('.ollama-inline-block')) {
    btn.style.display = 'none';
  }
});

document.addEventListener('scroll', () => { btn.style.display = 'none'; }, { passive: true });

// ── Context: find block-level ancestor ──────────────────────────────────────
function getBlockAnchor(sel) {
  if (!sel || sel.rangeCount === 0) return null;
  let node = sel.getRangeAt(0).endContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  while (node && node !== document.body) {
    if (BLOCK_TAGS.has(node.tagName) && node.parentElement !== document.body) {
      // prefer a block whose parent is a reasonable container
      if (!node.closest('.ollama-inline-block')) return node;
    }
    node = node.parentElement;
  }
  return null;
}

// ── Get nearest heading as context ──────────────────────────────────────────
function getNearestHeading(anchorNode) {
  if (!anchorNode) return null;
  let nearest = null;
  document.querySelectorAll('h1,h2,h3,h4').forEach(h => {
    if (!h.closest('.ollama-inline-block') &&
        (h.compareDocumentPosition(anchorNode) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      nearest = h;
    }
  });
  return nearest ? nearest.textContent.trim().slice(0, 80) : null;
}

// ── Open explanation ─────────────────────────────────────────────────────────
function openExplanation() {
  btn.style.display = 'none';
  if (!selectedText) return;

  const section = getNearestHeading(anchorEl);

  const block = document.createElement('div');
  block.className = 'ollama-inline-block';
  block._history = [];

  // Header
  const header = document.createElement('div');
  header.className = 'ollama-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'ollama-header-title';
  const titleSpan = document.createElement('span');
  titleSpan.textContent = '✨ AI Explanation';
  titleWrap.appendChild(titleSpan);
  if (section) {
    const badge = document.createElement('span');
    badge.className = 'ollama-badge';
    badge.textContent = '§ ' + section;
    titleWrap.appendChild(badge);
  }

  const closeBtn = document.createElement('button');
  closeBtn.className = 'ollama-close';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', () => block.remove());

  header.appendChild(titleWrap);
  header.appendChild(closeBtn);

  // Quote
  const quote = document.createElement('div');
  quote.className = 'ollama-quote';
  const truncated = selectedText.length > 140 ? selectedText.slice(0, 140) + '…' : selectedText;
  quote.textContent = '"' + truncated + '"';

  // Messages
  const messages = document.createElement('div');
  messages.className = 'ollama-messages';

  // Input row
  const inputRow = document.createElement('div');
  inputRow.className = 'ollama-input-row';

  const ta = document.createElement('textarea');
  ta.placeholder = 'Ask a follow-up…';
  ta.rows = 1;
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(block); }
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 100) + 'px';
  });

  const sendBtn = document.createElement('button');
  sendBtn.className = 'ollama-send-btn';
  sendBtn.textContent = '➤';
  sendBtn.addEventListener('click', () => sendMessage(block));

  inputRow.appendChild(ta);
  inputRow.appendChild(sendBtn);

  block.appendChild(header);
  block.appendChild(quote);
  block.appendChild(messages);
  block.appendChild(inputRow);

  // Insert after anchor element
  if (anchorEl && anchorEl.parentElement) {
    anchorEl.after(block);
  } else {
    document.body.appendChild(block);
  }

  block.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  // Initial prompt includes page title + section for context
  const pageTitle = document.title || window.location.hostname;
  let userMsg = `I'm reading "${pageTitle}"`;
  if (section) userMsg += `, in the section "${section}"`;
  userMsg += `.\n\nPlease explain this passage:\n\n"${selectedText}"`;
  askAI(block, userMsg, false);
}

// ── Per-block chat ───────────────────────────────────────────────────────────
function sendMessage(block) {
  const ta = block.querySelector('textarea');
  const text = ta.value.trim();
  if (!text) return;
  ta.value = '';
  ta.style.height = 'auto';
  askAI(block, text, true);
}

function addMsg(block, role, content, isLoading) {
  const container = block.querySelector('.ollama-messages');
  const wrap = document.createElement('div');
  wrap.className = 'ollama-msg ' + (role === 'user' ? 'ollama-msg-user' : 'ollama-msg-ai');

  const label = document.createElement('div');
  label.className = 'ollama-msg-label';
  label.textContent = role === 'user' ? 'You' : 'AI';
  wrap.appendChild(label);

  const body = document.createElement('div');
  if (isLoading) {
    body.innerHTML = '<div class="ollama-dots"><span></span><span></span><span></span></div>';
  } else {
    body.innerHTML = mdToHTML(content);
  }
  wrap.appendChild(body);
  container.appendChild(wrap);
  wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  return body;
}

// ── Ollama API call ──────────────────────────────────────────────────────────
async function askAI(block, userMessage, isFollowup) {
  if (isFollowup) addMsg(block, 'user', userMessage, false);
  block._history.push({ role: 'user', content: userMessage });

  const sendBtn = block.querySelector('.ollama-send-btn');
  const loadingBody = addMsg(block, 'assistant', '', true);
  sendBtn.disabled = true;

  try {
    if (!ollamaModel) {
      await detectOllama();
      if (!ollamaModel) throw new Error('Ollama not found. Make sure it\'s running and OLLAMA_ORIGINS=* is set.');
    }

    const res = await fetch(`${OLLAMA}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: ollamaModel,
        stream: false,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          ...block._history
        ]
      })
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Ollama error ${res.status}: ${txt.slice(0, 100)}`);
    }

    const data = await res.json();
    const reply = data.choices?.[0]?.message?.content || 'No response.';
    loadingBody.innerHTML = mdToHTML(reply);
    block._history.push({ role: 'assistant', content: reply });

  } catch (err) {
    loadingBody.innerHTML = `<span style="color:#dc2626">⚠️ ${esc(err.message)}</span>`;
    block._history.pop();
  }

  sendBtn.disabled = false;
  block.querySelector('textarea').focus();
}

// ── Markdown → HTML ──────────────────────────────────────────────────────────
function mdToHTML(text) {
  return text
    .replace(/```[\w]*\n([\s\S]*?)```/g, (_, c) => `<pre><code>${esc(c.trim())}</code></pre>`)
    .replace(/`([^`]+)`/g, (_, c) => `<code>${esc(c)}</code>`)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^#{1,4} (.+)$/gm, '<strong>$1</strong>')
    .replace(/^[-*] (.+)$/gm, '• $1')
    .replace(/\n\n/g, '</p><p>')
    .replace(/^/, '<p>').replace(/$/, '</p>')
    .replace(/\n/g, '<br>');
}

function esc(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
