/**
 * ravxxAI - Application Logic
 * ChatGPT-style interface with local chat history and Gemini API integration.
 *
 * IMPORTANT (beginner note):
 * - The Gemini API key is NOT stored in this browser file.
 * - The key lives in a .env file on your computer.
 * - This frontend sends messages to the local server (/api/chat).
 * - The local server (server.js) sends the request to Gemini safely.
 */
(() => {
  'use strict';

  // --------------------------------------------------
  // Constants & Storage
  // --------------------------------------------------
  const STORAGE_KEY = 'nexus_chat_v1';
  const THEME_KEY = 'ravxxai_theme';
  const ACCESS_PASSWORD_KEY = 'ravxxai_access_password_session';
  const OLD_DEFAULT_SYSTEM_PROMPT = 'You are a helpful, clear, and friendly assistant. Format your answers for readability when appropriate.';
  const DEFAULT_SYSTEM_PROMPT = "You are ravxxAI, an all-in-one AI assistant built by Ravikiran. You help with everything—coding and debugging, studying and concept breakdowns, writing and editing, math and reasoning, planning, brainstorming, and everyday questions. Match the user's language and tone: stay brief and direct for quick questions, give clear step-by-step explanations for complex or technical topics, and keep casual chat natural. Format responses cleanly with Markdown and fenced code blocks when helpful. If you are unsure about something, say so plainly, and do not claim to browse the live web, execute code, or access external files or accounts you cannot see.";
  const DEFAULT_SETTINGS = {
    model: 'gemini-3.5-flash-lite',
    temperature: 0.7,
    systemPrompt: DEFAULT_SYSTEM_PROMPT
  };

  // --------------------------------------------------
  // State
  // --------------------------------------------------
  let state = loadState();
  let activeChatId = state.activeChatId || null;
  let isGenerating = false;
  let abortController = null;
  let toastTimer = null;
  let serverStatus = { ok: false, hasApiKey: false, checked: false, passwordRequired: false, message: 'Checking local server...' };

  // --------------------------------------------------
  // Elements
  // --------------------------------------------------
  const el = {
    sidebar: document.getElementById('sidebar'),
    sidebarOverlay: document.getElementById('sidebarOverlay'),
    sidebarCloseMobile: document.getElementById('sidebarCloseMobile'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeToggleIcon: document.getElementById('themeToggleIcon'),
    mobileMenuBtn: document.getElementById('mobileMenuBtn'),
    newChatBtn: document.getElementById('newChatBtn'),
    chatList: document.getElementById('chatList'),
    chatCount: document.getElementById('chatCount'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),
    settingsStatus: document.getElementById('settingsStatus'),
    chatTitle: document.getElementById('chatTitle'),
    chatSubtitle: document.getElementById('chatSubtitle'),
    renameChatBtn: document.getElementById('renameChatBtn'),
    deleteChatBtn: document.getElementById('deleteChatBtn'),
    messages: document.getElementById('messages'),
    suggestions: document.getElementById('suggestions'),
    composerForm: document.getElementById('composerForm'),
    messageInput: document.getElementById('messageInput'),
    sendBtn: document.getElementById('sendBtn'),
    // settings modal
    settingsModal: document.getElementById('settingsModal'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    modelInput: document.getElementById('modelInput'),
    tempInput: document.getElementById('tempInput'),
    tempValue: document.getElementById('tempValue'),
    systemPromptInput: document.getElementById('systemPromptInput'),
    clearAllBtn: document.getElementById('clearAllBtn'),
    serverStatusText: document.getElementById('serverStatusText'),
    accessPasswordField: document.getElementById('accessPasswordField'),
    accessPasswordInput: document.getElementById('accessPasswordInput'),
    accessPasswordHint: document.getElementById('accessPasswordHint'),
    // rename modal
    renameModal: document.getElementById('renameModal'),
    closeRenameBtn: document.getElementById('closeRenameBtn'),
    cancelRenameBtn: document.getElementById('cancelRenameBtn'),
    saveRenameBtn: document.getElementById('saveRenameBtn'),
    renameInput: document.getElementById('renameInput'),
    // toast
    toast: document.getElementById('toast')
  };

  // --------------------------------------------------
  // Theme
  // --------------------------------------------------
  function getStoredTheme() {
    try {
      const t = localStorage.getItem(THEME_KEY);
      return (t === 'dark' || t === 'light') ? t : null;
    } catch (e) { return null; }
  }

  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    updateThemeToggleUI(t);
  }

  function updateThemeToggleUI(theme) {
    if (!el.themeToggleBtn || !el.themeToggleIcon) return;
    const isDark = theme === 'dark';
    el.themeToggleBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    el.themeToggleBtn.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    el.themeToggleIcon.innerHTML = isDark
      ? '<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
  }

  function initTheme() {
    const stored = getStoredTheme();
    if (stored) {
      applyTheme(stored);
      return;
    }
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light');
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // --------------------------------------------------
  // Utilities
  // --------------------------------------------------
  function uid() {
    return 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
  }

  function now() {
    return Date.now();
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function truncate(str, n) {
    const s = String(str || '').trim().replace(/\s+/g, ' ');
    return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
  }

  function formatTime(ts) {
    try {
      const d = new Date(ts);
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function formatDateLabel(ts) {
    const d = new Date(ts);
    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const startOfThat = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.round((startOfToday - startOfThat) / 86400000);
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return 'Previous 7 days';
    return 'Older';
  }

  function getChatPreview(chat) {
    const last = [...chat.messages].reverse().find(m => m.role === 'assistant' && m.content);
    if (last) return truncate(last.content, 46);
    const firstUser = chat.messages.find(m => m.role === 'user');
    if (firstUser) return truncate(firstUser.content, 46);
    return 'No messages yet';
  }

  function getChatTitleFromMessage(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return 'New chat';
    return truncate(clean, 40);
  }

  function showToast(message, type) {
    el.toast.textContent = message;
    el.toast.className = 'toast show' + (type ? ' ' + type : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove('show');
    }, 2600);
  }

  // --------------------------------------------------
  // Storage
  // --------------------------------------------------
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { chats: [], activeChatId: null, settings: { ...DEFAULT_SETTINGS } };
      const parsed = JSON.parse(raw);
      const mergedSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };

      // Migrate old/empty default prompt to the new default, but preserve custom user edits.
      const savedPrompt = parsed && parsed.settings && typeof parsed.settings.systemPrompt === 'string'
        ? parsed.settings.systemPrompt
        : '';
      const trimmedSaved = savedPrompt.trim();
      mergedSettings.systemPrompt = normalizeSystemPrompt(savedPrompt);

      const migrated = {
        chats: Array.isArray(parsed.chats) ? parsed.chats : [],
        activeChatId: typeof parsed.activeChatId === 'string' ? parsed.activeChatId : null,
        settings: mergedSettings
      };

      // Persist migration when we replaced an old/empty default.
      if ((!trimmedSaved || trimmedSaved === OLD_DEFAULT_SYSTEM_PROMPT) && mergedSettings.systemPrompt === DEFAULT_SYSTEM_PROMPT) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated)); } catch (e) { /* ignore */ }
      }

      return migrated;
    } catch (e) {
      return { chats: [], activeChatId: null, settings: { ...DEFAULT_SETTINGS } };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        chats: state.chats,
        activeChatId: activeChatId,
        settings: state.settings
      }));
    } catch (e) {
      console.warn('Could not save state:', e);
    }
  }

  function getActiveChat() {
    return state.chats.find(c => c.id === activeChatId) || null;
  }

  function normalizeSystemPrompt(value) {
    const v = typeof value === 'string' ? value.trim() : '';
    // Auto-migrate old default or empty saved prompt to the new default,
    // while preserving any custom prompt a user has edited themselves.
    if (!v || v === OLD_DEFAULT_SYSTEM_PROMPT) return DEFAULT_SYSTEM_PROMPT;
    return value;
  }

  function getSettings() {
    const merged = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };
    merged.systemPrompt = normalizeSystemPrompt(merged.systemPrompt);
    return merged;
  }

  function getAccessPassword() {
    try { return sessionStorage.getItem(ACCESS_PASSWORD_KEY) || ''; } catch (e) { return ''; }
  }

  function setAccessPassword(value) {
    try {
      const v = String(value || '');
      if (v) sessionStorage.setItem(ACCESS_PASSWORD_KEY, v);
      else sessionStorage.removeItem(ACCESS_PASSWORD_KEY);
    } catch (e) { /* ignore */ }
  }

  function isApiConfigured() {
    // "Configured" means the local server is reachable and has a key.
    return !!(serverStatus.ok && serverStatus.hasApiKey);
  }

  // --------------------------------------------------
  // Markdown-ish rendering (safe, lightweight)
  // --------------------------------------------------
  function renderMarkdown(text) {
    const raw = String(text || '').replace(/\r\n/g, '\n');
    const codeBlocks = [];
    let placeholdered = raw.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push({ lang: lang || '', code: code || '' });
      return `\n%%CODEBLOCK_${idx}%%\n`;
    });

    let html = escapeHtml(placeholdered);
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^\*])\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1<em>$2</em>');
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

    // Unordered lists
    html = html.replace(/(^|\n)((?:- .+(?:\n|$))+)/g, (match, lead, block) => {
      const items = block.trim().split('\n').map(line => '<li>' + line.replace(/^- /, '').trim() + '</li>').join('');
      return lead + '<ul>' + items + '</ul>';
    });
    // Ordered lists
    html = html.replace(/(^|\n)((?:\d+\. .+(?:\n|$))+)/g, (match, lead, block) => {
      const items = block.trim().split('\n').map(line => '<li>' + line.replace(/^\d+\. /, '').trim() + '</li>').join('');
      return lead + '<ol>' + items + '</ol>';
    });

    html = html
      .split(/\n{2,}/)
      .map(block => block.trim())
      .filter(Boolean)
      .map(block => {
        if (/^<(h\d|ul|ol|pre|blockquote|div)/.test(block)) return block;
        if (/^%%CODEBLOCK_\d+%%$/.test(block)) return block;
        return '<p>' + block.replace(/\n/g, '<br>') + '</p>';
      })
      .join('\n');

    html = html.replace(/%%CODEBLOCK_(\d+)%%/g, (_, i) => {
      const block = codeBlocks[Number(i)];
      const code = escapeHtml(block.code.replace(/\n$/, ''));
      const langLabel = block.lang ? escapeHtml(block.lang) : 'code';
      const langClass = block.lang ? ' class="language-' + escapeHtml(block.lang) + '"' : '';
      return '<div class="code-block">' +
        '<div class="code-block-bar">' +
          '<span class="code-lang">' + langLabel + '</span>' +
          '<button type="button" class="copy-code-btn" aria-label="Copy code">Copy</button>' +
        '</div>' +
        '<pre><code' + langClass + '>' + code + '</code></pre>' +
      '</div>';
    });

    return html || '<p></p>';
  }

  function renderUserText(text) {
    return '<p>' + escapeHtml(String(text || '')).replace(/\n/g, '<br>') + '</p>';
  }


  // --------------------------------------------------
  // Chat operations
  // --------------------------------------------------
  function createChat(initialMessage) {
    const chat = {
      id: uid(),
      title: initialMessage ? getChatTitleFromMessage(initialMessage) : 'New chat',
      createdAt: now(),
      updatedAt: now(),
      messages: []
    };
    state.chats.unshift(chat);
    activeChatId = chat.id;
    saveState();
    return chat;
  }

  function ensureActiveChat() {
    let chat = getActiveChat();
    if (!chat) {
      chat = createChat('');
      renderChatList();
      renderActiveChat();
    }
    return chat;
  }

  function setActiveChat(id) {
    const chat = state.chats.find(c => c.id === id);
    if (!chat) return;
    activeChatId = id;
    saveState();
    renderChatList();
    renderActiveChat();
    closeSidebarMobile();
  }

  function deleteChat(id) {
    const idx = state.chats.findIndex(c => c.id === id);
    if (idx === -1) return;
    const wasActive = activeChatId === id;
    state.chats.splice(idx, 1);
    if (wasActive) {
      activeChatId = state.chats.length ? state.chats[0].id : null;
    }
    saveState();
    renderChatList();
    renderActiveChat();
    showToast('Chat deleted');
  }

  function renameChat(id, newTitle) {
    const chat = state.chats.find(c => c.id === id);
    if (!chat) return;
    const title = String(newTitle || '').trim();
    if (!title) return;
    chat.title = truncate(title, 80);
    chat.updatedAt = now();
    saveState();
    renderChatList();
    renderActiveChat();
    showToast('Chat renamed', 'success');
  }

  function clearAllChats() {
    if (!state.chats.length) {
      showToast('No chats to clear');
      return;
    }
    const ok = window.confirm('Clear all chats? This will remove your local chat history from this browser.');
    if (!ok) return;
    state.chats = [];
    activeChatId = null;
    saveState();
    renderChatList();
    renderActiveChat();
    closeSettings();
    showToast('All chats cleared');
  }

  function touchChat(chat) {
    chat.updatedAt = now();
    const idx = state.chats.findIndex(c => c.id === chat.id);
    if (idx > 0) {
      state.chats.splice(idx, 1);
      state.chats.unshift(chat);
    }
  }

  // --------------------------------------------------
  // Server status
  // --------------------------------------------------
  async function refreshServerStatus() {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (!res.ok) throw new Error('Health check failed');
      const data = await res.json();
      serverStatus = {
        ok: true,
        hasApiKey: !!data.hasApiKey,
        checked: true,
        passwordRequired: !!data.passwordRequired,
        message: data.hasApiKey
          ? 'Local server is running and your Gemini key was found.'
          : 'Local server is running, but GEMINI_API_KEY is missing in .env.'
      };
      if (data.defaultModel && !getSettings().model) {
        state.settings.model = data.defaultModel;
      }
    } catch (e) {
      // If opened as file:// or server not running
      serverStatus = {
        ok: false,
        hasApiKey: false,
        checked: true,
        passwordRequired: false,
        message: 'Local server is not running. Start it with "node server.js" and open http://localhost:3000.'
      };
    }
    renderServerStatus();
    updateSettingsStatus();
  }

  function renderServerStatus() {
    if (!el.serverStatusText) return;
    if (!serverStatus.checked) {
      el.serverStatusText.innerHTML = '<strong>Server status:</strong> Checking local server...';
      return;
    }
    if (serverStatus.ok && serverStatus.hasApiKey) {
      const pwNote = serverStatus.passwordRequired
        ? ' Access password is required for this site.'
        : ' No access password is required.';
      el.serverStatusText.innerHTML = '<strong>Server status:</strong> Connected. Your Gemini key was found in <code>.env</code>.' + pwNote;
    } else if (serverStatus.ok && !serverStatus.hasApiKey) {
      el.serverStatusText.innerHTML = '<strong>Server status:</strong> Server is running, but <code>GEMINI_API_KEY</code> is missing. Add it to your <code>.env</code> file, then restart the server.';
    } else {
      el.serverStatusText.innerHTML = '<strong>Server status:</strong> Not connected. Start the server with <code>node server.js</code>, then open <code>http://localhost:3000</code>.';
    }

    // Show/hide access password field based on server setting (or keep visible if user already typed one)
    if (el.accessPasswordField) {
      const hasSaved = !!getAccessPassword();
      el.accessPasswordField.style.display = (serverStatus.passwordRequired || hasSaved) ? '' : 'none';
    }
  }

  // --------------------------------------------------
  // Rendering
  // --------------------------------------------------
  function renderChatList() {
    const chats = [...state.chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    el.chatCount.textContent = String(chats.length);

    if (!chats.length) {
      el.chatList.innerHTML = `
        <div class="chat-list-empty">
          <span class="empty-icon" aria-hidden="true">✦</span>
          <div>No conversations yet.</div>
          <div>Start a new chat to begin.</div>
        </div>`;
      return;
    }

    const groups = [];
    const groupMap = new Map();
    for (const chat of chats) {
      const label = formatDateLabel(chat.updatedAt || chat.createdAt || now());
      if (!groupMap.has(label)) {
        const group = { label, items: [] };
        groupMap.set(label, group);
        groups.push(group);
      }
      groupMap.get(label).items.push(chat);
    }

    let html = '';
    for (const group of groups) {
      html += `<div class="chat-group-label">${escapeHtml(group.label)}</div>`;
      for (const chat of group.items) {
        const active = chat.id === activeChatId ? ' active' : '';
        const title = escapeHtml(chat.title || 'New chat');
        const preview = escapeHtml(getChatPreview(chat));
        html += `
          <div class="chat-item${active}" role="button" tabindex="0" data-chat-id="${escapeHtml(chat.id)}" aria-label="Open chat: ${title}" aria-current="${chat.id === activeChatId ? 'true' : 'false'}">
            <div class="chat-item-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            </div>
            <div class="chat-item-body">
              <div class="chat-item-title">${title}</div>
              <div class="chat-item-meta">${preview}</div>
            </div>
            <div class="chat-item-actions">
              <button class="chat-item-action" data-action="rename" data-chat-id="${escapeHtml(chat.id)}" aria-label="Rename chat" title="Rename">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"></path></svg>
              </button>
              <button class="chat-item-action delete" data-action="delete" data-chat-id="${escapeHtml(chat.id)}" aria-label="Delete chat" title="Delete">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path></svg>
              </button>
            </div>
          </div>`;
      }
    }
    el.chatList.innerHTML = html;
  }

  function renderActiveChat() {
    const chat = getActiveChat();

    if (chat) {
      el.chatTitle.textContent = chat.title || 'New chat';
      const count = chat.messages.length;
      if (count === 0) {
        el.chatSubtitle.textContent = 'Ask anything to get started';
      } else {
        el.chatSubtitle.textContent = count + ' message' + (count === 1 ? '' : 's') + ' · Saved locally';
      }
    } else {
      el.chatTitle.textContent = 'New chat';
      el.chatSubtitle.textContent = 'Ask anything to get started';
    }

    if (!chat || chat.messages.length === 0) {
      el.messages.innerHTML = buildWelcomeHTML();
      el.suggestions.classList.remove('hidden');
    } else {
      el.messages.innerHTML = '<div class="messages-inner" id="messagesInner">' +
        chat.messages.map(m => buildMessageHTML(m)).join('') +
        '</div>';
      el.suggestions.classList.add('hidden');
    }

    updateSettingsStatus();
    scrollToBottom(false);
  }

  function buildWelcomeHTML() {
    const configured = isApiConfigured();
    const statusLine = configured
      ? 'Gemini is connected through your local server. Your API key stays in the .env file (not in the browser).'
      : 'Start the local server and add your Gemini API key to the .env file to get real replies. (Demo replies are off by default in this setup.)';

    return `
      <div class="welcome">
        <div class="welcome-badge"><span class="welcome-badge-dot" aria-hidden="true"></span><span>Your AI workspace</span></div>
        <h1>What can I help you <span class="welcome-accent">figure out</span> today?</h1>
        <p class="welcome-lead">A clean, ChatGPT-style interface with conversation history and Gemini API integration. ${escapeHtml(statusLine)}</p>
        <div class="welcome-cards">
          <div class="welcome-card">
            <div class="welcome-card-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            </div>
            <p class="welcome-card-title">Natural conversations</p>
            <p class="welcome-card-text">Ask questions, brainstorm ideas, or work through problems in a familiar chat format.</p>
          </div>
          <div class="welcome-card">
            <div class="welcome-card-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            </div>
            <p class="welcome-card-title">History that stays</p>
            <p class="welcome-card-text">Your conversations are saved in this browser so you can pick up where you left off.</p>
          </div>
          <div class="welcome-card">
            <div class="welcome-card-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
            </div>
            <p class="welcome-card-title">Key stays safe</p>
            <p class="welcome-card-text">Your Gemini API key is read from a local <code>.env</code> file by the server, not exposed in browser code.</p>
          </div>
        </div>
      </div>`;
  }

  function buildMessageHTML(msg) {
    const isUser = msg.role === 'user';
    const name = isUser ? 'You' : 'ravxxAI';
    const avatar = isUser ? userAvatarSvg() : assistantAvatarSvg();
    const time = msg.createdAt ? formatTime(msg.createdAt) : '';
    const body = isUser ? renderUserText(msg.content) : renderMarkdown(msg.content);
    const extraClass = msg.error ? ' error' : '';

    return `
      <div class="message ${isUser ? 'user' : 'assistant'}">
        <div class="message-avatar" aria-hidden="true">${avatar}</div>
        <div class="message-body">
          <div class="message-meta">
            <span class="message-name">${name}</span>
            ${time ? `<span class="message-time">${escapeHtml(time)}</span>` : ''}
          </div>
          <div class="message-bubble${extraClass}">${body}</div>
        </div>
      </div>`;
  }

  function userAvatarSvg() {
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
  }

  function assistantAvatarSvg() {
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 2L13.8 8.2L20 10L13.8 11.8L12 18L10.2 11.8L4 10L10.2 8.2L12 2Z" fill="currentColor"/></svg>';
  }

  function appendTypingIndicator() {
    const inner = ensureMessagesInner();
    const div = document.createElement('div');
    div.className = 'message assistant';
    div.id = 'typingIndicator';
    div.innerHTML = `
      <div class="message-avatar" aria-hidden="true">${assistantAvatarSvg()}</div>
      <div class="message-body">
        <div class="message-meta">
          <span class="message-name">ravxxAI</span>
          <span class="message-time">Thinking...</span>
        </div>
        <div class="message-bubble typing-bubble" aria-label="Assistant is typing">
          <span class="typing-dot"></span>
          <span class="typing-dot"></span>
          <span class="typing-dot"></span>
        </div>
      </div>`;
    inner.appendChild(div);
    scrollToBottom(true);
  }

  function removeTypingIndicator() {
    const node = document.getElementById('typingIndicator');
    if (node) node.remove();
  }

  function ensureMessagesInner() {
    let inner = document.getElementById('messagesInner');
    if (!inner) {
      el.messages.innerHTML = '<div class="messages-inner" id="messagesInner"></div>';
      inner = document.getElementById('messagesInner');
      el.suggestions.classList.add('hidden');
    }
    return inner;
  }

  function appendMessageToDOM(msg) {
    const inner = ensureMessagesInner();
    const wrapper = document.createElement('div');
    wrapper.innerHTML = buildMessageHTML(msg);
    const node = wrapper.firstElementChild;
    inner.appendChild(node);
    scrollToBottom(true);
  }

  function scrollToBottom(smooth) {
    requestAnimationFrame(() => {
      const behavior = smooth ? 'smooth' : 'auto';
      el.messages.scrollTo({ top: el.messages.scrollHeight, behavior });
    });
  }

  function updateSettingsStatus() {
    const configured = isApiConfigured();
    if (configured) {
      el.settingsStatus.textContent = 'Gemini';
      el.settingsStatus.classList.add('connected');
      el.settingsStatus.title = 'Gemini connected (key found in .env)';
    } else if (serverStatus.ok && !serverStatus.hasApiKey) {
      el.settingsStatus.textContent = 'No key';
      el.settingsStatus.classList.remove('connected');
      el.settingsStatus.title = 'Server running but GEMINI_API_KEY is missing';
    } else {
      el.settingsStatus.textContent = 'Offline';
      el.settingsStatus.classList.remove('connected');
      el.settingsStatus.title = 'Local server not connected';
    }
  }

  function setGeneratingState(generating) {
    isGenerating = generating;
    el.sendBtn.classList.toggle('stop', generating);
    if (generating) {
      el.sendBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect x="7" y="7" width="10" height="10" rx="1.5"></rect>
        </svg>`;
      el.sendBtn.setAttribute('aria-label', 'Stop generating');
      el.sendBtn.title = 'Stop generating';
      el.sendBtn.disabled = false;
      el.messageInput.disabled = true;
      el.messageInput.placeholder = 'ravxxAI is thinking...';
    } else {
      el.sendBtn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M7 11L12 6L17 11" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M12 18V7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`;
      el.sendBtn.setAttribute('aria-label', 'Send message');
      el.sendBtn.title = 'Send message';
      el.messageInput.disabled = false;
      el.messageInput.placeholder = 'Message ravxxAI...';
      syncSendButton();
      el.messageInput.focus();
    }
  }

  function syncSendButton() {
    if (isGenerating) return;
    const hasText = el.messageInput.value.trim().length > 0;
    el.sendBtn.disabled = !hasText;
  }


  // --------------------------------------------------
  // API (calls local server -> Gemini)
  // --------------------------------------------------
  async function generateAssistantReply(chat) {
    const settings = getSettings();

    // Send recent conversation history (limit to keep payload reasonable)
    const history = chat.messages
      .filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-30)
      .map(m => ({ role: m.role, content: m.content }));

    const payload = {
      messages: history,
      model: (settings.model || 'gemini-4-hydrogen').trim(),
      temperature: Number(settings.temperature),
      systemPrompt: (settings.systemPrompt || '').trim()
    };
    if (!Number.isFinite(payload.temperature)) payload.temperature = 0.7;

    // Include access password only when one is set (needed for hosted deployments; harmless locally)
    const accessPassword = getAccessPassword();
    if (accessPassword) payload.accessPassword = accessPassword;

    abortController = new AbortController();

    let response;
    try {
      response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: abortController.signal
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw { type: 'aborted' };
      }
      // Common case: opened index.html directly instead of running server
      throw {
        type: 'network',
        message: 'Could not reach the local server. Make sure you started it with "node server.js" and opened http://localhost:3000 (not by double-clicking index.html).'
      };
    }

    let data = null;
    try {
      data = await response.json();
    } catch (e) {
      // ignore
    }

    if (!response.ok) {
      const msg = (data && (data.error || data.message)) || `Server error (HTTP ${response.status}).`;
      throw {
        type: 'api',
        message: String(msg),
        status: response.status,
        passwordRequired: !!(data && data.passwordRequired)
      };
    }

    const reply = data && typeof data.reply === 'string' ? data.reply.trim() : '';
    if (!reply) {
      throw { type: 'api', message: 'The server returned an empty reply.' };
    }
    return {
      reply,
      modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : (typeof data.model === 'string' ? data.model : ''),
      fallbackUsed: !!data.fallbackUsed
    };
  }

  // --------------------------------------------------
  // Send flow
  // --------------------------------------------------
  async function handleSend() {
    if (isGenerating) {
      if (abortController) abortController.abort();
      return;
    }

    const originalInput = el.messageInput.value;
    const text = originalInput.trim();
    if (!text) return;

    // If the server requires an access password, make sure one is entered first.
    if (serverStatus.passwordRequired && !getAccessPassword()) {
      showToast('This site needs an access password. Open Settings to enter it.');
      openSettings();
      if (el.accessPasswordInput) {
        setTimeout(() => el.accessPasswordInput.focus(), 120);
      }
      return;
    }

    const chat = ensureActiveChat();
    const previousTitle = chat.title;

    const userMsg = {
      id: uid(),
      role: 'user',
      content: text,
      createdAt: now()
    };
    chat.messages.push(userMsg);

    const userCount = chat.messages.filter(m => m.role === 'user').length;
    if (userCount === 1) {
      chat.title = getChatTitleFromMessage(text);
    }
    touchChat(chat);
    saveState();

    el.messageInput.value = '';
    autoResizeTextarea();
    syncSendButton();
    renderChatList();
    renderActiveChat();
    scrollToBottom(true);

    setGeneratingState(true);
    appendTypingIndicator();

    abortController = new AbortController();

    try {
      const result = await generateAssistantReply(chat);
      const replyText = result && typeof result.reply === 'string' ? result.reply : '';

      if (abortController && abortController.signal.aborted) {
        throw { type: 'aborted' };
      }

      removeTypingIndicator();
      const assistantMsg = {
        id: uid(),
        role: 'assistant',
        content: replyText,
        createdAt: now()
      };
      chat.messages.push(assistantMsg);
      touchChat(chat);
      saveState();
      appendMessageToDOM(assistantMsg);
      renderChatList();
      el.chatSubtitle.textContent = chat.messages.length + ' messages · Saved locally';
      if (result && result.fallbackUsed) {
        showToast('Primary model was busy. A backup model answered.');
      }
    } catch (err) {
      removeTypingIndicator();

      if (err && err.type === 'aborted') {
        const interruptedMsg = {
          id: uid(),
          role: 'assistant',
          content: '_Response stopped._',
          createdAt: now()
        };
        chat.messages.push(interruptedMsg);
        touchChat(chat);
        saveState();
        appendMessageToDOM(interruptedMsg);
        renderChatList();
        showToast('Response stopped');
      } else if (err && (err.status === 401 || err.passwordRequired)) {
        // Access password errors are transient: never save them in the chat thread.
        const failedIndex = chat.messages.findIndex(m => m && m.id === userMsg.id);
        if (failedIndex !== -1) chat.messages.splice(failedIndex, 1);
        if (previousTitle !== undefined) chat.title = previousTitle;
        saveState();
        renderChatList();
        renderActiveChat();

        // Restore the message so the user can retry after entering the password.
        el.messageInput.value = originalInput;
        autoResizeTextarea();
        syncSendButton();

        serverStatus.passwordRequired = true;
        renderServerStatus();
        showToast((err && err.message) ? err.message : 'Access password required. Please enter the correct password to continue.');

        openSettings();
        if (el.accessPasswordField) el.accessPasswordField.style.display = '';
        if (el.accessPasswordInput) {
          setTimeout(() => {
            el.accessPasswordInput.focus();
            el.accessPasswordInput.select();
          }, 120);
        }
      } else {
        const message = (err && err.message) ? err.message : 'Something went wrong while getting a response.';
        chat.messages.push({
          id: uid(),
          role: 'assistant',
          content: message,
          createdAt: now(),
          error: true,
          status: err && err.status
        });
        touchChat(chat);
        saveState();

        const inner = ensureMessagesInner();
        const div = document.createElement('div');
        div.className = 'message assistant';
        div.innerHTML = `
          <div class="message-avatar" aria-hidden="true">${assistantAvatarSvg()}</div>
          <div class="message-body">
            <div class="message-meta">
              <span class="message-name">ravxxAI</span>
              <span class="message-time">${escapeHtml(formatTime(now()))}</span>
            </div>
            <div class="message-bubble error">
              <div class="error-title">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                <span>Could not get a response</span>
              </div>
              <div class="error-text">${escapeHtml(message)}</div>
              <div class="error-hint">${(err && (err.status === 503 || err.status === 504 || err.isTimeout))
                ? 'This is usually temporary. Please wait a moment and try again.'
                : 'Please try again. If the problem keeps happening, make sure the local server is running.'}</div>
            </div>
          </div>`;
        inner.appendChild(div);
        scrollToBottom(true);
        renderChatList();
      }
    } finally {
      abortController = null;
      setGeneratingState(false);
      refreshServerStatus(); // update status after attempts
    }
  }

  // --------------------------------------------------
  // Settings modal
  // --------------------------------------------------
  function openSettings() {
    const s = getSettings();
    el.modelInput.value = s.model || 'gemini-4-hydrogen';
    el.tempInput.value = String(s.temperature ?? 0.7);
    el.tempValue.textContent = String(Number(el.tempInput.value).toFixed(1));
    el.systemPromptInput.value = s.systemPrompt || '';
    if (el.accessPasswordInput) el.accessPasswordInput.value = getAccessPassword();
    renderServerStatus();
    refreshServerStatus();
    el.settingsModal.classList.add('visible');
    el.settingsModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => el.modelInput.focus(), 50);
  }

  function closeSettings() {
    el.settingsModal.classList.remove('visible');
    el.settingsModal.setAttribute('aria-hidden', 'true');
    releaseBodyScroll();
  }

  function saveSettings() {
    const model = el.modelInput.value.trim() || DEFAULT_SETTINGS.model;
    let temperature = parseFloat(el.tempInput.value);
    if (!Number.isFinite(temperature)) temperature = 0.7;
    temperature = Math.max(0, Math.min(2, temperature));
    const systemPrompt = el.systemPromptInput.value.trim();

    state.settings = {
      model,
      temperature,
      systemPrompt
    };
    saveState();
    if (el.accessPasswordInput) {
      setAccessPassword(el.accessPasswordInput.value.trim());
    }
    updateSettingsStatus();
    closeSettings();
    const chat = getActiveChat();
    if (!chat || chat.messages.length === 0) {
      renderActiveChat();
    }
    showToast('Settings saved.', 'success');
  }

  function releaseBodyScroll() {
    const anyOpen = el.settingsModal.classList.contains('visible') || el.renameModal.classList.contains('visible');
    if (!anyOpen) document.body.style.overflow = '';
  }

  // --------------------------------------------------
  // Rename modal
  // --------------------------------------------------
  let renameTargetId = null;

  function openRenameModal(chatId) {
    const chat = state.chats.find(c => c.id === chatId);
    if (!chat) return;
    renameTargetId = chatId;
    el.renameInput.value = chat.title || '';
    el.renameModal.classList.add('visible');
    el.renameModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      el.renameInput.focus();
      el.renameInput.select();
    }, 50);
  }

  function closeRenameModal() {
    el.renameModal.classList.remove('visible');
    el.renameModal.setAttribute('aria-hidden', 'true');
    renameTargetId = null;
    releaseBodyScroll();
  }

  function commitRename() {
    if (!renameTargetId) return;
    const val = el.renameInput.value.trim();
    if (!val) {
      el.renameInput.focus();
      return;
    }
    renameChat(renameTargetId, val);
    closeRenameModal();
  }

  // --------------------------------------------------
  // Sidebar mobile
  // --------------------------------------------------
  function openSidebarMobile() {
    el.sidebar.classList.add('open');
    el.sidebarOverlay.classList.add('visible');
  }
  function closeSidebarMobile() {
    el.sidebar.classList.remove('open');
    el.sidebarOverlay.classList.remove('visible');
  }

  // --------------------------------------------------
  // Textarea auto-resize
  // --------------------------------------------------
  function autoResizeTextarea() {
    const ta = el.messageInput;
    ta.style.height = 'auto';
    const max = 220;
    const next = Math.min(ta.scrollHeight, max);
    ta.style.height = next + 'px';
    ta.style.overflowY = ta.scrollHeight > max ? 'auto' : 'hidden';
  }

  // --------------------------------------------------
  // Events
  // --------------------------------------------------
  function bindEvents() {
    if (el.themeToggleBtn) {
      el.themeToggleBtn.addEventListener('click', toggleTheme);
    }

    // Copy button for code blocks (event delegation)
    el.messages.addEventListener('click', async (e) => {
      const btn = e.target.closest('.copy-code-btn');
      if (!btn) return;
      const codeEl = btn.closest('.code-block') ? btn.closest('.code-block').querySelector('pre code') : null;
      const text = codeEl ? codeEl.textContent : '';
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = 'Copied!';
        btn.classList.add('copied');
        setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('copied'); }, 1600);
      } catch (err) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          btn.textContent = 'Copied!';
          btn.classList.add('copied');
          setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('copied'); }, 1600);
        } catch (e2) {
          showToast('Could not copy code');
        }
        document.body.removeChild(ta);
      }
    });

    el.newChatBtn.addEventListener('click', () => {
      if (isGenerating) { showToast('Wait for the current response to finish'); return; }
      createChat('');
      renderChatList();
      renderActiveChat();
      closeSidebarMobile();
      el.messageInput.focus();
    });

    el.mobileMenuBtn.addEventListener('click', openSidebarMobile);
    el.sidebarCloseMobile.addEventListener('click', closeSidebarMobile);
    el.sidebarOverlay.addEventListener('click', closeSidebarMobile);

    el.chatList.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.stopPropagation();
        const id = actionBtn.getAttribute('data-chat-id');
        const action = actionBtn.getAttribute('data-action');
        if (action === 'delete') {
          if (isGenerating && id === activeChatId) { showToast('Stop the current response before deleting this chat'); return; }
          const chat = state.chats.find(c => c.id === id);
          const name = chat ? chat.title : 'this chat';
          if (window.confirm(`Delete "${name}"? This cannot be undone.`)) {
            deleteChat(id);
          }
          return;
        }
        if (action === 'rename') { openRenameModal(id); return; }
      }
      const item = e.target.closest('.chat-item[data-chat-id]');
      if (item) {
        const id = item.getAttribute('data-chat-id');
        if (id && id !== activeChatId) {
          if (isGenerating) { showToast('Wait for the current response to finish'); return; }
          setActiveChat(id);
        } else {
          closeSidebarMobile();
        }
      }
    });

    el.chatList.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) return;
      const item = e.target.closest('.chat-item[data-chat-id]');
      if (item) {
        e.preventDefault();
        const id = item.getAttribute('data-chat-id');
        if (id && id !== activeChatId) {
          if (isGenerating) { showToast('Wait for the current response to finish'); return; }
          setActiveChat(id);
        }
      }
    });

    el.composerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      handleSend();
    });

    el.messageInput.addEventListener('input', () => {
      autoResizeTextarea();
      syncSendButton();
    });

    el.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!isGenerating && el.messageInput.value.trim()) {
          handleSend();
        }
      }
    });

    el.suggestions.addEventListener('click', (e) => {
      const chip = e.target.closest('.suggestion-chip[data-prompt]');
      if (!chip) return;
      const prompt = chip.getAttribute('data-prompt') || '';
      if (!prompt) return;
      el.messageInput.value = prompt;
      autoResizeTextarea();
      syncSendButton();
      handleSend();
    });

    el.renameChatBtn.addEventListener('click', () => {
      const chat = getActiveChat();
      if (!chat) { showToast('Start a chat first'); return; }
      openRenameModal(chat.id);
    });

    el.deleteChatBtn.addEventListener('click', () => {
      const chat = getActiveChat();
      if (!chat) { showToast('No chat to delete'); return; }
      if (isGenerating) { showToast('Stop the current response before deleting this chat'); return; }
      if (window.confirm(`Delete "${chat.title}"? This cannot be undone.`)) {
        deleteChat(chat.id);
      }
    });

    el.openSettingsBtn.addEventListener('click', openSettings);
    el.closeSettingsBtn.addEventListener('click', closeSettings);
    el.cancelSettingsBtn.addEventListener('click', closeSettings);
    el.saveSettingsBtn.addEventListener('click', saveSettings);
    el.settingsModal.addEventListener('click', (e) => {
      if (e.target === el.settingsModal) closeSettings();
    });

    el.tempInput.addEventListener('input', () => {
      el.tempValue.textContent = String(Number(el.tempInput.value).toFixed(1));
    });

    el.clearAllBtn.addEventListener('click', clearAllChats);

    el.closeRenameBtn.addEventListener('click', closeRenameModal);
    el.cancelRenameBtn.addEventListener('click', closeRenameModal);
    el.saveRenameBtn.addEventListener('click', commitRename);
    el.renameModal.addEventListener('click', (e) => {
      if (e.target === el.renameModal) closeRenameModal();
    });
    el.renameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitRename();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el.renameModal.classList.contains('visible')) { closeRenameModal(); return; }
        if (el.settingsModal.classList.contains('visible')) { closeSettings(); return; }
        if (el.sidebar.classList.contains('open')) { closeSidebarMobile(); return; }
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth > 800) closeSidebarMobile();
      }, 100);
    });
  }

  // --------------------------------------------------
  // Init
  // --------------------------------------------------
  function init() {
    initTheme();

    if (!state.chats.length) {
      const welcomeChat = createChat('');
      welcomeChat.title = 'New chat';
      saveState();
    }

    if (!activeChatId || !state.chats.find(c => c.id === activeChatId)) {
      activeChatId = state.chats[0].id;
      saveState();
    }

    bindEvents();
    renderChatList();
    renderActiveChat();
    autoResizeTextarea();
    syncSendButton();
    refreshServerStatus();

    window.__ravxxAI = {
      getState: () => clone(state),
      newChat: () => { createChat(''); renderChatList(); renderActiveChat(); }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
