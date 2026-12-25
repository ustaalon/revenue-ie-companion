(function () {
  "use strict";

  var storageKey = "copilot-agent-studio-v1";
  var apiBase = window.location.protocol === "file:" ? "http://127.0.0.1:3210" : "";
  var state = loadState();
  var attachments = [];
  var pending = false;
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
        activateView(view);
        if (view === "chat" && window.location.pathname !== "/") window.history.pushState({}, "", "/");
      });
    });
  }

  function activateView(view) {
    document.querySelectorAll(".nav-item").forEach(function (item) { item.classList.toggle("active", item.dataset.view === view); });
    document.querySelectorAll(".view").forEach(function (item) { item.classList.toggle("active", item.id === view + "-view"); });
    elements.viewTitle.textContent = view.charAt(0).toUpperCase() + view.slice(1);
  }

  function routeFromLocation() {
    var path = window.location.pathname;
    if (path === "/settings" || path === "/settings/") {
      showSettings(false);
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
    conversation.messages.forEach(function (message) { addMessage(message.role, message.content, false); });
  }

  function addMessage(role, content, transient) {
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
    if (role === "assistant") {
      var avatar = document.createElement("div");
      avatar.className = "agent-avatar";
      avatar.textContent = "RC";
      wrapper.appendChild(avatar); wrapper.appendChild(body);
    } else { wrapper.appendChild(body); }
    elements.messages.appendChild(wrapper);
    elements.messages.scrollTop = elements.messages.scrollHeight;
    if (transient) wrapper.dataset.welcome = "true";
  }

  async function sendMessage(event) {
    event.preventDefault();
    var content = elements.input.value.trim();
    if (!content || pending) return;
    pending = true;
    elements.input.value = "";
    var welcome = elements.messages.querySelector("[data-welcome]");
    if (welcome) welcome.remove();
    elements.chatColumn.classList.remove("empty");
    addMessage("user", content, false);
    var conversation = currentConversation();
    conversation.messages.push({ role: "user", content: content });
    if (conversation.title === "New conversation") conversation.title = content.slice(0, 42);
    saveState();
    window.history.replaceState({}, "", conversationPath(conversation.id));
    var filesForRequest = attachments.slice();
    attachments = [];
    renderAttachments();
    var typing = addTypingIndicator();
    var response = await requestResponse(content, filesForRequest);
    typing.remove();
    addMessage("assistant", response, false);
    conversation.messages.push({ role: "assistant", content: response });
    saveState();
    pending = false;
  }

  async function requestResponse(content, filesForRequest) {
    var requestBody = {
      message: content,
      history: currentConversation().messages,
      attachments: filesForRequest,
      contextFiles: state.contextFiles
    };
    var endpoints = [apiUrl("/api/chat")];
    var lastError;
    for (var index = 0; index < endpoints.length; index += 1) {
      try {
        var response = await fetch(endpoints[index], {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody)
        });
        if (!response.ok) {
          var errorPayload = await response.json().catch(function () { return {}; });
          throw new Error(errorPayload.error || "Copilot CLI returned HTTP " + response.status);
        }
        var payload = await response.json();
        return payload.reply || payload.message || "Copilot CLI returned no reply.";
      } catch (error) {
        lastError = error;
      }
    }
    return "Copilot CLI request failed: " + (lastError ? lastError.message : "unknown browser connection error") + ". Open http://127.0.0.1:3210 and try again.";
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
    var savedConversations = state.conversations.filter(function (conversation) { return conversation.messages.length > 0; });
    elements.recentConversationsSection.hidden = savedConversations.length === 0;
    savedConversations.slice().reverse().forEach(function (conversation) {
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
      });
      elements.conversationList.appendChild(item);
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
