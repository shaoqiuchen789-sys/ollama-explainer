// Ollama Explainer — content script
const OLLAMA = 'http://localhost:11434';
const SYSTEM_PROMPT = `You are a helpful AI reading assistant. The user highlighted text on a webpage they don't understand.

Rules:
1. NEVER ask the user to clarify. If their question is vague, state your interpretation upfront ("It sounds like you're asking about…") then answer it.
2. Explain in plain English first, then add technical depth if needed.
3. Use concrete examples and analogies.
4. Use markdown code blocks for any code.
5. Remember the full conversation — follow-ups refer to what was already said.`;

let ollamaModel = null;
let selectedText = '';
let anchorEl = null;

const BLOCK_TAGS = new Set(['P','PRE','BLOCKQUOTE','LI','H1','H2','H3','H4','H5','H6',
                             'DIV','ARTICLE','SECTION','TD','FIGCAPTION','SUMMARY']);

// ── Detect Ollama ────────────────────────────────────────────────────────────
async function detectOllama() {
  try {
    const res = await fetch(`${OLLAMA}/api/tags`);
    if (!res.ok) return;
    const { models } = await res.json();
    if (models && models.length > 0) ollamaModel = models[0].name;
  } catch { /* not running */ }
}
detectOllama();

// ── Floating button — appended to document.documentElement so it survives
//    pages that replace document.body ────────────────────────────────────────
const btn = document.createElement('button');
btn.id = 'ollama-explain-btn';
btn.innerHTML = '✨ Explain';
btn.addEventListener('click', openExplanation);
document.documentElement.appendChild(btn);

// Use capture:true so pages that call stopPropagation() can't block us
document.addEventListener('mouseup', onMouseUp, true);
document.addEventListener('mousedown', onMouseDown, true);
document.addEventListener('scroll', () => { btn.style.display = 'none'; }, { passive: true, capture: true });

function onMouseUp(e) {
  if (e.target === btn || e.target.closest('.ollama-inline-block')) return;
  setTimeout(() => {
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (text.length > 3) {
      selectedText = text;
      anchorEl = getBlockAnchor(sel);
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      const scrollY = window.scrollY || document.documentElement.scrollTop;
      btn.style.display = 'flex';
      const left = Math.min(rect.left + rect.width / 2 - 55, window.innerWidth - 145);
      btn.style.left = Math.max(8, left) + 'px';
      btn.style.top  = (rect.top + scrollY - 44) + 'px';
    } else if (!e.target.closest('.ollama-inline-block')) {
      btn.style.display = 'none';
    }
  }, 15);
}

function onMouseDown(e) {
  if (e.target !== btn && !e.target.closest('.ollama-inline-block')) {
    btn.style.display = 'none';
  }
}

// ── Find nearest block-level ancestor ───────────────────────────────────────
function getBlockAnchor(sel) {
  if (!sel || sel.rangeCount === 0) return null;
  let node = sel.getRangeAt(0).endContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    if (BLOCK_TAGS.has(node.tagName) && !node.closest('.ollama-inline-block')) {
      const parent = node.parentElement;
      if (parent && parent !== document.body) return node;
    }
    node = node.parentElement;
  }
  return null;
}

// ── Nearest heading for section context ─────────────────────────────────────
function getNearestHeading(node) {
  if (!node) return null;
  let nearest = null;
  document.querySelectorAll('h1,h2,h3,h4').forEach(h => {
    if (!h.closest('.ollama-inline-block') &&
        (h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      nearest = h;
    }
  });
  return nearest ? nearest.textContent.trim().slice(0, 90) : null;
}

// ── Surrounding paragraph text ───────────────────────────────────────────────
function getSurrounding(anchor) {
  if (!anchor || !anchor.isConnected) return '';
  const t = anchor.textContent.trim();
  return t.length > 600 ? t.slice(0, 600) + '…' : t;
}

// ── Build and insert inline block ────────────────────────────────────────────
function openExplanation() {
  btn.style.display = 'none';
  if (!selectedText) return;

  // Refresh anchor from live selection
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && sel.toString().trim().length > 3) {
    anchorEl = getBlockAnchor(sel);
  }
  if (anchorEl && !anchorEl.isConnected) anchorEl = null;

  const section     = getNearestHeading(anchorEl);
  const surrounding = getSurrounding(anchorEl);
  const captured    = selectedText;   // snapshot before any async ops

  // ── DOM construction ──────────────────────────────────────────────────────
  const block = document.createElement('div');
  block.className = 'ollama-inline-block';
  block._history = [];

  // Header
  const header = document.createElement('div');
  header.className = 'ollama-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'ollama-header-title';

  const icon = document.createElement('span');
  icon.textContent = '✨';

  const titleText = document.createElement('span');
  titleText.textContent = 'AI Explanation';

  titleWrap.appendChild(icon);
  titleWrap.appendChild(titleText);

  if (section) {
    const badge = document.createElement('span');
    badge.className = 'ollama-badge';
    badge.textContent = '§ ' + section;
    titleWrap.appendChild(badge);
  }

  const closeBtn = document.createElement('button');
  closeBtn.className = 'ollama-close';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', () => block.remove());

  header.appendChild(titleWrap);
  header.appendChild(closeBtn);

  // Quote
  const quoteWrap = document.createElement('div');
  quoteWrap.className = 'ollama-quote';
  const bar = document.createElement('div');
  bar.className = 'ollama-quote-bar';
  const quoteText = document.createElement('div');
  quoteText.className = 'ollama-quote-text';
  const truncated = captured.length > 160 ? captured.slice(0, 160) + '…' : captured;
  quoteText.textContent = '"' + truncated + '"';
  quoteWrap.appendChild(bar);
  quoteWrap.appendChild(quoteText);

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
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(block); }
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 100) + 'px';
  });

  const sendBtn = document.createElement('button');
  sendBtn.className = 'ollama-send-btn';
  sendBtn.setAttribute('aria-label', 'Send');
  sendBtn.textContent = '➤';
  sendBtn.addEventListener('click', () => sendMsg(block));

  inputRow.appendChild(ta);
  inputRow.appendChild(sendBtn);

  block.appendChild(header);
  block.appendChild(quoteWrap);
  block.appendChild(messages);
  block.appendChild(inputRow);

  // Insert
  if (anchorEl && anchorEl.isConnected && anchorEl.parentElement) {
    anchorEl.after(block);
  } else {
    (document.body || document.documentElement).appendChild(block);
  }

  setTimeout(() => block.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);

  // Prompt
  const pageTitle = document.title || window.location.hostname;
  let userMsg = `I'm reading "${pageTitle}" (${window.location.href})`;
  if (section) userMsg += `\nSection: "${section}"`;
  if (surrounding && surrounding !== captured) {
    userMsg += `\n\nFull paragraph containing my selection:\n"${surrounding}"`;
  }
  userMsg += `\n\nI highlighted this specific part:\n"${captured}"\n\nPlease explain it.`;

  askAI(block, userMsg, false);
}

// ── Per-block chat ────────────────────────────────────────────────────────────
function sendMsg(block) {
  const ta   = block.querySelector('textarea');
  const text = ta.value.trim();
  if (!text) return;
  ta.value = '';
  ta.style.height = 'auto';
  askAI(block, text, true);
}

function addMsg(block, role, content, isLoading) {
  const container = block.querySelector('.ollama-messages');
  const wrap = document.createElement('div');
  wrap.className = 'ollama-msg ollama-msg-' + (role === 'user' ? 'user' : 'ai');

  const label = document.createElement('div');
  label.className = 'ollama-msg-label';
  label.textContent = role === 'user' ? 'You' : 'AI';
  wrap.appendChild(label);

  const body = document.createElement('div');
  body.className = 'ollama-msg-body';
  if (isLoading) {
    body.innerHTML = '<div class="ollama-dots"><span></span><span></span><span></span></div>';
  } else {
    body.innerHTML = mdToHTML(content);
  }
  wrap.appendChild(body);
  container.appendChild(wrap);
  setTimeout(() => wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 20);
  return body;
}

// ── Ollama API ────────────────────────────────────────────────────────────────
async function askAI(block, userMessage, isFollowup) {
  if (isFollowup) addMsg(block, 'user', userMessage, false);
  block._history.push({ role: 'user', content: userMessage });

  const sendBtn    = block.querySelector('.ollama-send-btn');
  const loadingBody = addMsg(block, 'assistant', '', true);
  sendBtn.disabled = true;

  try {
    if (!ollamaModel) {
      await detectOllama();
      if (!ollamaModel) throw new Error(
        'Ollama not reachable. Make sure it\'s running and OLLAMA_ORIGINS=* is set, then restart Ollama.'
      );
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
      throw new Error(`Ollama error ${res.status}: ${txt.slice(0, 120)}`);
    }

    const data  = await res.json();
    const reply = data.choices?.[0]?.message?.content || '(no response)';
    loadingBody.innerHTML = mdToHTML(reply);
    block._history.push({ role: 'assistant', content: reply });

  } catch (err) {
    loadingBody.innerHTML = `<span style="color:#dc2626;font-size:12px">⚠️ ${esc(err.message)}</span>`;
    block._history.pop();
  }

  sendBtn.disabled = false;
  block.querySelector('textarea').focus();
}

// ── Markdown → HTML ───────────────────────────────────────────────────────────
function mdToHTML(text) {
  return text
    .replace(/```[\w]*\n([\s\S]*?)```/g, (_, c) =>
      `<pre><code>${esc(c.trim())}</code></pre>`)
    .replace(/`([^`\n]+)`/g, (_, c) => `<code>${esc(c)}</code>`)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^#{1,4} (.+)$/gm, '<strong style="font-size:1.05em">$1</strong>')
    .replace(/^[-*] (.+)$/gm, '<span style="display:block;padding-left:12px">• $1</span>')
    .replace(/\n\n+/g, '</p><p style="margin:8px 0">')
    .replace(/^/, '<p style="margin:0">')
    .replace(/$/, '</p>')
    .replace(/\n/g, '<br>');
}

function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
