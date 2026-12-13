/* Run after SugarCube 2.37.3 is defined, before its document-ready callback.
 * StoryInit is too late: by then both stores must already be available. */
((sc) => {
  "use strict";
  if (!sc) return;
  const { State, Story } = sc;
  const messages = {
    local: "Временный режим. Новые сохранения исчезнут при перезагрузке. Нажмите «Сохранить», затем «Экспорт сохранений».",
    session: "Вкладка не запоминает ход игры. Перед перезагрузкой сохраните игру в ячейку.",
    state: "Не удалось восстановить вкладку. Если вы сохраняли игру, выберите «Загрузить» в главном меню.",
    settings: "Не удалось прочитать настройки. Используются значения по умолчанию.",
    saves: "Не удалось перенести старые сохранения. Исходные данные оставлены в браузере.",
    media: "Не все иллюстрации доступны. Для картинок и звука распакуйте весь архив и откройте public.html из папки игры."
  };
  const shown = new Set();
  function warn(key) {
    if (shown.has(key) || (key === "session" && shown.has("local"))) return;
    shown.add(key);
    let note = document.getElementById("fl-startup-note");
    if (!note) {
      note = document.createElement("aside");
      note.id = "fl-startup-note";
      note.setAttribute("role", "status");
      const close = document.createElement("button");
      close.type = "button";
      close.setAttribute("aria-label", "Закрыть уведомление");
      close.textContent = "×";
      close.addEventListener("click", () => note.remove());
      note.append(close);
      document.body.append(note);
    }
    const line = document.createElement("p");
    line.textContent = messages[key];
    note.append(line);
  }
  document.addEventListener("error", ev => {
    const img = ev.target;
    if (img instanceof HTMLImageElement && img.getAttribute("src")?.startsWith("hearth/")) {
      img.style.visibility = "hidden";
      warn("media");
    }
  }, true);

  // Use SugarCube's store interface, not replacements for browser globals.
  const { SimpleStore, Serial } = sc.Scripting.evalJavaScript("({ SimpleStore, Serial })");
  const [web] = SimpleStore.adapters;

  // The stock web adapter requires BOTH stores. If only one is blocked, keep
  // using the other with exactly the same key prefix and compressed format.
  function independentStore(id, persistent) {
    const name = persistent ? "localStorage" : "sessionStorage";
    const prefix = id + ".";
    const probe = prefix + "probe." + Date.now();
    let area;
    try {
      area = window[name];
      area.getItem(probe);
    } catch { return null; }
    let readOnly = false;
    try {
      area.setItem(probe, probe);
      readOnly = area.getItem(probe) !== probe;
      area.removeItem(probe);
    } catch { readOnly = true; }
    return {
      name, readOnly,
      keys: () => Object.keys(area).filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length)),
      has: k => area.getItem(prefix + k) !== null,
      get(k) {
        const text = area.getItem(prefix + k);
        return text === null ? null : Serial.parse(LZString.decompressFromUTF16(text));
      },
      set(k, value) {
        area.setItem(prefix + k, LZString.compressToUTF16(Serial.stringify(value)));
        return true;
      },
      delete(k) { area.removeItem(prefix + k); return true; }
    };
  }

  const record = value => value && typeof value === "object" && !Array.isArray(value);
  function resumable(state) {
    if (!Array.isArray(state.delta) || !Number.isInteger(state.index) ||
        state.index < 0 || state.index >= state.delta.length ||
        (Object.hasOwn(state, "expired") && !Array.isArray(state.expired)) ||
        Object.hasOwn(state, "seed") !== State.prng.isEnabled()) return false;
    const active = State.deltaDecode(state.delta)[state.index];
    if (!active || !Story.has(active.title) || ["StoryInit", "StoryInterface"].includes(active.title)) return false;
    // Both counters exist from StoryInit. A missing population would send a
    // player restoring the camp straight to Game Over.
    return record(active.variables) && active.variables.turn != null && active.variables.pops != null;
  }
  function legacySlot(slot) {
    return slot == null || (typeof slot.id === "string" && Array.isArray(slot.state?.delta));
  }
  function read(disk, key) {
    if (key !== "state" && key !== "settings" && key !== "saves") return disk.get(key);
    try {
      const value = disk.get(key);
      if (value === null) return null;
      if (record(value)) {
        if (key === "settings") return value;
        if (key === "state" && resumable(value)) return value;
        // SugarCube clears modern slots before migrating its legacy bundle.
        if (key === "saves" && Array.isArray(value.slots) &&
            value.slots.every(legacySlot) && legacySlot(value.autosave) &&
            !disk.keys().some(k => /^save\.(auto|slot)\./.test(k))) return value;
      }
    } catch { /* Invalid compressed data or delta. Ignore only this key. */ }
    warn(key);
    return null;
  }

  // On quota failure, keep changes in this page only. SugarCube must still
  // be able to read and export slots, without deleting them on a failed save.
  SimpleStore.adapters.unshift({
    init(id, persistent) {
      // A restricted frame can expose Storage yet throw even on .length.
      try { this.native = web.init(id, persistent); }
      catch { this.native = false; }
      return true;
    },
    create(id, persistent) {
      const disk = this.native ? web.create(id, persistent) : independentStore(id, persistent);
      const memory = new Map();
      let writable = disk && !disk.readOnly;
      const warning = persistent ? "local" : "session";
      if (!writable) warn(warning);
      function write(key, value, remove) {
        if (writable) {
          try { return remove ? disk.delete(key) : disk.set(key, value); }
          catch (error) {
            if (!(error instanceof DOMException || error.cause?.origin instanceof DOMException)) throw error;
            writable = false;
            warn(warning);
          }
        }
        memory.set(key, remove ? null : Serial.stringify(value));
        return true;
      }
      return {
        id, persistent,
        get name() { return writable ? disk.name : "memory"; },
        get size() { return this.keys().length; },
        keys() {
          const all = new Set(disk ? disk.keys() : []);
          for (const [key, data] of memory) data === null ? all.delete(key) : all.add(key);
          return Array.from(all);
        },
        has(key) { return memory.has(key) ? memory.get(key) !== null : !!disk && disk.has(key); },
        get(key) {
          if (!memory.has(key)) return disk ? read(disk, key) : null;
          const data = memory.get(key);
          return data === null ? null : Serial.parse(data);
        },
        set(key, value) { return write(key, value, false); },
        delete(key) { return write(key, null, true); },
        clear() { this.keys().forEach(key => this.delete(key)); return true; }
      };
    }
  });
})(window.SugarCube);
