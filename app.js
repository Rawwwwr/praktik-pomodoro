const storageKey = "focus-day-pomodoro";
const authStorageKey = "interval-focus-authorized";

const defaultState = {
  mode: "focus",
  remaining: 25 * 60,
  isRunning: false,
  focusSessions: 0,
  activeTaskId: "task-1",
  filter: "all",
  settings: {
    focus: 25 * 60,
    short: 5 * 60,
    long: 15 * 60,
    longEvery: 4,
    autoBreak: true,
    autoFocus: true,
  },
  tasks: [
    {
      id: "task-1",
      title: "Собрать главный фокус дня",
      estimate: 2,
      done: 0,
      completed: false,
    },
    {
      id: "task-2",
      title: "Разобрать входящие без отвлечений",
      estimate: 1,
      done: 0,
      completed: false,
    },
    {
      id: "task-3",
      title: "Подготовить вечерний обзор",
      estimate: 1,
      done: 0,
      completed: false,
    },
  ],
};

const modeNames = {
  focus: "focus",
  short: "release",
  long: "reset",
};

const elements = {
  authScreen: document.querySelector("#authScreen"),
  authForm: document.querySelector("#authForm"),
  authCodeInput: document.querySelector("#authCodeInput"),
  authError: document.querySelector("#authError"),
  appShell: document.querySelector(".app-shell"),
  todayDate: document.querySelector("#todayDate"),
  sessionPill: document.querySelector("#sessionPill"),
  modeButtons: [...document.querySelectorAll(".mode-button")],
  filterButtons: [...document.querySelectorAll(".filter-button")],
  progressRing: document.querySelector("#progressRing"),
  ringDots: document.querySelector("#ringDots"),
  modeLabel: document.querySelector("#modeLabel"),
  timeDisplay: document.querySelector("#timeDisplay"),
  activeTaskLabel: document.querySelector("#activeTaskLabel"),
  startPauseBtn: document.querySelector("#startPauseBtn"),
  resetBtn: document.querySelector("#resetBtn"),
  skipBtn: document.querySelector("#skipBtn"),
  focusMinutes: document.querySelector("#focusMinutes"),
  shortMinutes: document.querySelector("#shortMinutes"),
  longMinutes: document.querySelector("#longMinutes"),
  longEvery: document.querySelector("#longEvery"),
  autoBreak: document.querySelector("#autoBreak"),
  autoFocus: document.querySelector("#autoFocus"),
  taskForm: document.querySelector("#taskForm"),
  taskInput: document.querySelector("#taskInput"),
  taskEstimate: document.querySelector("#taskEstimate"),
  taskList: document.querySelector("#taskList"),
  completedCount: document.querySelector("#completedCount"),
  timelineFocus: document.querySelector("#timelineFocus"),
  nextInterval: document.querySelector("#nextInterval"),
};

let state = loadState();
let timerId = null;
let finishSoundTimerId = null;
let isStarting = false;
let startSequenceId = 0;
let finishSoundPlayed = false;

const sounds = {
  start: new Audio("./assets/start.mp3"),
  finish: new Audio("./assets/finish.mp3"),
};

sounds.start.preload = "auto";
sounds.finish.preload = "auto";

function normalizeCode(value) {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function isAuthorized() {
  return localStorage.getItem(authStorageKey) === "true";
}

function setAuthorized() {
  localStorage.setItem(authStorageKey, "true");
  elements.authScreen.classList.add("hidden");
  elements.authScreen.setAttribute("aria-hidden", "true");
  elements.appShell.classList.remove("locked");
}

function initAuth() {
  elements.appShell.classList.toggle("locked", !isAuthorized());

  if (isAuthorized()) {
    elements.authScreen.classList.add("hidden");
    elements.authScreen.setAttribute("aria-hidden", "true");
    return;
  }

  elements.authCodeInput.focus();
}

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (!stored) return structuredClone(defaultState);

    const merged = {
      ...structuredClone(defaultState),
      ...stored,
      settings: { ...defaultState.settings, ...stored.settings },
    };

    merged.settings.autoBreak = true;
    merged.settings.autoFocus = true;
    migrateDurationSettings(merged.settings);

    if (!merged.tasks.some((task) => task.id === merged.activeTaskId)) {
      merged.activeTaskId = merged.tasks.find((task) => !task.completed)?.id || null;
    }

    return merged;
  } catch {
    return structuredClone(defaultState);
  }
}

function migrateDurationSettings(settings) {
  const minuteCaps = { focus: 90, short: 30, long: 60 };

  ["focus", "short", "long"].forEach((key) => {
    const value = Number(settings[key]);
    const fallback = defaultState.settings[key];
    if (!Number.isFinite(value) || value <= 0) {
      settings[key] = fallback;
      return;
    }

    settings[key] = value <= minuteCaps[key] ? Math.round(value * 60) : Math.round(value);
  });
}

function saveState() {
  localStorage.setItem(storageKey, JSON.stringify({ ...state, isRunning: false }));
}

function durationFor(mode = state.mode) {
  return Number(state.settings[mode]);
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function parseDurationInput(value, fallbackSeconds, minSeconds, maxSeconds) {
  const normalized = String(value).trim();
  const match = normalized.match(/^(\d+)(?:[\s.:]+(\d+))?/);
  if (!match) return fallbackSeconds;

  const minutes = Number(match[1]);
  const seconds = match[2] === undefined ? 0 : Number(match[2]);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return fallbackSeconds;

  const totalSeconds = minutes * 60 + Math.min(59, Math.max(0, Math.round(seconds)));
  return Math.min(maxSeconds, Math.max(minSeconds, totalSeconds));
}

const dotDigits = {
  "0": ["11111", "10001", "10001", "10001", "10001", "10001", "11111"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "11111"],
  "2": ["11111", "00001", "00001", "11111", "10000", "10000", "11111"],
  "3": ["11111", "00001", "00001", "01111", "00001", "00001", "11111"],
  "4": ["10001", "10001", "10001", "11111", "00001", "00001", "00001"],
  "5": ["11111", "10000", "10000", "11111", "00001", "00001", "11111"],
  "6": ["11111", "10000", "10000", "11111", "10001", "10001", "11111"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["11111", "10001", "10001", "11111", "10001", "10001", "11111"],
  "9": ["11111", "10001", "10001", "11111", "00001", "00001", "11111"],
  ":": ["0", "1", "1", "0", "1", "1", "0"],
};

const ringDotCount = 120;

function renderDotTime(value) {
  return value
    .split("")
    .map((char) => {
      const matrix = dotDigits[char];
      const cols = matrix[0].length;
      const dots = matrix
        .join("")
        .split("")
        .map((dot) => `<span class="dot ${dot === "1" ? "on" : ""}"></span>`)
        .join("");
      return `<span class="dot-char ${char === ":" ? "colon" : ""}" style="--cols:${cols}">${dots}</span>`;
    })
    .join("");
}

function renderRingProgress(progress) {
  const activeCount = progress > 0 ? Math.max(1, Math.ceil(progress * ringDotCount)) : 0;
  elements.ringDots.innerHTML = Array.from({ length: ringDotCount }, (_, index) => {
    const angle = (index / ringDotCount) * 360;
    const filled = index < activeCount ? " filled" : "";
    return `<span class="ring-dot${filled}" style="--angle:${angle}deg"></span>`;
  }).join("");
}

function activeTask() {
  return state.tasks.find((task) => task.id === state.activeTaskId) || null;
}

function soundDuration(sound, fallbackSeconds) {
  return Number.isFinite(sound.duration) && sound.duration > 0 ? sound.duration : fallbackSeconds;
}

function stopSound(sound) {
  sound.pause();
  sound.currentTime = 0;
}

function playSound(sound) {
  stopSound(sound);

  return new Promise((resolve) => {
    const cleanup = () => {
      sound.removeEventListener("ended", onEnded);
      sound.removeEventListener("error", onEnded);
      resolve();
    };
    const onEnded = () => cleanup();
    sound.addEventListener("ended", onEnded, { once: true });
    sound.addEventListener("error", onEnded, { once: true });
    sound.play().catch(cleanup);
  });
}

function shouldPlayStartSound(mode = state.mode) {
  return mode === "focus" || mode === "long";
}

function setMode(mode, keepRunning = false) {
  startSequenceId += 1;
  isStarting = false;
  state.mode = mode;
  state.remaining = durationFor(mode);
  state.isRunning = false;
  finishSoundPlayed = false;
  clearTimer();
  render();

  if (keepRunning) {
    startTimer();
  }
}

function clearTimer() {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }

  if (finishSoundTimerId) {
    clearTimeout(finishSoundTimerId);
    finishSoundTimerId = null;
  }
}

async function startTimer() {
  if (state.isRunning || isStarting) return;

  finishSoundPlayed = false;

  if (shouldPlayStartSound()) {
    isStarting = true;
    const sequenceId = (startSequenceId += 1);
    elements.startPauseBtn.textContent = "Starting";
    await playSound(sounds.start);
    if (!isStarting || sequenceId !== startSequenceId) return;
    isStarting = false;
  }

  state.isRunning = true;
  syncTimer();
  scheduleFinishSound();
  render();
}

function stopTimer() {
  startSequenceId += 1;
  isStarting = false;
  state.isRunning = false;
  stopSound(sounds.start);
  syncTimer();
  render();
}

function syncTimer() {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }

  if (!state.isRunning) return;

  timerId = setInterval(() => {
    maybePlayFinishSound();
    state.remaining = Math.max(0, state.remaining - 1);

    if (state.remaining === 0) {
      finishInterval();
    } else {
      renderTimer();
    }
  }, 1000);
}

function scheduleFinishSound() {
  if (finishSoundTimerId) {
    clearTimeout(finishSoundTimerId);
    finishSoundTimerId = null;
  }

  const leadMs = soundDuration(sounds.finish, 3.15) * 1000;
  const delayMs = Math.max(0, state.remaining * 1000 - leadMs);
  finishSoundTimerId = setTimeout(() => {
    finishSoundTimerId = null;
    maybePlayFinishSound();
  }, delayMs);
}

function maybePlayFinishSound() {
  if (finishSoundPlayed || !state.isRunning) return;
  const leadSeconds = Math.ceil(soundDuration(sounds.finish, 3.15));
  if (state.remaining <= leadSeconds) {
    finishSoundPlayed = true;
    playSound(sounds.finish);
  }
}

function finishInterval() {
  finishSoundPlayed = false;

  if (state.mode === "focus") {
    state.focusSessions += 1;
    const task = activeTask();
    if (task && !task.completed) {
      task.done = Math.min(task.estimate, task.done + 1);
      task.completed = task.done >= task.estimate;
    }

    const nextMode = state.focusSessions % state.settings.longEvery === 0 ? "long" : "short";
    setMode(nextMode, state.settings.autoBreak);
  } else {
    setMode("focus", state.settings.autoFocus);
  }

  saveState();
}

function signalDone() {
  document.title = "Готово - Focus Day";
}

function render() {
  renderTopbar();
  renderTimer();
  renderSettings();
  renderTasks();
  saveState();
}

function renderTopbar() {
  elements.todayDate.textContent = new Intl.DateTimeFormat("ru", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date());

  elements.sessionPill.textContent = `${state.focusSessions % state.settings.longEvery}/${state.settings.longEvery} focus`;
}

function renderTimer() {
  const total = durationFor();
  const elapsed = total - state.remaining;
  const progress = total > 0 ? elapsed / total : 0;
  const ringColor = state.mode === "focus" ? "var(--active)" : state.mode === "short" ? "var(--release)" : "var(--motion)";
  const currentTask = activeTask();

  elements.appShell.classList.toggle("is-running", state.isRunning);
  elements.appShell.dataset.mode = state.mode;
  elements.progressRing.style.setProperty("--ring-color", ringColor);
  renderRingProgress(progress);
  elements.modeLabel.textContent = modeNames[state.mode];
  const displayTime = formatTime(state.remaining);
  elements.timeDisplay.innerHTML = renderDotTime(displayTime);
  elements.timeDisplay.setAttribute("aria-label", displayTime);
  elements.activeTaskLabel.textContent = currentTask ? currentTask.title : "Выберите задачу";
  elements.startPauseBtn.textContent = isStarting ? "Starting" : state.isRunning ? "Pause" : "Start";
  elements.nextInterval.textContent = state.mode === "focus" ? "release после фокуса" : "focus после перерыва";

  const focusDuration = formatTime(state.settings.focus);
  elements.timelineFocus.textContent = currentTask
    ? `${focusDuration}: ${currentTask.title}`
    : `${focusDuration} на выбранную задачу`;

  elements.modeButtons.forEach((button) => {
    const isActive = button.dataset.mode === state.mode;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-selected", String(isActive));
  });

  document.title = `${formatTime(state.remaining)} - ${modeNames[state.mode]}`;
}

function renderSettings() {
  elements.focusMinutes.value = formatTime(state.settings.focus);
  elements.shortMinutes.value = formatTime(state.settings.short);
  elements.longMinutes.value = formatTime(state.settings.long);
  elements.longEvery.value = state.settings.longEvery;
  if (elements.autoBreak) elements.autoBreak.checked = true;
  if (elements.autoFocus) elements.autoFocus.checked = true;
}

function renderTasks() {
  const tasks = filteredTasks();
  const doneCount = state.tasks.filter((task) => task.completed).length;
  elements.completedCount.textContent = doneCount;

  elements.filterButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.filter === state.filter);
  });

  if (!tasks.length) {
    elements.taskList.innerHTML = `<li class="empty-state">Здесь будет тихий список задач на сегодня.</li>`;
    return;
  }

  elements.taskList.innerHTML = tasks.map(taskTemplate).join("");
}

function filteredTasks() {
  if (state.filter === "open") return state.tasks.filter((task) => !task.completed);
  if (state.filter === "done") return state.tasks.filter((task) => task.completed);
  return state.tasks;
}

function taskTemplate(task) {
  const dots = Array.from({ length: task.estimate }, (_, index) => {
    const doneClass = index < task.done ? " done" : "";
    return `<span class="pom-dot${doneClass}" aria-hidden="true"></span>`;
  }).join("");

  return `
    <li class="task-item${task.id === state.activeTaskId ? " active" : ""}${task.completed ? " done" : ""}" data-id="${task.id}">
      <button class="select-task" type="button" aria-label="Сделать задачу активной">${task.id === state.activeTaskId ? "●" : "○"}</button>
      <div class="task-main">
        <span class="task-name">${escapeHtml(task.title)}</span>
        <span class="task-meta">
          <span class="pom-dots" aria-label="${task.done} из ${task.estimate} pomodoro">${dots}</span>
          ${task.done}/${task.estimate} pomodoro
        </span>
      </div>
      <div class="task-actions">
        <button class="complete-task" type="button" aria-label="Отметить задачу выполненной">✓</button>
        <button class="delete-task" type="button" aria-label="Удалить задачу">×</button>
      </div>
    </li>
  `;
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
    return map[char];
  });
}

function addTask(title, estimate) {
  const task = {
    id: `task-${Date.now()}`,
    title,
    estimate,
    done: 0,
    completed: false,
  };

  state.tasks.unshift(task);
  state.activeTaskId = task.id;
  state.filter = "all";
  render();
}

function updateSetting(key, value) {
  const limits = {
    focus: [60, 90 * 60, 25 * 60],
    short: [15, 30 * 60, 5 * 60],
    long: [60, 60 * 60, 15 * 60],
    longEvery: [2, 8, 4],
  };
  const [min, max, fallback] = limits[key];
  state.settings[key] = key === "longEvery"
    ? clampNumber(value, min, max, fallback)
    : parseDurationInput(value, fallback, min, max);

  if (!state.isRunning && key === state.mode) {
    state.remaining = durationFor();
  }

  render();
}

elements.modeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setMode(button.dataset.mode);
  });
});

elements.filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    render();
  });
});

elements.authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const inputCode = elements.authCodeInput.value.trim();

  elements.authError.textContent = "";
  elements.authForm.classList.add("checking");

  try {
    const response = await fetch("/api/verify-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: inputCode }),
    });
    const result = await response.json().catch(() => ({ ok: false }));

    if (!response.ok || !result.ok) {
      elements.authError.textContent = "invalid authorization code";
      elements.authCodeInput.select();
      return;
    }

    setAuthorized();
  } catch {
    elements.authError.textContent = "authorization service unavailable";
  } finally {
    elements.authForm.classList.remove("checking");
  }
});

elements.startPauseBtn.addEventListener("click", () => {
  if (state.isRunning || isStarting) {
    stopTimer();
  } else {
    startTimer();
  }
});

elements.resetBtn.addEventListener("click", () => {
  stopTimer();
  state.remaining = durationFor();
  render();
});

elements.skipBtn.addEventListener("click", () => {
  stopTimer();
  finishInterval();
});

function bindDurationInput(element, key) {
  const commit = () => updateSetting(key, element.value);
  element.addEventListener("change", commit);
  element.addEventListener("blur", commit);
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
      element.blur();
    }
  });
}

bindDurationInput(elements.focusMinutes, "focus");
bindDurationInput(elements.shortMinutes, "short");
bindDurationInput(elements.longMinutes, "long");
elements.longEvery.addEventListener("change", (event) => updateSetting("longEvery", event.target.value));

elements.autoBreak?.addEventListener("change", () => {
  state.settings.autoBreak = true;
  render();
});

elements.autoFocus?.addEventListener("change", () => {
  state.settings.autoFocus = true;
  render();
});

elements.taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = elements.taskInput.value.trim();
  const estimate = clampNumber(elements.taskEstimate.value, 1, 12, 2);

  if (!title) return;

  addTask(title, estimate);
  elements.taskInput.value = "";
  elements.taskEstimate.value = "2";
});

elements.taskList.addEventListener("click", (event) => {
  const item = event.target.closest(".task-item");
  if (!item) return;

  const task = state.tasks.find((entry) => entry.id === item.dataset.id);
  if (!task) return;

  if (event.target.closest(".select-task")) {
    state.activeTaskId = task.id;
  }

  if (event.target.closest(".complete-task")) {
    task.completed = !task.completed;
    task.done = task.completed ? task.estimate : Math.min(task.done, task.estimate - 1);
  }

  if (event.target.closest(".delete-task")) {
    state.tasks = state.tasks.filter((entry) => entry.id !== task.id);
    if (state.activeTaskId === task.id) {
      state.activeTaskId = state.tasks.find((entry) => !entry.completed)?.id || state.tasks[0]?.id || null;
    }
  }

  render();
});

window.addEventListener("beforeunload", saveState);

render();
initAuth();
