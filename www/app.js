const GROUP_SIZE = 40;
const EBBINGHAUS_DAYS = [1, 2, 4, 7, 15, 30];
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_LINES = 20000;
const MAX_WORD_FIELD_LEN = 200;
/** Soft cap for *new* unit names only; existing saved names are preserved as-is. */
const MAX_UNIT_NAME_LEN = 40;
/** Absolute ceiling against pathological storage keys (does not truncate existing names below this). */
const MAX_STORED_UNIT_NAME_LEN = 500;

const defaultWords = [
  { en: "morning", zh: "早晨" },
  { en: "click", zh: "点击" },
  { en: "search", zh: "搜索" },
  { en: "delete", zh: "删除" },
  { en: "check", zh: "检查" }
];

const DEFAULT_UNIT_NAMES = ["小学单词", "初中单词", "高中单词", "四级单词"];

let units = {};
let currentUnitName = "小学单词";
let words = [];
let learnedSet = new Set();
let schedule = {};
let currentGroup = 0;

let mode = "study";
let studyList = [];
let unknownWords = [];
let isSubReview = false;
let currentIndex = 0;
let isManageOpen = false;

function safeParseJSON(raw) {
  if (raw == null || raw === "") return null;
  try {
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function sanitizeWordList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!isPlainObject(item)) continue;
    const en = typeof item.en === "string" ? item.en.trim().slice(0, MAX_WORD_FIELD_LEN) : "";
    const zh = typeof item.zh === "string" ? item.zh.trim().slice(0, MAX_WORD_FIELD_LEN) : "";
    if (en && zh) out.push({ en: en, zh: zh });
  }
  return out;
}

function sanitizeLearned(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if (typeof list[i] === "string" && list[i]) {
      out.push(list[i].slice(0, MAX_WORD_FIELD_LEN));
    }
  }
  return out;
}

function sanitizeSchedule(raw) {
  if (!isPlainObject(raw)) return Object.create(null);
  // Null-prototype map: keys like "constructor" / "prototype" are normal vocab words.
  const out = Object.create(null);
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (typeof key !== "string" || key === "") continue;
    const rec = raw[key];
    if (!isPlainObject(rec)) continue;
    const stage = Number(rec.stage);
    const nextReview = Number(rec.nextReview);
    if (!Number.isFinite(stage) || !Number.isFinite(nextReview)) continue;
    out[key.slice(0, MAX_WORD_FIELD_LEN)] = {
      stage: Math.max(0, Math.min(EBBINGHAUS_DAYS.length - 1, Math.floor(stage))),
      nextReview: Math.floor(nextReview)
    };
  }
  return out;
}

function emptyUnit() {
  return { words: [], learned: [], schedule: Object.create(null), currentGroup: 0 };
}

function sanitizeUnit(raw) {
  if (!isPlainObject(raw)) return emptyUnit();
  return {
    words: sanitizeWordList(raw.words),
    learned: sanitizeLearned(raw.learned),
    schedule: sanitizeSchedule(raw.schedule),
    currentGroup: Math.max(0, Number(raw.currentGroup) || 0)
  };
}

function sanitizeUnits(raw) {
  if (!isPlainObject(raw)) return null;
  // Null-prototype map so unit names never collide with Object.prototype.
  const out = Object.create(null);
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i++) {
    const name = keys[i];
    // Preserve existing decks: do not drop by the soft new-name limit.
    if (typeof name !== "string" || name === "") continue;
    if (name.length > MAX_STORED_UNIT_NAME_LEN) continue;
    out[name] = sanitizeUnit(raw[name]);
  }
  return out;
}

function createDefaultUnits() {
  const out = Object.create(null);
  out["小学单词"] = {
    words: defaultWords.slice(),
    learned: [],
    schedule: Object.create(null),
    currentGroup: 0
  };
  out["初中单词"] = emptyUnit();
  out["高中单词"] = emptyUnit();
  out["四级单词"] = emptyUnit();
  return out;
}

function initUnits() {
  const savedUnits = sanitizeUnits(safeParseJSON(localStorage.getItem("myUnits")));
  if (savedUnits && Object.keys(savedUnits).length > 0) {
    units = savedUnits;
    for (let i = 0; i < DEFAULT_UNIT_NAMES.length; i++) {
      const name = DEFAULT_UNIT_NAMES[i];
      if (!units[name]) {
        units[name] = emptyUnit();
      }
    }
  } else {
    const oldWords = sanitizeWordList(safeParseJSON(localStorage.getItem("myWords")));
    const oldLearned = sanitizeLearned(safeParseJSON(localStorage.getItem("myLearned")));
    const oldSchedule = sanitizeSchedule(safeParseJSON(localStorage.getItem("mySchedule")));
    const oldGroup = Math.max(0, Number(localStorage.getItem("myGroup")) || 0);

    units = createDefaultUnits();
    units["小学单词"] = {
      words: oldWords.length ? oldWords : defaultWords.slice(),
      learned: oldLearned,
      schedule: oldSchedule || Object.create(null),
      currentGroup: oldGroup
    };
  }

  const savedCurrent = localStorage.getItem("myCurrentUnit");
  currentUnitName =
    typeof savedCurrent === "string" && savedCurrent && Object.prototype.hasOwnProperty.call(units, savedCurrent)
      ? savedCurrent
      : "小学单词";
  saveUnits();
  loadUnitState();
}

function saveUnits() {
  localStorage.setItem("myUnits", JSON.stringify(units));
  localStorage.setItem("myCurrentUnit", currentUnitName);
}

function loadUnitState() {
  const unit = units[currentUnitName];
  words = unit.words;
  learnedSet = new Set(unit.learned || []);
  schedule = unit.schedule && typeof unit.schedule === "object"
    ? unit.schedule
    : Object.create(null);
  currentGroup = Number(unit.currentGroup) || 0;
}

function saveCurrentUnitProgress() {
  const unit = units[currentUnitName];
  unit.words = words;
  unit.learned = Array.from(learnedSet);
  unit.schedule = schedule;
  unit.currentGroup = currentGroup;
  saveUnits();
}

function applySavedTheme() {
  const savedTheme = localStorage.getItem("myTheme");
  const isDark = savedTheme === "dark";
  document.body.classList.toggle("dark", isDark);
  document.getElementById("themeBtn").textContent = isDark ? "日间" : "夜间";
}

function toggleTheme() {
  const isDark = document.body.classList.toggle("dark");
  localStorage.setItem("myTheme", isDark ? "dark" : "light");
  document.getElementById("themeBtn").textContent = isDark ? "日间" : "夜间";
}

function toggleManagePage() {
  isManageOpen = !isManageOpen;
  const studyPage = document.getElementById("studyPage");
  const managePage = document.getElementById("managePage");
  const manageBtn = document.getElementById("manageBtn");

  if (isManageOpen) {
    renderWordList();
    studyPage.style.display = "none";
    managePage.style.display = "block";
    managePage.classList.remove("word-animate");
    void managePage.offsetWidth;
    managePage.classList.add("word-animate");
    manageBtn.textContent = "返回学习";
  } else {
    managePage.style.display = "none";
    studyPage.style.display = "block";
    studyPage.classList.remove("word-animate");
    void studyPage.offsetWidth;
    studyPage.classList.add("word-animate");
    manageBtn.textContent = "词库";
  }
}

function launchCelebration() {
  const card = document.getElementById("mainCard");
  card.classList.remove("card-celebrate");
  void card.offsetWidth;
  card.classList.add("card-celebrate");

  const colors = ["#2d8a78", "#1d7a4c", "#c9a227", "#4db89e", "#c85a4a", "#6ecfb5"];
  for (let i = 0; i < 28; i++) {
    const piece = document.createElement("div");
    piece.className = "confetti-piece";
    piece.style.left = Math.random() * 100 + "vw";
    piece.style.background = colors[i % colors.length];
    piece.style.animationDuration = (1.1 + Math.random() * 0.8) + "s";
    piece.style.animationDelay = (Math.random() * 0.25) + "s";
    document.body.appendChild(piece);
    setTimeout(function () {
      piece.remove();
    }, 2200);
  }
}

function renderUnitSelect() {
  const container = document.getElementById("unitTabs");
  container.innerHTML = "";
  const names = Object.keys(units);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const btn = document.createElement("button");
    btn.className = name === currentUnitName ? "unit-tab active" : "unit-tab";
    btn.textContent = name.replace("单词", "") + " (" + units[name].words.length + ")";
    btn.onclick = function () {
      changeUnit(name);
    };
    container.appendChild(btn);
  }
}

function changeUnit(name) {
  if (name === currentUnitName) return;
  currentUnitName = name;
  saveUnits();
  loadUnitState();
  syncOldLearnedToSchedule();
  mode = "study";
  document.getElementById("status").textContent = "";
  document.getElementById("tip").textContent = "";
  renderUnitSelect();
  if (isManageOpen) {
    renderWordList();
  }
  loadCurrentGroup();
}

function createUnit() {
  const input = document.getElementById("newUnitInput");
  const tip = document.getElementById("tip");
  const rawName = input.value.trim();
  const name = rawName.slice(0, MAX_UNIT_NAME_LEN);

  if (rawName === "") {
    tip.textContent = "请先输入新板块的名称哦。";
    return;
  }
  if (Object.prototype.hasOwnProperty.call(units, name)) {
    tip.textContent = "板块「" + name + "」已经存在啦。";
    return;
  }

  units[name] = emptyUnit();
  currentUnitName = name;
  input.value = "";
  saveUnits();
  loadUnitState();
  mode = "study";
  renderUnitSelect();
  renderWordList();
  loadCurrentGroup();
  tip.textContent = "已新建并切换到板块「" + name + "」，现在可以直接往里导入单词！";
}

function getTodayStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function addDaysFromToday(days) {
  return getTodayStart() + days * ONE_DAY_MS;
}

function syncOldLearnedToSchedule() {
  let changed = false;
  const today = getTodayStart();
  learnedSet.forEach(function (key) {
    if (!schedule[key]) {
      schedule[key] = { stage: 0, nextReview: today };
      changed = true;
    }
  });
  if (changed) {
    saveCurrentUnitProgress();
  }
}

function getTotalGroups() {
  return Math.max(1, Math.ceil(words.length / GROUP_SIZE));
}

function renderGroupSelect() {
  const btn = document.getElementById("groupPickerBtn");
  const menu = document.getElementById("groupMenu");
  menu.innerHTML = "";
  menu.style.display = "none";

  if (words.length === 0) {
    btn.textContent = "暂无单词（点「词库」添加）";
    return;
  }

  const totalGroups = getTotalGroups();
  if (currentGroup >= totalGroups) {
    currentGroup = totalGroups - 1;
  }

  const curStart = currentGroup * GROUP_SIZE + 1;
  const curEnd = Math.min((currentGroup + 1) * GROUP_SIZE, words.length);
  btn.textContent = "第 " + (currentGroup + 1) + " 组（" + curStart + " - " + curEnd + "）▾";

  for (let g = 0; g < totalGroups; g++) {
    const start = g * GROUP_SIZE + 1;
    const end = Math.min((g + 1) * GROUP_SIZE, words.length);
    const item = document.createElement("button");
    item.className = g === currentGroup ? "group-option active" : "group-option";
    item.textContent = "第 " + (g + 1) + " 组（" + start + " - " + end + "）";
    item.onclick = function () {
      changeGroup(g);
    };
    menu.appendChild(item);
  }
}

function toggleGroupMenu() {
  if (words.length === 0) return;
  const menu = document.getElementById("groupMenu");
  menu.style.display = menu.style.display === "none" ? "block" : "none";
}

function stepGroup(delta) {
  if (words.length === 0) return;
  const totalGroups = getTotalGroups();
  const next = currentGroup + delta;
  if (next >= 0 && next < totalGroups) {
    changeGroup(next);
  }
}

function changeGroup(g) {
  currentGroup = g;
  mode = "study";
  document.getElementById("status").textContent = "";
  document.getElementById("groupMenu").style.display = "none";
  loadCurrentGroup();
}

document.addEventListener("click", function (e) {
  const picker = document.querySelector(".group-picker");
  const menu = document.getElementById("groupMenu");
  if (picker && menu && !picker.contains(e.target)) {
    menu.style.display = "none";
  }
});

function getLearnedWordList() {
  return words.filter(function (item) {
    return learnedSet.has(item.en.toLowerCase());
  });
}

function getDueWordList() {
  const today = getTodayStart();
  return words.filter(function (item) {
    const rec = schedule[item.en.toLowerCase()];
    return rec && rec.nextReview <= today;
  });
}

function updateModeUI() {
  const dueCount = getDueWordList().length;
  const learnedCount = getLearnedWordList().length;

  document.getElementById("dueModeBtn").textContent = "今日复习 (" + dueCount + ")";
  document.getElementById("reviewModeBtn").textContent = "全部已学 (" + learnedCount + ")";

  document.getElementById("studyModeBtn").className = mode === "study" ? "mode-btn active" : "mode-btn";
  document.getElementById("dueModeBtn").className = mode === "due" ? "mode-btn active" : "mode-btn";
  document.getElementById("reviewModeBtn").className = mode === "review" ? "mode-btn active" : "mode-btn";
  document.getElementById("groupBar").style.display = mode === "study" ? "flex" : "none";

  const banner = document.getElementById("reminderBanner");
  if (dueCount > 0 && mode !== "due") {
    banner.style.display = "block";
    banner.textContent = "「" + currentUnitName + "」今天有 " + dueCount + " 个单词到期需要复习，点这里开始 →";
  } else {
    banner.style.display = "none";
  }
}

function loadCurrentGroup() {
  const start = currentGroup * GROUP_SIZE;
  const end = start + GROUP_SIZE;
  studyList = words.slice(start, end);
  unknownWords = [];
  isSubReview = false;
  currentIndex = 0;
  saveCurrentUnitProgress();
  renderGroupSelect();
  updateModeUI();
  showWord();
}

function startStudyMode() {
  mode = "study";
  document.getElementById("status").textContent = "";
  loadCurrentGroup();
}

function startDueMode() {
  const dueList = getDueWordList();
  if (dueList.length === 0) {
    document.getElementById("status").textContent = "「" + currentUnitName + "」今天没有到期的复习单词，太棒了！";
    updateModeUI();
    return;
  }

  mode = "due";
  studyList = dueList;
  unknownWords = [];
  isSubReview = false;
  currentIndex = 0;
  document.getElementById("status").textContent = "艾宾浩斯今日复习：共 " + studyList.length + " 个到期单词。";
  updateModeUI();
  showWord();
}

function startReviewMode() {
  const learnedList = getLearnedWordList();
  if (learnedList.length === 0) {
    document.getElementById("status").textContent = "「" + currentUnitName + "」还没有学过单词，先在“学习新词”里背几个吧！";
    return;
  }

  mode = "review";
  studyList = learnedList;
  unknownWords = [];
  isSubReview = false;
  currentIndex = 0;
  document.getElementById("status").textContent = "已进入全部已学模式，共 " + studyList.length + " 个单词。";
  updateModeUI();
  showWord();
}

function playWordAnimation() {
  const box = document.getElementById("wordBox");
  box.classList.remove("word-animate");
  void box.offsetWidth;
  box.classList.add("word-animate");
}

function showWord() {
  const progressFill = document.getElementById("progressFill");

  if (studyList.length === 0) {
    if (mode === "due") {
      document.getElementById("progress").textContent = "今日艾宾浩斯复习全部完成";
      document.getElementById("word").textContent = "已完成";
      progressFill.style.width = "100%";
    } else {
      document.getElementById("progress").textContent = "「" + currentUnitName + "」还没有单词";
      document.getElementById("word").textContent = "空词库";
      progressFill.style.width = "0%";
    }
    document.getElementById("meaning").textContent = "";
    document.getElementById("meaning").style.display = "none";
    playWordAnimation();
    return;
  }

  const current = studyList[currentIndex];
  let label = "";
  if (mode === "study") {
    label = "第 " + (currentGroup + 1) + " 组" + (isSubReview ? " · 生词巩固" : "");
  } else if (mode === "due") {
    const rec = schedule[current.en.toLowerCase()];
    const stageNum = rec ? rec.stage + 1 : 1;
    label = "今日复习（第 " + stageNum + " 阶段）" + (isSubReview ? " · 巩固" : "");
  } else {
    label = "全部已学" + (isSubReview ? " · 生词巩固" : "");
  }

  document.getElementById("progress").textContent =
    label + " · 第 " + (currentIndex + 1) + " / " + studyList.length + " 个（本轮生词：" + unknownWords.length + "）";

  const percent = ((currentIndex + 1) / studyList.length) * 100;
  progressFill.style.width = percent + "%";

  document.getElementById("word").textContent = current.en;
  document.getElementById("meaning").textContent = "意思是：" + current.zh;
  document.getElementById("meaning").style.display = "none";
  document.getElementById("toggleBtn").textContent = "显示中文";
  playWordAnimation();
}

function toggleMeaning() {
  if (studyList.length === 0) return;

  const meaning = document.getElementById("meaning");
  const btn = document.getElementById("toggleBtn");

  if (meaning.style.display === "none") {
    meaning.style.display = "block";
    btn.textContent = "隐藏中文";
  } else {
    meaning.style.display = "none";
    btn.textContent = "显示中文";
  }
}

function speakWord() {
  if (studyList.length === 0) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(studyList[currentIndex].en);
  utterance.lang = "en-US";
  window.speechSynthesis.speak(utterance);
}

function shuffleWords() {
  if (studyList.length <= 1) return;

  for (let i = studyList.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = studyList[i];
    studyList[i] = studyList[j];
    studyList[j] = temp;
  }

  currentIndex = 0;
  document.getElementById("status").textContent = "已打乱本轮顺序！";
  showWord();
}

function markWord(isKnown) {
  if (studyList.length === 0) return;

  const status = document.getElementById("status");
  status.textContent = "";

  const current = studyList[currentIndex];
  const key = current.en.toLowerCase();

  if (mode === "study") {
    learnedSet.add(key);
    if (!schedule[key]) {
      schedule[key] = { stage: 0, nextReview: addDaysFromToday(EBBINGHAUS_DAYS[0]) };
    }
    saveCurrentUnitProgress();
  } else if (mode === "due") {
    if (!schedule[key]) {
      schedule[key] = { stage: 0, nextReview: getTodayStart() };
    }
    if (isKnown) {
      if (!isSubReview) {
        const nextStage = Math.min(schedule[key].stage + 1, EBBINGHAUS_DAYS.length - 1);
        const days = EBBINGHAUS_DAYS[nextStage];
        schedule[key] = { stage: nextStage, nextReview: addDaysFromToday(days) };
        status.textContent = "记住了！“" + current.en + "” 下次复习安排在 " + days + " 天后。";
      } else {
        schedule[key] = { stage: 0, nextReview: addDaysFromToday(1) };
        status.textContent = "巩固完成！“" + current.en + "” 明天会再复习一次。";
      }
    } else {
      schedule[key] = { stage: 0, nextReview: addDaysFromToday(1) };
      status.textContent = "没关系，“" + current.en + "” 已加入本轮巩固，明天也会再提醒。";
    }
    saveCurrentUnitProgress();
  }

  updateModeUI();

  if (!isKnown) {
    unknownWords.push(current);
  }

  currentIndex = currentIndex + 1;

  if (currentIndex >= studyList.length) {
    if (unknownWords.length > 0) {
      status.textContent = "本轮结束！有 " + unknownWords.length + " 个词还不熟，先巩固它们。";
      studyList = unknownWords;
      unknownWords = [];
      isSubReview = true;
      currentIndex = 0;
      showWord();
      return;
    }

    launchCelebration();

    if (mode === "study") {
      const totalGroups = getTotalGroups();
      if (currentGroup + 1 < totalGroups) {
        const finishedGroup = currentGroup + 1;
        currentGroup = currentGroup + 1;
        status.textContent = "第 " + finishedGroup + " 组全部掌握！已自动进入第 " + (currentGroup + 1) + " 组。";
        loadCurrentGroup();
        return;
      } else {
        status.textContent = "太棒了！「" + currentUnitName + "」全部 " + totalGroups + " 组都学完了！";
        loadCurrentGroup();
        return;
      }
    } else if (mode === "due") {
      studyList = [];
      unknownWords = [];
      isSubReview = false;
      currentIndex = 0;
      status.textContent = "今日到期的单词已全部复习完啦！";
      updateModeUI();
      showWord();
      return;
    } else {
      status.textContent = "太棒了，已学单词全部复习完一轮！";
      studyList = getLearnedWordList();
      unknownWords = [];
      isSubReview = false;
      currentIndex = 0;
      showWord();
      return;
    }
  }

  showWord();
}

function renderWordList() {
  const list = document.getElementById("wordList");
  const title = document.getElementById("listTitle");
  const searchEl = document.getElementById("searchInput");
  const keyword = searchEl ? searchEl.value.trim().toLowerCase() : "";

  list.innerHTML = "";
  let matchCount = 0;

  for (let i = 0; i < words.length; i++) {
    const en = words[i].en.toLowerCase();
    const zh = words[i].zh.toLowerCase();
    if (keyword !== "" && !en.includes(keyword) && !zh.includes(keyword)) {
      continue;
    }

    matchCount = matchCount + 1;
    const li = document.createElement("li");
    li.className = "word-item";

    const text = document.createElement("span");
    text.textContent = words[i].en + " - " + words[i].zh;

    const delBtn = document.createElement("button");
    delBtn.className = "del-btn";
    delBtn.textContent = "删除";
    delBtn.onclick = function () {
      deleteWord(i);
    };

    li.appendChild(text);
    li.appendChild(delBtn);
    list.appendChild(li);
  }

  if (keyword === "") {
    title.textContent = "「" + currentUnitName + "」词库（共 " + words.length + " 个）";
  } else {
    title.textContent = "「" + currentUnitName + "」搜索结果：" + matchCount + " / " + words.length + " 个";
  }
}

function deleteWord(index) {
  words.splice(index, 1);
  saveCurrentUnitProgress();

  renderUnitSelect();
  renderGroupSelect();
  renderWordList();
  if (mode === "study") {
    loadCurrentGroup();
  } else if (mode === "due") {
    startDueMode();
  } else {
    startReviewMode();
  }
}

function addWord() {
  const enInput = document.getElementById("enInput");
  const zhInput = document.getElementById("zhInput");
  const tip = document.getElementById("tip");

  const en = enInput.value.trim().slice(0, MAX_WORD_FIELD_LEN);
  const zh = zhInput.value.trim().slice(0, MAX_WORD_FIELD_LEN);

  if (en === "" || zh === "") {
    tip.textContent = "请把英文和中文都填完整哦。";
    return;
  }

  words.push({ en: en, zh: zh });
  saveCurrentUnitProgress();

  enInput.value = "";
  zhInput.value = "";
  tip.textContent = "已添加到「" + currentUnitName + "」：" + en + "（" + zh + "）";
  renderUnitSelect();
  renderGroupSelect();
  renderWordList();
  if (mode === "study") {
    loadCurrentGroup();
  }
}

function importFile(event) {
  const file = event.target.files[0];
  const tip = document.getElementById("tip");
  if (!file) return;

  if (file.size > MAX_IMPORT_BYTES) {
    tip.textContent = "导入文件太大了（上限约 2MB），请拆成更小的文件再试。";
    event.target.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = function (e) {
    const text = typeof e.target.result === "string" ? e.target.result : "";
    const lines = text.split(/\r?\n/);
    if (lines.length > MAX_IMPORT_LINES) {
      tip.textContent = "导入行数过多（上限 " + MAX_IMPORT_LINES + " 行），请拆分后再导入。";
      event.target.value = "";
      return;
    }

    let addedCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line === "") continue;

      const parts = line.split(/[,，\t]/);
      if (parts.length < 2) continue;

      const en = parts[0].trim().slice(0, MAX_WORD_FIELD_LEN);
      const zh = parts.slice(1).join("，").trim().slice(0, MAX_WORD_FIELD_LEN);
      if (en === "" || zh === "") continue;

      const exists = words.some(function (item) {
        return item.en.toLowerCase() === en.toLowerCase();
      });
      if (exists) {
        skippedCount = skippedCount + 1;
        continue;
      }

      words.push({ en: en, zh: zh });
      addedCount = addedCount + 1;
    }

    saveCurrentUnitProgress();
    tip.textContent =
      "已导入到「" + currentUnitName + "」：新增 " + addedCount + " 个，跳过 " + skippedCount + " 个重复单词！";
    event.target.value = "";
    renderUnitSelect();
    renderGroupSelect();
    renderWordList();
    if (mode === "study") {
      loadCurrentGroup();
    }
  };

  reader.onerror = function () {
    tip.textContent = "读取文件失败，请换一个文本文件再试。";
    event.target.value = "";
  };

  reader.readAsText(file, "UTF-8");
}

applySavedTheme();
initUnits();
syncOldLearnedToSchedule();
renderUnitSelect();
renderWordList();
loadCurrentGroup();