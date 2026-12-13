(() => {
  const config = window.NIGHTCHAT_CONFIG;
  const clientLib = window.supabase;
  const $ = (id) => document.getElementById(id);
  const state = { supabase: null, user: null, profile: null, peer: null, channel: null, mode: "login" };

  function showMessage(id, text, kind = "") {
    const node = $(id);
    node.textContent = text;
    node.className = "message" + (kind ? " " + kind : "");
  }

  function setMode(mode) {
    state.mode = mode;
    $("login-tab").classList.toggle("active", mode === "login");
    $("register-tab").classList.toggle("active", mode === "register");
    $("username-label").classList.toggle("hidden", mode !== "register");
    $("phone-label").classList.toggle("hidden", mode !== "register");
    $("auth-submit").innerHTML = mode === "login" ? 'Войти <span>→</span>' : 'Создать аккаунт <span>→</span>';
    $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
    showMessage("auth-message", "");
  }

  function showAuth() {
    $("auth-view").classList.remove("hidden");
    $("chat-view").classList.add("hidden");
  }

  function showChat() {
    $("auth-view").classList.add("hidden");
    $("chat-view").classList.remove("hidden");
  }

  function initials(value) {
    return (value || "N").trim().slice(0, 1).toUpperCase();
  }

  async function loadProfile() {
    const { data, error } = await state.supabase
      .from("profiles").select("id, username, phone_number").eq("id", state.user.id).maybeSingle();
    if (error) throw error;
    if (data) return data;
    const fallback = "user_" + state.user.id.replaceAll("-", "").slice(0, 12);
    const { data: created, error: createError } = await state.supabase
      .from("profiles").insert({ id: state.user.id, username: fallback }).select().single();
    if (createError) throw createError;
    return created;
  }

  async function loadUsers() {
    const list = $("user-list");
    list.innerHTML = '<div class="empty">Загрузка пользователей...</div>';
    const { data, error } = await state.supabase
      .from("profiles").select("id, username, phone_number").neq("id", state.user.id).order("username");
    if (error) {
      list.innerHTML = '<div class="empty error">Не удалось загрузить пользователей.</div>';
      console.error(error);
      return;
    }
    if (!data.length) {
      list.innerHTML = '<div class="empty">Пока здесь никого нет. Другие пользователи появятся после регистрации.</div>';
      return;
    }
    list.replaceChildren();
    for (const person of data) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "user-item" + (state.peer?.id === person.id ? " selected" : "");
      const avatar = document.createElement("span");
      avatar.className = "avatar small";
      avatar.textContent = initials(person.username);
      const info = document.createElement("span");
      info.className = "user-copy";
      const name = document.createElement("strong");
      name.textContent = person.username;
      const sub = document.createElement("small");
      sub.textContent = person.phone_number || "Номер не указан";
      info.append(name, sub);
      button.append(avatar, info);
      button.addEventListener("click", () => openChat(person));
      list.append(button);
    }
  }

  async function openChat(person) {
    state.peer = person;
    $("empty-chat").classList.add("hidden");
    $("active-chat").classList.remove("hidden");
    $("chat-name").textContent = person.username;
    $("chat-phone").textContent = person.phone_number || "Номер не указан";
    $("chat-avatar").textContent = initials(person.username);
    await loadMessages();
    await loadUsers();
    $("message-input").focus();
  }

  async function loadMessages() {
    if (!state.peer) return;
    const { data, error } = await state.supabase
      .from("chat_messages")
      .select("id, sender_id, receiver_id, body, created_at")
      .or("and(sender_id.eq." + state.user.id + ",receiver_id.eq." + state.peer.id + "),and(sender_id.eq." + state.peer.id + ",receiver_id.eq." + state.user.id + ")")
      .order("created_at", { ascending: true })
      .limit(300);
    if (error) {
      console.error(error);
      $("messages").innerHTML = '<div class="empty error">Не удалось загрузить сообщения.</div>';
      return;
    }
    const container = $("messages");
    container.replaceChildren();
    for (const message of data || []) {
      const bubble = document.createElement("div");
      bubble.className = "bubble" + (message.sender_id === state.user.id ? " mine" : "");
      const body = document.createElement("div");
      body.textContent = message.body;
      const time = document.createElement("time");
      time.textContent = new Date(message.created_at).toLocaleString("ru-RU", { hour: "2-digit", minute: "2-digit" });
      bubble.append(body, time);
      container.append(bubble);
    }
    container.scrollTop = container.scrollHeight;
  }

  function subscribeToMessages() {
    if (state.channel) state.supabase.removeChannel(state.channel);
    state.channel = state.supabase.channel("nightchat-" + state.user.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, async (payload) => {
        const row = payload.new || payload.old;
        if (!row || !state.peer) return;
        const relevant = (row.sender_id === state.user.id && row.receiver_id === state.peer.id) ||
          (row.sender_id === state.peer.id && row.receiver_id === state.user.id);
        if (relevant) await loadMessages();
      }).subscribe();
  }

  async function enterApp(user) {
    state.user = user;
    try {
      state.profile = await loadProfile();
      $("self-name").textContent = state.profile.username;
      $("self-email").textContent = user.email || "";
      $("self-phone").textContent = state.profile.phone_number || "Номер не указан";
      $("settings-phone").value = state.profile.phone_number || "";
      $("self-avatar").textContent = initials(state.profile.username);
      $("settings-username").value = state.profile.username;
      showChat();
      await loadUsers();
      subscribeToMessages();
    } catch (error) {
      console.error(error);
      showAuth();
      showMessage("auth-message", "Ошибка загрузки профиля: " + error.message, "error");
    }
  }

  async function init() {
    if (!config || !config.supabaseUrl || !config.supabaseKey || !clientLib?.createClient) {
      showMessage("auth-message", "Не найдены настройки Supabase. Проверь web/config.js.", "error");
      return;
    }
    state.supabase = clientLib.createClient(config.supabaseUrl, config.supabaseKey);
    $("login-tab").addEventListener("click", () => setMode("login"));
    $("register-tab").addEventListener("click", () => setMode("register"));
    $("refresh-users").addEventListener("click", loadUsers);
    $("settings-toggle").addEventListener("click", () => {
      $("profile-settings").classList.toggle("hidden");
      $("settings-message").textContent = "";
    });
    $("settings-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const username = $("settings-username").value.trim();
      const phone = $("settings-phone").value.trim();
      const save = $("settings-save");
      if (!username || username.length > 32) {
        showMessage("settings-message", "Укажи имя длиной от 1 до 32 символов. Разрешены любые символы.", "error");
        return;
      }
      save.disabled = true;
      showMessage("settings-message", "Сохраняем...");
      try {
        const { data, error } = await state.supabase
          .from("profiles")
          .update({ username, phone_number: phone || null })
          .eq("id", state.user.id)
          .select("id, username, phone_number")
          .single();
        if (error) throw error;
        state.profile = data;
        $("self-name").textContent = data.username;
        $("self-phone").textContent = data.phone_number || "Номер не указан";
        $("self-avatar").textContent = initials(data.username);
        if (state.peer?.id === state.user.id) state.peer.username = data.username;
        showMessage("settings-message", "Имя пользователя обновлено.", "success");
        await loadUsers();
      } catch (error) {
        const message = error.code === "23505"
          ? "Это имя уже занято."
          : (error.message || "Не удалось сохранить имя.");
        showMessage("settings-message", message, "error");
      } finally {
        save.disabled = false;
      }
    });

    $("auth-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const email = $("email").value.trim();
      const password = $("password").value;
      const username = $("username").value.trim();
      const phone = $("phone-number").value.trim();
      const submit = $("auth-submit");
      submit.disabled = true;
      showMessage("auth-message", "Подключаемся...");
      try {
        if (state.mode === "register") {
          if (!username || username.length > 32) {
            throw new Error("Имя должно содержать от 1 до 32 символов. Разрешены любые символы.");
          }
          const { data, error } = await state.supabase.auth.signUp({
            email, password, options: { data: { username, phone_number: phone } }
          });
          if (error) throw error;
          if (data.session) {
            await enterApp(data.user);
          } else {
            showMessage("auth-message", "Аккаунт создан. Проверь почту и подтверди адрес, если Supabase запросит подтверждение.", "success");
          }
        } else {
          const { data, error } = await state.supabase.auth.signInWithPassword({ email, password });
          if (error) throw error;
          await enterApp(data.user);
        }
      } catch (error) {
        showMessage("auth-message", error.message || "Не удалось выполнить запрос.", "error");
      } finally {
        submit.disabled = false;
      }
    });

    $("send-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const body = $("message-input").value.trim();
      if (!body || !state.peer) return;
      const send = $("send-form").querySelector("button");
      send.disabled = true;
      const { error } = await state.supabase.from("chat_messages").insert({
        sender_id: state.user.id, receiver_id: state.peer.id, body
      });
      send.disabled = false;
      if (error) {
        console.error(error);
        alert("Сообщение не отправлено: " + error.message);
        return;
      }
      $("message-input").value = "";
      await loadMessages();
    });

    $("logout").addEventListener("click", async () => {
      if (state.channel) await state.supabase.removeChannel(state.channel);
      await state.supabase.auth.signOut();
      state.user = null;
      state.peer = null;
      showAuth();
    });

    const { data: { session } } = await state.supabase.auth.getSession();
    if (session?.user) await enterApp(session.user);
    state.supabase.auth.onAuthStateChange((_event, sessionNow) => {
      if (!sessionNow?.user && state.user) {
        state.user = null;
        showAuth();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();