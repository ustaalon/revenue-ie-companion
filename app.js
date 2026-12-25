(function () {
  "use strict";

  var storageKey = "copilot-agent-studio-v1";
  var apiBase = window.location.protocol === "file:" ? "http://127.0.0.1:3210" : "";
  var state = loadState();
  var attachments = [];
  var pending = false;
  var currentController = null;
  var elements = {
    messages: document.getElementById("messages"),
    composer: document.getElementById("composer"),
    input: document.getElementById("message-input"),
    conversationList: document.getElementById("conversation-list"),
    recentConversationsSection: document.getElementById("recent-conversations-section"),
    chatColumn: document.querySelector(".chat-column"),
    viewTitle: document.getElementById("view-title"),
    settingsButton: document.getElementById("settings-button")
  };

  initialise();

  function initialise() {
    renderConversationList();
    renderMessages();
    bindNavigation();
    window.addEventListener("popstate", routeFromLocation);
    elements.composer.addEventListener("submit", sendMessage);
    elements.input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); elements.composer.requestSubmit(); }
    });
    document.getElementById("new-chat").addEventListener("click", newConversation);
    document.getElementById("attach-context").addEventListener("click", function () {
      document.getElementById("file-input").click();
    });
    document.getElementById("file-input").addEventListener("change", addFiles);
    elements.composer.addEventListener("dragover", handleDragOver);
    elements.composer.addEventListener("dragleave", handleDragLeave);
    elements.composer.addEventListener("drop", handleDrop);
    initialiseTheme();
    elements.settingsButton.addEventListener("click", showSettings);
    document.getElementById("back-to-chat").addEventListener("click", showChat);
    document.querySelectorAll("[data-theme-choice]").forEach(function (button) {
      button.addEventListener("click", function () {
        var theme = button.dataset.themeChoice;
        localStorage.setItem("revenue-tax-desk-theme", theme);
        applyTheme(theme);
      });
    });
    routeFromLocation();
    checkHealth();
    bindFeatures();
  }

  function bindFeatures() {
    document.getElementById("stop-button").addEventListener("click", stopGeneration);
    document.getElementById("conversation-search").addEventListener("input", renderConversationList);
    document.getElementById("starter-prompts").addEventListener("click", function (event) {
      var button = event.target.closest("button[data-prompt]");
      if (!button) return;
      elements.input.value = button.dataset.prompt;
      elements.input.focus();
    });
    document.getElementById("export-chat").addEventListener("click", exportConversation);
    document.getElementById("print-chat").addEventListener("click", function () { window.print(); });
    document.getElementById("show-shortcuts").addEventListener("click", function () { openDialog("shortcuts-dialog"); });
    document.getElementById("menu-toggle").addEventListener("click", function () {
      var open = document.body.classList.toggle("menu-open");
      document.getElementById("menu-toggle").setAttribute("aria-expanded", String(open));
    });
    document.getElementById("clear-data").addEventListener("click", clearAllData);
    document.getElementById("copy-diagnostics").addEventListener("click", copyDiagnostics);
    document.addEventListener("keydown", handleShortcut);
    if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
      navigator.serviceWorker.register("/sw.js").catch(function () {});
    }
  }

  function closeMenu() {
    document.body.classList.remove("menu-open");
    document.getElementById("menu-toggle").setAttribute("aria-expanded", "false");
  }

  function openDialog(id) {
    var dialog = document.getElementById(id);
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
  }

  function handleShortcut(event) {
    var tag = (event.target && event.target.tagName || "").toLowerCase();
    var typing = tag === "input" || tag === "textarea" || tag === "select" || (event.target && event.target.isContentEditable);
    if (event.key === "Escape" && pending) { stopGeneration(); return; }
    if (event.altKey && event.key.toLowerCase() === "n") { event.preventDefault(); newConversation(); elements.input.focus(); return; }
    if (typing || event.ctrlKey || event.metaKey) return;
    if (event.key === "/") { event.preventDefault(); showChat(); elements.input.focus(); }
    if (event.key === "?") { event.preventDefault(); openDialog("shortcuts-dialog"); }
  }

  function setStatus(text) {
    var status = document.getElementById("settings-status");
    if (status) status.textContent = text;
  }

  function clearAllData() {
    if (!window.confirm("Delete all conversations, planner entries, and settings stored in this browser?")) return;
    Object.keys(localStorage).forEach(function (key) {
      if (key === storageKey || key === "revenue-tax-desk-theme" || key.indexOf("revenue-companion-") === 0) localStorage.removeItem(key);
    });
    window.location.assign("/");
  }

  function copyDiagnostics() {
    fetch(apiUrl("/api/health")).then(function (response) { return response.json(); }).catch(function () { return {}; }).then(function (health) {
      var report = JSON.stringify({
        app: "Revenue Companion",
        version: health.version || "unknown",
        copilotCliFound: health.copilot,
        conversations: state.conversations.filter(function (item) { return item.messages.length; }).length,
        theme: document.documentElement.dataset.theme,
        userAgent: navigator.userAgent
      }, null, 2);
      var done = function () { setStatus("Diagnostics copied. They contain no conversation content."); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(report).then(done, function () { setStatus(report); });
      else setStatus(report);
    });
  }

  function exportConversation() {
    var conversation = currentConversation();
    if (!conversation.messages.length) return;
    var lines = ["# " + conversation.title, "", "_Exported from Revenue Companion. Not official Revenue advice._", ""];
    conversation.messages.forEach(function (message) {
      lines.push("## " + (message.role === "user" ? "You" : "Revenue Companion"), "", message.content, "");
    });
    var blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = (conversation.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "conversation") + ".md";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
  }

  function checkHealth() {
    fetch(apiUrl("/api/health")).then(function (response) { return response.json(); }).then(function (health) {
      var banner = document.getElementById("health-banner");
      if (!banner || health.copilot) return;
      banner.textContent = "GitHub Copilot CLI was not found. Install it and sign in (run `copilot` once), then reload this page.";
      banner.hidden = false;
    }).catch(function () {});
  }

  function initialiseTheme() {
    var theme = localStorage.getItem("revenue-tax-desk-theme") || "system";
    applyTheme(theme);
    if (window.matchMedia) {
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
        if ((localStorage.getItem("revenue-tax-desk-theme") || "system") === "system") applyTheme("system");
      });
    }
  }

  function applyTheme(theme) {
    var dark = theme === "dark" || (theme === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelectorAll("[data-theme-choice]").forEach(function (button) {
      var selected = button.dataset.themeChoice === theme;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  function bindNavigation() {
    document.querySelectorAll(".nav-item").forEach(function (button) {
      button.addEventListener("click", function () {
        var view = button.dataset.view;
        if (view === "tools") { showTools(); return; }
        activateView(view);
        if (view === "chat" && window.location.pathname !== "/") window.history.pushState({}, "", "/");
        closeMenu();
      });
    });
  }

  function activateView(view) {
    var titles = { chat: "Chat", tools: "Planner", settings: "Settings" };
    document.querySelectorAll(".nav-item").forEach(function (item) { item.classList.toggle("active", item.dataset.view === view); });
    document.querySelectorAll(".view").forEach(function (item) { item.classList.toggle("active", item.id === view + "-view"); });
    elements.viewTitle.textContent = titles[view] || "Chat";
    document.body.dataset.view = view;
  }

  function showTools(navigate) {
    activateView("tools");
    if (navigate !== false && window.location.pathname !== "/tools/") window.history.pushState({}, "", "/tools/");
    closeMenu();
  }

  function routeFromLocation() {
    var path = window.location.pathname;
    if (path === "/settings" || path === "/settings/") {
      showSettings(false);
      return;
    }
    if (path === "/tools" || path === "/tools/") {
      showTools(false);
      return;
    }
    var match = path.match(/^\/chat\/([^/]+)\/?$/);
    if (match) {
      var conversation = state.conversations.find(function (item) { return item.id === decodeURIComponent(match[1]); });
      if (conversation) {
        state.activeConversationId = conversation.id;
        renderConversationList();
        renderMessages();
      }
    }
    showChat(false);
  }

  function renderMessages() {
    elements.messages.innerHTML = "";
    var conversation = currentConversation();
    if (!conversation.messages.length) {
      elements.chatColumn.classList.add("empty");
      return;
    }
    elements.chatColumn.classList.remove("empty");
    conversation.messages.forEach(function (message, index) {
      addMessage(message.role, message.content, { isLast: index === conversation.messages.length - 1 });
    });
  }

  function addMessage(role, content, options) {
    options = options || {};
    var wrapper = document.createElement("div");
    wrapper.className = "message " + role;
    var body = document.createElement("div");
    var meta = document.createElement("div");
    meta.className = "message-meta";
    meta.textContent = role === "user" ? "You" : "Revenue Companion";
    var bubble = document.createElement("div");
    bubble.className = "message-bubble";
    if (role === "assistant") bubble.innerHTML = renderMarkdown(content);
    else bubble.textContent = content;
    body.appendChild(meta); body.appendChild(bubble);
    if (role === "assistant" && !options.streaming) decorateAnswer(body, content, options.isLast);
    if (role === "assistant") {
      var avatar = document.createElement("div");
      avatar.className = "agent-avatar";
      avatar.textContent = "RC";
      wrapper.appendChild(avatar); wrapper.appendChild(body);
    } else { wrapper.appendChild(body); }
    elements.messages.appendChild(wrapper);
    elements.messages.scrollTop = elements.messages.scrollHeight;
    return { wrapper: wrapper, bubble: bubble };
  }

  function extractLinks(content) {
    var found = [];
    (String(content).match(/https?:\/\/[^\s)\]>"'`]+/g) || []).forEach(function (raw) {
      var cleaned = raw.replace(/[.,;:!?]+$/, "");
      try {
        var url = new URL(cleaned);
        if ((url.protocol === "https:" || url.protocol === "http:") && found.indexOf(url.href) < 0) found.push(url.href);
      } catch (error) { /* ignore malformed URLs */ }
    });
    return found.slice(0, 6);
  }

  function decorateAnswer(body, content, isLast) {
    var links = extractLinks(content);
    if (links.length) {
      var sources = document.createElement("div");
      sources.className = "message-sources";
      var label = document.createElement("span");
      label.textContent = "Sources:";
      sources.appendChild(label);
      links.forEach(function (href) {
        var anchor = document.createElement("a");
        anchor.href = href;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.textContent = new URL(href).hostname.replace(/^www\./, "") + new URL(href).pathname.replace(/\/$/, "").slice(0, 40);
        sources.appendChild(anchor);
      });
      body.appendChild(sources);
    }
    var actions = document.createElement("div");
    actions.className = "message-actions";
    var copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copy";
    copy.addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(content).then(function () { copy.textContent = "Copied"; });
    });
    actions.appendChild(copy);
    if (isLast) {
      var retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "Retry";
      retry.addEventListener("click", retryLast);
      actions.appendChild(retry);
    }
    body.appendChild(actions);
    var note = document.createElement("p");
    note.className = "answer-note";
    note.textContent = "Unofficial guidance. Verify on revenue.ie before acting.";
    body.appendChild(note);
  }

  async function sendMessage(event) {
    event.preventDefault();
    var content = elements.input.value.trim();
    if (!content || pending) return;
    var sensitive = window.RevenueRedact ? window.RevenueRedact.types(content) : [];
    if (!sensitive.length) { startSend(content, false); return; }
    document.getElementById("redact-detail").textContent = "Your message appears to contain: " + sensitive.join(", ") + ".";
    var dialog = document.getElementById("redact-dialog");
    dialog.addEventListener("close", function handler() {
      dialog.removeEventListener("close", handler);
      if (dialog.returnValue === "mask") startSend(window.RevenueRedact.mask(content), false);
      else if (dialog.returnValue === "send") startSend(content, false);
    });
    openDialog("redact-dialog");
  }

  function setPending(value) {
    pending = value;
    document.getElementById("stop-button").hidden = !value;
    document.getElementById("send-button").hidden = value;
  }

  function retryLast() {
    if (pending) return;
    var conversation = currentConversation();
    while (conversation.messages.length && conversation.messages[conversation.messages.length - 1].role === "assistant") conversation.messages.pop();
    var last = conversation.messages[conversation.messages.length - 1];
    if (!last) return;
    saveState();
    renderMessages();
    startSend(last.content, true);
  }

  function stopGeneration() {
    if (currentController) currentController.abort();
  }

  async function startSend(content, isRetry) {
    setPending(true);
    var conversation = currentConversation();
    if (!isRetry) {
      elements.input.value = "";
      elements.chatColumn.classList.remove("empty");
      addMessage("user", content);
      conversation.messages.push({ role: "user", content: content });
      if (conversation.title === "New conversation") conversation.title = content.slice(0, 42);
      saveState();
      window.history.replaceState({}, "", conversationPath(conversation.id));
    }
    var filesForRequest = attachments.slice();
    attachments = [];
    renderAttachments();
    var typing = addTypingIndicator();
    var result = await streamResponse(content, filesForRequest, typing);
    typing.remove();
    if (result.live) result.live.wrapper.remove();
    addMessage("assistant", result.text, { isLast: true });
    conversation.messages.push({ role: "assistant", content: result.text });
    saveState();
    setPending(false);
  }

  async function streamResponse(content, filesForRequest, typing) {
    var controller = new AbortController();
    currentController = controller;
    var partial = "";
    var live = null;
    var requestBody = {
      message: content,
      history: currentConversation().messages,
      attachments: filesForRequest,
      contextFiles: state.contextFiles,
      taxYear: window.RevenueTools ? window.RevenueTools.getTaxYear() : ""
    };
    function showPartial(text) {
      partial += text;
      if (!live) { typing.remove(); live = addMessage("assistant", "", { streaming: true }); }
      live.bubble.innerHTML = renderMarkdown(partial);
      elements.messages.scrollTop = elements.messages.scrollHeight;
    }
    try {
      var response = await fetch(apiUrl("/api/chat/stream"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
      if (!response.ok || !response.body) {
        var errorPayload = await response.json().catch(function () { return {}; });
        throw new Error(errorPayload.error || "Copilot CLI returned HTTP " + response.status);
      }
      var reader = response.body.getReader();
      var decoder = new TextDecoder();
      var buffer = "";
      var finalReply = null;
      while (true) {
        var step = await reader.read();
        if (step.done) break;
        buffer += decoder.decode(step.value, { stream: true });
        var lines = buffer.split("\n");
        buffer = lines.pop();
        for (var i = 0; i < lines.length; i += 1) {
          if (!lines[i].trim()) continue;
          var event = JSON.parse(lines[i]);
          if (event.type === "chunk") showPartial(event.text);
          else if (event.type === "done") finalReply = event.reply;
          else if (event.type === "error") throw new Error(event.error);
        }
      }
      return { text: finalReply || partial || "Copilot CLI returned no reply.", live: live };
    } catch (error) {
      if (controller.signal.aborted) {
        return { text: (partial ? partial.trim() + "\n\n" : "") + "_(Generation stopped.)_", live: live };
      }
      return { text: "Copilot CLI request failed: " + error.message + ". Open http://127.0.0.1:3210 and try again.", live: live };
    } finally {
      currentController = null;
    }
  }

  function addTypingIndicator() {
    var wrapper = document.createElement("div");
    wrapper.className = "message assistant typing";
    wrapper.innerHTML = '<div class="agent-avatar">RC</div><div><div class="message-meta">Revenue Companion</div><div class="message-bubble typing-bubble" aria-label="Revenue Companion is typing"><span></span><span></span><span></span></div></div>';
    elements.messages.appendChild(wrapper);
    elements.messages.scrollTop = elements.messages.scrollHeight;
    return wrapper;
  }

  function apiUrl(path) {
    return apiBase + path;
  }

  function renderMarkdown(value) {
    var lines = String(value).split(/\r?\n/);
    var html = "";
    var paragraph = [];
    var listType = null;

    function closeParagraph() {
      if (!paragraph.length) return;
      html += "<p>" + paragraph.map(inlineMarkdown).join("<br>") + "</p>";
      paragraph = [];
    }

    function closeList() {
      if (listType) {
        html += "</" + listType + ">";
        listType = null;
      }
    }

    lines.forEach(function (line) {
      var heading = line.match(/^\s*(#{1,3})\s+(.+)$/);
      var unordered = line.match(/^\s*[-*]\s+(.+)$/);
      var ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
      if (!line.trim()) {
        closeParagraph();
        closeList();
      } else if (heading) {
        closeParagraph();
        closeList();
        var level = heading[1].length;
        html += "<h" + level + ">" + inlineMarkdown(heading[2]) + "</h" + level + ">";
      } else if (unordered || ordered) {
        closeParagraph();
        var nextType = unordered ? "ul" : "ol";
        if (listType !== nextType) {
          closeList();
          listType = nextType;
          html += "<" + listType + ">";
        }
        html += "<li>" + inlineMarkdown((unordered || ordered)[1]) + "</li>";
      } else {
        closeList();
        paragraph.push(line);
      }
    });
    closeParagraph();
    closeList();
    return html;
  }

  function inlineMarkdown(value) {
    var text = escapeHtml(value);
    text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)<>"]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    text = text.replace(/(^|[^\*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
    return text;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function addFiles(event) {
    addFileList(Array.prototype.slice.call(event.target.files || []));
    event.target.value = "";
  }

  function handleDragOver(event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    elements.composer.classList.add("drag-active");
  }

  function handleDragLeave(event) {
    if (!elements.composer.contains(event.relatedTarget)) elements.composer.classList.remove("drag-active");
  }

  function handleDrop(event) {
    event.preventDefault();
    elements.composer.classList.remove("drag-active");
    addFileList(Array.prototype.slice.call(event.dataTransfer.files || []));
  }

  function addFileList(files) {
    files.forEach(function (file) {
      if (file.size > 5 * 1024 * 1024) {
        window.alert(file.name + " is larger than 5 MB and was not attached.");
        return;
      }
      if (attachments.some(function (item) { return item.name === file.name; })) return;
      var reader = new FileReader();
      reader.onload = function () {
        attachments.push({ name: file.name, type: file.type || "application/octet-stream", data: reader.result });
        renderAttachments();
      };
      reader.readAsDataURL(file);
    });
  }

  function renderAttachments() {
    var target = document.getElementById("attachment-list");
    target.innerHTML = "";
    attachments.forEach(function (file, index) {
      var chip = document.createElement("div");
      chip.className = "attachment-chip";
      var label = document.createElement("span");
      label.title = file.name;
      label.textContent = file.name;
      var remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", "Remove " + file.name);
      remove.textContent = "×";
      remove.addEventListener("click", function () {
        attachments.splice(index, 1);
        renderAttachments();
      });
      chip.appendChild(label);
      chip.appendChild(remove);
      target.appendChild(chip);
    });
  }

  function renderConversationList() {
    elements.conversationList.innerHTML = "";
    var query = (document.getElementById("conversation-search").value || "").trim().toLowerCase();
    var savedConversations = state.conversations.filter(function (conversation) {
      if (!conversation.messages.length) return false;
      if (!query) return true;
      return conversation.title.toLowerCase().indexOf(query) >= 0 || conversation.messages.some(function (message) { return message.content.toLowerCase().indexOf(query) >= 0; });
    });
    elements.recentConversationsSection.hidden = state.conversations.every(function (conversation) { return !conversation.messages.length; });
    savedConversations.slice().reverse().forEach(function (conversation) {
      var row = document.createElement("div");
      row.className = "conversation-row";
      var item = document.createElement("button");
      item.type = "button";
      item.className = "conversation-item" + (conversation.id === state.activeConversationId ? " active" : "");
      item.textContent = conversation.title;
      var date = document.createElement("small");
      date.textContent = conversation.messages.length + (conversation.messages.length === 1 ? " message" : " messages");
      item.appendChild(date);
      item.addEventListener("click", function () {
        state.activeConversationId = conversation.id;
        saveState();
        renderMessages();
        showChat(true);
        closeMenu();
      });
      var rename = document.createElement("button");
      rename.type = "button";
      rename.className = "icon-action";
      rename.setAttribute("aria-label", "Rename " + conversation.title);
      rename.textContent = "✎";
      rename.addEventListener("click", function () {
        var title = window.prompt("Rename conversation", conversation.title);
        if (title && title.trim()) { conversation.title = title.trim().slice(0, 80); saveState(); }
      });
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-action";
      remove.setAttribute("aria-label", "Delete " + conversation.title);
      remove.textContent = "🗑";
      remove.addEventListener("click", function () {
        if (!window.confirm("Delete this conversation?")) return;
        state.conversations = state.conversations.filter(function (other) { return other !== conversation; });
        if (!state.conversations.length) state.conversations.push(createConversation());
        if (state.activeConversationId === conversation.id) {
          state.activeConversationId = state.conversations[state.conversations.length - 1].id;
          renderMessages();
          window.history.replaceState({}, "", "/");
        }
        saveState();
      });
      row.appendChild(item);
      row.appendChild(rename);
      row.appendChild(remove);
      elements.conversationList.appendChild(row);
    });
  }

  function newConversation() {
    if (!currentConversation().messages.length) {
      showChat();
      return;
    }
    var conversation = createConversation();
    state.conversations.push(conversation);
    state.activeConversationId = conversation.id;
    renderMessages();
    renderConversationList();
    showChat();
  }
  function showChat(navigate) {
    activateView("chat");
    if (navigate !== false) {
      var path = currentConversation().messages.length ? conversationPath(currentConversation().id) : "/";
      if (window.location.pathname !== path) window.history.pushState({}, "", path);
    }
  }
  function showSettings(navigate) {
    activateView("settings");
    if (navigate !== false && window.location.pathname !== "/settings/") window.history.pushState({}, "", "/settings/");
  }
  function conversationPath(id) { return "/chat/" + encodeURIComponent(id) + "/"; }
  function saveState() {
    var persistedConversations = state.conversations.filter(function (conversation) { return conversation.messages.length > 0; });
    localStorage.setItem(storageKey, JSON.stringify({
      contextFiles: state.contextFiles,
      conversations: persistedConversations,
      activeConversationId: state.activeConversationId
    }));
    renderConversationList();
  }
  function currentConversation() {
    return state.conversations.find(function (conversation) {
      return conversation.id === state.activeConversationId;
    }) || state.conversations[0];
  }
  function createConversation() {
    return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), title: "New conversation", messages: [] };
  }
  function loadState() {
    var initialConversation = createConversation();
    var fallback = { contextFiles: [], conversations: [initialConversation], activeConversationId: initialConversation.id };
    try {
      var saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!saved || typeof saved !== "object") return fallback;
      var conversations = Array.isArray(saved.conversations) ? saved.conversations.filter(function (conversation) {
        return conversation && typeof conversation.id === "string" && Array.isArray(conversation.messages);
      }).map(function (conversation) {
        return {
          id: conversation.id,
          title: typeof conversation.title === "string" && conversation.title ? conversation.title : "New conversation",
          messages: conversation.messages.filter(function (message) {
            return message && (message.role === "user" || message.role === "assistant") && typeof message.content === "string";
          })
        };
      }) : [];
      if (!conversations.length && Array.isArray(saved.messages)) {
        conversations = [{ id: initialConversation.id, title: "New conversation", messages: saved.messages }];
      }
      conversations = conversations.filter(function (conversation) { return conversation.messages.length > 0; });
      if (!conversations.length) conversations = [initialConversation];
      return {
        contextFiles: Array.isArray(saved.contextFiles) ? saved.contextFiles : [],
        conversations: conversations,
        activeConversationId: conversations.some(function (conversation) { return conversation.id === saved.activeConversationId; }) ? saved.activeConversationId : conversations[0].id
      };
    } catch (error) { return fallback; }
  }
}());
