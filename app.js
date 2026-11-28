const API_BASE = "https://neon-wallet-api-rpkc.onrender.com";
const $ = (id) => document.getElementById(id);
let mode = "login";
let accessToken = localStorage.getItem("neon_access_token") || "";
let currentUser = null;
let activeDepositPoll = null;

let soundContext = null;
function playSound(kind = "click") {
  if (localStorage.getItem("neon_sound") === "false") return;
  if (window.NEONSound) {
    window.NEONSound.play(kind);
    return;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    soundContext = soundContext || new AudioCtx();
    if (soundContext.state === "suspended") soundContext.resume();
    const presets = {
      click: [520, 0.045, "sine"], safe: [760, 0.13, "sine"],
      mine: [115, 0.28, "sawtooth"], win: [980, 0.22, "triangle"],
      cash: [680, 0.18, "sine"], start: [420, 0.09, "triangle"]
    };
    const [frequency, duration, wave] = presets[kind] || presets.click;
    const oscillator = soundContext.createOscillator();
    const gain = soundContext.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, soundContext.currentTime);
    gain.gain.setValueAtTime(0.0001, soundContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.11, soundContext.currentTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, soundContext.currentTime + duration);
    oscillator.connect(gain); gain.connect(soundContext.destination);
    oscillator.start(); oscillator.stop(soundContext.currentTime + duration + 0.02);
  } catch (_) {}
}

document.addEventListener("click", event => {
  if (event.target.closest("button") && !event.target.closest("button").disabled) playSound("click");
}, true);

function setConnection(state, label) {
  const el = $("connection");
  el.classList.toggle("online", state === "online");
  el.innerHTML = "<i></i> " + label;
}
async function api(path, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  if (window.NEONGames) {
    if (method === "POST") {
      let body = options.body;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch (_) { throw new Error("Некорректное тело запроса"); }
      }
      const idempotent = !!(body && body.request_key);
      return window.NEONGames.action("api:" + path, path, body || {}, { idempotent });
    }
    return window.NEONGames.request(path, { method, timeout: 60000 });
  }
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (accessToken) headers.Authorization = "Bearer " + accessToken;
  const response = await fetch(API_BASE + path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "Ошибка сервера (" + response.status + ")");
  return data;
}
function setMode(next) {
  mode = next;
  document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === mode));
  $("usernameField").classList.toggle("hidden", mode !== "register");
  $("password").autocomplete = mode === "register" ? "new-password" : "current-password";
  $("authSubmit").innerHTML = mode === "register" ? 'Создать аккаунт <span>→</span>' : 'Войти в NEON <span>→</span>';
  $("authError").textContent = "";
}
document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => setMode(tab.dataset.tab)));
$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("authError").textContent = "";
  const button = $("authSubmit");
  button.disabled = true;
  try {
    const body = { email: $("email").value.trim(), password: $("password").value };
    if (mode === "register") body.username = $("username").value.trim();
    const result = await api(mode === "register" ? "/v1/auth/register" : "/v1/auth/login", {
      method: "POST", body: JSON.stringify(body)
    });
    accessToken = result.access_token;
    localStorage.setItem("neon_access_token", accessToken);
    currentUser = result.user;
    await showDashboard();
  } catch (error) {
    $("authError").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
function formatMoney(kopecks) {
  return new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", minimumFractionDigits: 2 }).format(kopecks / 100);
}
async function loadWallet() {
  const casinoWallet = await api("/v1/casino/wallet");
  const formatted = formatMoney(casinoWallet.balance_kopecks);
  $("balance").textContent = formatted;
  $("depositCurrentBalance").textContent = formatted;
  if (accessToken) loadPlayerCenter().catch(() => {});
}

async function loadPlayerCenter() {
  const center = await api("/v1/casino/player-center");
  const vip = center.vip;
  $("vipLevel").textContent = vip.level.toUpperCase();
  $("vipWagered").textContent = formatMoney(vip.wagered_kopecks);
  $("vipProgress").style.width = vip.progress_percent + "%";
  $("vipProgressText").textContent = vip.next_level
    ? vip.progress_percent + "% до " + vip.next_level
    : "Максимальный уровень достигнут";
  $("vipNext").textContent = vip.next_threshold_kopecks == null
    ? "Diamond"
    : formatMoney(vip.next_threshold_kopecks) + " оборота";
  $("vipPerk").textContent = "Бонус к ежедневной награде: +" + center.daily.vip_bonus_percent + "%";
  $("dailyStreak").textContent = String(center.daily.streak);
  $("dailyReward").textContent = formatMoney(center.daily.next_reward_kopecks);
  $("dailyClaim").disabled = center.daily.claimed_today;
  $("dailyClaim").textContent = center.daily.claimed_today ? "Уже получено сегодня" : "Забрать бонус";
  $("dailyStatus").textContent = center.daily.claimed_today
    ? "Следующий бонус будет доступен завтра"
    : "Бонус доступен сегодня";
}
async function loadLeaderboard(period = "all") {
  const result = await api("/v1/casino/leaderboard?period=" + encodeURIComponent(period));
  const host = $("leaderboardRows");
  host.replaceChildren();
  if (!result.items.length) {
    const empty = document.createElement("p");
    empty.className = "profile-empty";
    empty.textContent = "Пока нет завершённых раундов. Стань первым!";
    host.appendChild(empty);
    return;
  }
  result.items.forEach((player) => {
    const row = document.createElement("div");
    row.className = "leaderboard-row" + (player.account_id === currentUser?.account_id ? " is-self" : "");
    const rank = document.createElement("span"); rank.className = "leaderboard-rank"; rank.textContent = String(player.rank).padStart(2,"0");
    const identity = document.createElement("span"); identity.className = "leaderboard-identity";
    const name = document.createElement("b"); name.textContent = player.username;
    const meta = document.createElement("small"); meta.textContent = player.rounds + " раундов · " + formatMoney(player.wagered_kopecks) + " ставок";
    identity.append(name,meta);
    const profit = document.createElement("strong"); profit.className = player.net_kopecks >= 0 ? "leaderboard-positive" : "leaderboard-negative";
    profit.textContent = (player.net_kopecks > 0 ? "+" : "") + formatMoney(player.net_kopecks);
    row.append(rank,identity,profit); host.appendChild(row);
  });
}
$("dailyClaim").addEventListener("click", async () => {
  const button = $("dailyClaim");
  button.disabled = true;
  try {
    const result = await api("/v1/casino/daily-bonus/claim", {method:"POST"});
    showToast("Ежедневный бонус +" + formatMoney(result.reward_kopecks) + " зачислен на виртуальный баланс");
    await Promise.all([loadWallet(),loadPlayerCenter()]);
    playSound("win");
  } catch (error) {
    $("dailyStatus").textContent = error.message;
    try { await loadPlayerCenter(); } catch (_) { button.disabled = false; }
  }
});
document.querySelectorAll("[data-leader-period]").forEach(button => button.addEventListener("click", async () => {
  document.querySelectorAll("[data-leader-period]").forEach(item=>item.classList.toggle("active",item===button));
  try { await loadLeaderboard(button.dataset.leaderPeriod); }
  catch(error) { $("leaderboardRows").textContent = error.message; }
}));

async function showDashboard() {
  try {
    const me = await api("/v1/me");
    currentUser = me.user;
    $("playerName").textContent = currentUser.username;
    $("authView").classList.add("hidden");
    $("dashboardView").classList.remove("hidden");
    $("balance").closest(".balance-trigger").classList.remove("hidden");
    $("logoutBtn").classList.remove("hidden");
    $("quickDock").classList.remove("hidden");
    $("profileUsername").textContent = currentUser.username;
    $("profileEmail").textContent = currentUser.email;
    $("profileAccount").textContent = "NEON ID · " + currentUser.account_id;
    $("profileJoined").textContent = currentUser.created_at ? new Date(currentUser.created_at).toLocaleDateString("ru-RU") : "—";
    loadPlayerProfile();
    await loadWallet();
    Promise.all([loadPlayerCenter(),loadLeaderboard("all")]).catch(error=>console.warn("Player center unavailable",error));
    await resumeCrashRound();
    if (!activeCrashRoundId) await resumeMinesRound();
    if (!activeCrashRoundId && !activeMinesRoundId) await resumeLadderRound();
    if (!activeCrashRoundId && !activeMinesRoundId && !activeLadderRoundId) await resumeBlackjackRound();
    setConnection("online", "Сервер подключён");
  } catch (error) {
    if (error.message.includes("авторизац") || error.message.includes("Сессия") || error.message.includes("Пользователь не найден")) logout();
    throw error;
  }
}
function logout() {
  if (activeDepositPoll) clearInterval(activeDepositPoll);
  if (typeof stopCrashPolling === "function") stopCrashPolling();
  activeCrashRoundId = null;
  activeMinesRoundId = null;
  activeLadderRoundId = null;
  activeBlackjackRoundId = null;
  activeRouletteBusy = false;
  rouletteBets = [];
  activeDepositPoll = null;
  accessToken = "";
  currentUser = null;
  localStorage.removeItem("neon_access_token");
  $("dashboardView").classList.add("hidden");
  $("authView").classList.remove("hidden");
  $("balance").closest(".balance-trigger").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
  $("quickDock").classList.add("hidden");
  $("profileScreen").classList.add("hidden");
  $("minesPanel").classList.add("hidden");
  $("ladderPanel").classList.add("hidden");
  $("blackjackPanel").classList.add("hidden");
  document.body.classList.remove("game-open");
}
$("logoutBtn").addEventListener("click", logout);

function showToast(message) {
  const toast = $("depositToast");
  toast.textContent = message;
  toast.classList.remove("hidden");
}
function hideDepositModal() {
  $("depositModal").classList.add("hidden");
  $("depositError").textContent = "";
}
$("depositOpen").addEventListener("click", () => {
  $("depositAmount").value = "";
  $("depositError").textContent = "";
  $("depositModal").classList.remove("hidden");
  $("depositAmount").focus();
});
$("depositClose").addEventListener("click", hideDepositModal);
$("depositModal").addEventListener("click", (event) => {
  if (event.target === $("depositModal")) hideDepositModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("depositModal").classList.contains("hidden")) hideDepositModal();
});
async function watchDeposit(requestId) {
  if (activeDepositPoll) clearInterval(activeDepositPoll);
  showToast("Запрос отправлен в NEON WALLET. Открой приложение и подтверди перевод.");
  let attempts = 0;
  activeDepositPoll = setInterval(async () => {
    attempts += 1;
    try {
      const status = await api("/v1/casino/deposit-requests/" + encodeURIComponent(requestId));
      if (status.status === "approved") {
        clearInterval(activeDepositPoll);
        activeDepositPoll = null;
        showToast("Перевод подтверждён! Баланс NEON CASINO пополнен.");
        await loadWallet();
      } else if (status.status === "rejected") {
        clearInterval(activeDepositPoll);
        activeDepositPoll = null;
        showToast("Запрос отклонён в NEON WALLET. Баланс казино не изменился.");
      } else if (status.status === "expired" || attempts >= 225) {
        clearInterval(activeDepositPoll);
        activeDepositPoll = null;
        showToast("Срок запроса истёк. Создай новый запрос на пополнение.");
      }
    } catch {
      if (attempts >= 225) {
        clearInterval(activeDepositPoll);
        activeDepositPoll = null;
        showToast("Не удалось проверить статус перевода. Обнови баланс позже.");
      }
    }
  }, 4000);
}
$("depositForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("depositSubmit");
  const amount = Number($("depositAmount").value);
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000000) {
    $("depositError").textContent = "Введи сумму от 1 до 1 000 000 000 виртуальных ₽.";
    return;
  }
  const amountKopecks = Math.round(amount * 100);
  if (!Number.isSafeInteger(amountKopecks) || amountKopecks <= 0) {
    $("depositError").textContent = "Проверь сумму перевода.";
    return;
  }
  button.disabled = true;
  button.innerHTML = "Отправляем запрос…";
  $("depositError").textContent = "";
  try {
    const request = await api("/v1/casino/deposit-requests", {
      method: "POST",
      body: JSON.stringify({ amount_kopecks: amountKopecks })
    });
    hideDepositModal();
    await watchDeposit(request.request_id);
  } catch (error) {
    $("depositError").textContent = error.message;
  } finally {
    button.disabled = false;
    button.innerHTML = 'Отправить запрос <span>→</span>';
  }
});

let activeCrashRoundId = null;
let crashPollTimer = null;
let crashPollBusy = false;
let crashStartedAt = null;
let crashLastMultiplier = 1;
let crashAnimationFrame = null;
let crashStartBusy = false;
let crashCashoutBusy = false;

function setCrashMessage(message) { $("crashFeedback").textContent = message; }
function updateCrashGraph(multiplier) {
  const safe = Math.max(1, Math.min(100, Number(multiplier) || 1));
  const x = Math.min(770, 24 + Math.max(0, Date.now() - crashStartedAt) / 1000 * 20);
  const y = Math.max(18, 220 - Math.log(safe) * 55);
  const points = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const px = 24 + (x - 24) * t;
    const py = 220 - (220 - y) * Math.pow(t, 1.65);
    points.push(px.toFixed(1) + "," + py.toFixed(1));
  }
  const line = "M" + points.join(" L");
  $("crashLine").setAttribute("d", line);
  $("crashArea").setAttribute("d", line + " L" + x.toFixed(1) + ",260 L24,260 Z");
  $("crashPoint").setAttribute("cx", x.toFixed(1));
  $("crashPoint").setAttribute("cy", y.toFixed(1));
  $("crashMultiplier").innerHTML = safe.toFixed(2) + "<span>×</span>";
  $("crashCashoutValue").textContent = formatMoney(Math.floor(Number($("crashBet").value || 0) * 100 * safe));
  crashLastMultiplier = safe;
}
function stopCrashAnimation() {
  if (crashAnimationFrame !== null) cancelAnimationFrame(crashAnimationFrame);
  crashAnimationFrame = null;
}
function animateCrashVisual() {
  if (!activeCrashRoundId || !crashStartedAt) return;
  const elapsed = Math.max(0, (Date.now() - crashStartedAt) / 1000);
  const estimated = Math.min(100, Math.exp((elapsed / 12) * Math.log(2)));
  updateCrashGraph(Math.max(crashLastMultiplier, estimated));
  crashAnimationFrame = requestAnimationFrame(animateCrashVisual);
}
function startCrashAnimation() {
  stopCrashAnimation();
  crashAnimationFrame = requestAnimationFrame(animateCrashVisual);
}
function stopCrashPolling() {
  if (crashPollTimer) clearInterval(crashPollTimer);
  crashPollTimer = null;
  crashPollBusy = false;
  stopCrashAnimation();
}
function setCrashIdle() {
  activeCrashRoundId = null;
  stopCrashPolling();
  $("crashStart").classList.remove("hidden");
  $("crashCashout").classList.add("hidden");
  $("crashStart").disabled = false;
  $("crashStart").innerHTML = 'НАЧАТЬ РАУНД <span>↗</span>';
  $("crashBet").disabled = false;
}

async function resumeCrashRound() {
  try {
    const data = await api("/v1/casino/crash-active");
    const round = data.round;
    if (!round || round.status !== "active") return;
    activeCrashRoundId = round.round_id;
    crashStartedAt = new Date(round.started_at).getTime();
    crashLastMultiplier = Number(round.current_multiplier) || 1;
    $("crashPanel").classList.remove("hidden");
    document.body.classList.add("game-open");
    $("quickDock").classList.add("hidden");
    $("crashBet").value = (round.bet_kopecks / 100).toFixed(2);
    $("crashBet").disabled = true;
    $("crashStart").classList.add("hidden");
    $("crashCashout").classList.remove("hidden");
    $("crashCashout").disabled = false;
    $("crashVisual").classList.remove("crashed", "cashed");
    $("crashRoundState").textContent = "РАУНД ИДЁТ · ЗАБИРАЙ В ЛЮБОЙ МОМЕНТ";
    updateCrashGraph(round.current_multiplier);
    startCrashAnimation();
    setCrashMessage("Ты вернулся в активный раунд. Можешь забрать результат.");
    stopCrashPolling();
    startCrashAnimation();
    crashPollTimer = setInterval(refreshCrashState, 500);
  } catch (error) {
    console.warn("Не удалось восстановить активный CRASH раунд", error);
  }
}
async function loadCrashHistory() {
  try {
    const data = await api("/v1/casino/crash-history?limit=8");
    const host = $("crashHistory");
    if (!data.items.length) {
      host.innerHTML = '<p class="crash-empty">Пока нет сыгранных раундов</p>';
      return;
    }
    host.innerHTML = data.items.map(item => {
      const won = item.status === "cashed_out";
      const mult = Number(item.final_multiplier).toFixed(2);
      const detail = won ? "Забрал · " + formatMoney(item.payout_kopecks) : "Краш · ставка " + formatMoney(item.bet_kopecks);
      return '<div class="crash-history-row"><div><strong class="' + (won ? "crash-win" : "crash-loss") + '">' + mult + '×</strong><small>' + detail + '</small></div><span>' + (won ? "＋" : "−") + '</span></div>';
    }).join("");
  } catch (error) {
    $("crashHistory").innerHTML = '<p class="crash-empty">История временно недоступна</p>';
  }
}
async function refreshCrashState() {
  if (!activeCrashRoundId || crashPollBusy) return;
  crashPollBusy = true;
  try {
    const round = await api("/v1/casino/crash/" + encodeURIComponent(activeCrashRoundId));
    if (round.status === "active") {
      updateCrashGraph(Math.max(Number(round.current_multiplier) || 1, crashLastMultiplier));
      $("crashRoundState").textContent = "РАУНД ИДЁТ · ЗАБИРАЙ В ЛЮБОЙ МОМЕНТ";
      $("crashVisual").classList.remove("crashed", "cashed");
    } else {
      stopCrashPolling();
      if (round.status === "crashed") {
        updateCrashGraph(round.final_multiplier || round.current_multiplier);
        $("crashVisual").classList.add("crashed");
        playSound("mine");
        $("crashRoundState").textContent = "КРАШ · " + Number(round.final_multiplier || round.current_multiplier).toFixed(2) + "×";
        setCrashMessage("Раунд завершился. Ставка сгорела. Попробуй ещё раз.");
      } else {
        $("crashVisual").classList.add("cashed");
        playSound("cash");
        $("crashRoundState").textContent = "ВЫИГРЫШ ЗАБРАН";
      }
      setCrashIdle();
      await loadWallet();
      $("crashBalance").textContent = $("balance").textContent;
      await loadCrashHistory();
    }
  } catch (error) {
    setCrashMessage(error.message || "Не удалось обновить состояние раунда.");
  } finally {
    crashPollBusy = false;
  }
}
async function startCrash() {
  if (crashStartBusy || activeCrashRoundId) return;
  const amount = Number($("crashBet").value);
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000000) {
    setCrashMessage("Ставка должна быть от 1 до 1 000 000 000 виртуальных ₽.");
    return;
  }
  const betKopecks = Math.round(amount * 100);
  if (!Number.isSafeInteger(betKopecks) || betKopecks <= 0) {
    setCrashMessage("Проверь сумму ставки.");
    return;
  }
  const button = $("crashStart");
  crashStartBusy = true;
  button.disabled = true;
  button.textContent = "ЗАПУСКАЕМ…";
  setCrashMessage("Создаём раунд на сервере…");
  try {
    const round = await api("/v1/casino/crash/start", {
      method: "POST",
      body: JSON.stringify({ bet_kopecks: betKopecks })
    });
    activeCrashRoundId = round.round_id;
    crashStartedAt = round.started_at ? new Date(round.started_at).getTime() : Date.now();
    crashLastMultiplier = Number(round.current_multiplier) || 1;
    $("crashVisual").classList.remove("crashed", "cashed");
    $("crashRoundState").textContent = "РАУНД ИДЁТ · ЗАБИРАЙ В ЛЮБОЙ МОМЕНТ";
    updateCrashGraph(crashLastMultiplier);
    $("crashStart").classList.add("hidden");
    $("crashCashout").classList.remove("hidden");
    $("crashCashout").disabled = false;
    $("crashBet").disabled = true;
    setCrashMessage("Множитель растёт. Нажми «Забрать», пока раунд не завершился.");
    stopCrashPolling();
    startCrashAnimation();
    crashPollTimer = setInterval(refreshCrashState, 500);
    loadWallet().then(() => {
      $("crashBalance").textContent = $("balance").textContent;
    }).catch(() => {});
    await refreshCrashState();
  } catch (error) {
    setCrashMessage(error.message || "Не удалось начать раунд.");
    // Запрос мог выполниться на сервере, даже если ответ потерялся.
    try {
      await resumeCrashRound();
    } catch {}
    if (!activeCrashRoundId) {
      button.disabled = false;
      button.innerHTML = 'НАЧАТЬ РАУНД <span>↗</span>';
      $("crashBet").disabled = false;
    }
  } finally {
    crashStartBusy = false;
  }
}
async function cashoutCrash() {
  if (!activeCrashRoundId || crashCashoutBusy) return;
  crashCashoutBusy = true;
  const roundId = activeCrashRoundId;
  const button = $("crashCashout");
  button.disabled = true;
  button.textContent = "ЗАБИРАЕМ…";
  try {
    const result = await api("/v1/casino/crash/" + encodeURIComponent(roundId) + "/cashout", { method: "POST", body: "{}" });
    stopCrashPolling();
    if (result.status === "cashed_out") {
      $("crashVisual").classList.add("cashed");
      playSound("cash");
      $("crashRoundState").textContent = "ЗАБРАНО · " + Number(result.final_multiplier).toFixed(2) + "×";
      setCrashMessage("Зачислено " + formatMoney(result.payout_kopecks) + " на баланс казино.");
    } else {
      updateCrashGraph(result.final_multiplier || crashLastMultiplier);
      $("crashVisual").classList.add("crashed");
      $("crashRoundState").textContent = "КРАШ";
      setCrashMessage("Не успел забрать — раунд уже завершился.");
    }
    setCrashIdle();
    await loadWallet();
    $("crashBalance").textContent = $("balance").textContent;
    await loadCrashHistory();
  } catch (error) {
    // Если вывод прошёл, а ответ потерялся, сверяем статус — не отправляем выплату повторно.
    setCrashMessage("Проверяем результат операции…");
    await refreshCrashState();
    if (activeCrashRoundId) {
      setCrashMessage(error.message || "Связь прервалась. Можно повторить запрос.");
      button.disabled = false;
    }
  } finally {
    crashCashoutBusy = false;
    if (activeCrashRoundId) {
      button.innerHTML = 'ЗАБРАТЬ <strong id="crashCashoutValue">' + formatMoney(Math.floor(Number($("crashBet").value || 0) * 100 * crashLastMultiplier)) + '</strong>';
      button.disabled = false;
    }
  }
}

let profileHistoryCache = [];
function applyPlayerSettings() {
  if (localStorage.getItem("neon_sound") === null) localStorage.setItem("neon_sound", "true");
  const avatar = localStorage.getItem("neon_profile_avatar") || "violet";
  const avatarSymbols = {violet:"N",cyan:"✦",pink:"⚡",gold:"◇",green:"✧",blue:"★"};
  const avatarEl = $("playerAvatar");
  avatarEl.className = "player-avatar avatar-" + avatar;
  avatarEl.textContent = avatarSymbols[avatar] || "N";
  document.querySelectorAll(".avatar-choice").forEach(el => el.classList.toggle("selected", el.dataset.avatar === avatar));
  const reduced = localStorage.getItem("neon_reduce_motion") === "true";
  const sound = localStorage.getItem("neon_sound") !== "false";
  $("settingMotion").checked = reduced;
  $("settingSound").checked = sound;
  document.body.classList.toggle("reduce-motion", reduced);
}
async function loadPlayerProfile() {
  applyPlayerSettings();
  $("profileUsername").textContent = currentUser?.username || "Игрок";
  $("profileEmail").textContent = currentUser?.email || "—";
  $("profileAccount").textContent = "NEON ID · " + (currentUser?.account_id || "—");
  $("profileJoined").textContent = currentUser?.created_at ? new Date(currentUser.created_at).toLocaleDateString("ru-RU") : "—";
  const sources = [
    ["CRASH", "/v1/casino/crash-history?limit=30"],
    ["MINES", "/v1/casino/mines-history?limit=30"],
    ["ЛЕСЕНКА", "/v1/casino/ladder-history?limit=30"],
    ["BLACKJACK", "/v1/casino/blackjack-history?limit=30"],
    ["PLINKO", "/v1/casino/plinko-history?limit=30"],
    ["РУЛЕТКА", "/v1/casino/roulette-history?limit=30"]
  ];
  try {
    const results = await Promise.allSettled(sources.map(([,url]) => api(url)));
    const items = [];
    results.forEach((result,index) => {
      if(result.status !== "fulfilled") return;
      const game = sources[index][0];
      const rows = result.value.items || [];
      rows.forEach(row => items.push({...row,game,
        final_multiplier: row.final_multiplier ?? row.multiplier ?? (Number(row.bet_kopecks)>0 ? Number(row.payout_kopecks||0)/Number(row.bet_kopecks) : 0)
      }));
    });
    items.sort((a,b) => new Date(b.started_at || b.created_at || 0) - new Date(a.started_at || a.created_at || 0));
    profileHistoryCache = items.slice(0,60);
    const wins = items.filter(x => Number(x.payout_kopecks || 0) > Number(x.bet_kopecks || 0));
    const payout = wins.reduce((sum,x) => sum + Number(x.payout_kopecks || 0),0);
    const best = wins.reduce((max,x) => Math.max(max,Number(x.final_multiplier || x.multiplier || 0)),0);
    $("statRounds").textContent = String(items.length);
    $("statWins").textContent = String(wins.length);
    $("statPayout").textContent = formatMoney(payout);
    $("statBest").textContent = best ? best.toFixed(2) + "×" : "—";
    const playedGames = new Set(results.flatMap((result,index) => result.status==="fulfilled" && (result.value.items||[]).length ? [sources[index][0]] : []));
    const achievements = [
      ["✦ Первый раунд","Сыграй первую игру",items.length>=1],
      ["◇ Исследователь","Попробуй 3 разных режима",playedGames.size>=3],
      ["⚡ Активный игрок","Заверши 10 раундов",items.length>=10],
      ["● Путь шарика","Сыграй в Plinko",playedGames.has("PLINKO")]
    ];
    const achievementHost=$("achievementGrid");
    if(achievementHost){achievementHost.replaceChildren();achievements.forEach(([name,description,unlocked])=>{const card=document.createElement("div");card.className="achievement-item"+(unlocked?" unlocked":"");const title=document.createElement("b");title.textContent=(unlocked?"✓ ":"◌ ")+name;const detail=document.createElement("small");detail.textContent=description;card.append(title,detail);achievementHost.appendChild(card);});}
    const host=$("profileHistory");host.replaceChildren();
    if(!profileHistoryCache.length){host.innerHTML='<p class="profile-empty">История появится после первой игры.</p>';return;}
    profileHistoryCache.forEach(item=>{
      const won=Number(item.payout_kopecks||0)>Number(item.bet_kopecks||0);
      const row=document.createElement("div");row.className="profile-history-row";
      const info=document.createElement("div");
      const heading=document.createElement("b");heading.className=won?"history-win":"history-loss";heading.textContent=item.game;
      const detail=document.createElement("small");
      const date=item.started_at||item.created_at;
      detail.textContent=(date?new Date(date).toLocaleString("ru-RU"):"—")+" · Ставка "+formatMoney(item.bet_kopecks||0)+" · Выплата "+formatMoney(item.payout_kopecks||0);
      info.append(heading,detail);
      const mult=document.createElement("strong");mult.textContent=Number(item.final_multiplier||item.multiplier||0).toFixed(2)+"×";
      const amount=document.createElement("strong");amount.className=won?"history-win":"history-loss";
      amount.textContent=(won?"+":"−")+formatMoney(won?item.payout_kopecks||0:item.bet_kopecks||0);
      row.append(info,mult,amount);host.appendChild(row);
    });
  } catch (error) {
    $("profileHistory").innerHTML = '<p class="profile-empty">История временно недоступна. Попробуй обновить профиль позже.</p>';
    $("statRounds").textContent = $("statWins").textContent = $("statPayout").textContent = $("statBest").textContent = "—";
  }
}
document.querySelectorAll("[data-avatar]").forEach(button => button.addEventListener("click", () => {
  localStorage.setItem("neon_profile_avatar", button.dataset.avatar);
  applyPlayerSettings();
}));
$("settingMotion").addEventListener("change", () => {
  localStorage.setItem("neon_reduce_motion", String($("settingMotion").checked));
  applyPlayerSettings();
});
$("settingSound").addEventListener("change", () => { localStorage.setItem("neon_sound", String($("settingSound").checked)); if ($("settingSound").checked) playSound("win"); });
$("profileLogout").addEventListener("click", logout);
$("profileBack").addEventListener("click", () => {
  $("profileScreen").classList.add("hidden");
  $("plinkoPanel").classList.add("hidden");
  $("roulettePanel").classList.add("hidden");
  document.body.classList.remove("game-open");
  $("quickDock").classList.remove("hidden");
  $("games").scrollIntoView({behavior:"smooth",block:"start"});
  document.querySelectorAll("[data-dock]").forEach(el => el.classList.toggle("active",el.dataset.dock==="games"));
});
document.querySelectorAll("[data-dock]").forEach((button) => {
  button.addEventListener("click", async () => {
    const target = button.dataset.dock;
    document.querySelectorAll("[data-dock]").forEach(item => item.classList.toggle("active", item === button));
    if (target === "games") {
      $("crashPanel").classList.add("hidden");
      $("minesPanel").classList.add("hidden");
      $("ladderPanel").classList.add("hidden");
      $("blackjackPanel").classList.add("hidden");
      $("profileScreen").classList.add("hidden");
      $("plinkoPanel").classList.add("hidden");
      $("roulettePanel").classList.add("hidden");
      document.body.classList.remove("game-open");
      $("quickDock").classList.remove("hidden");
      $("games").scrollIntoView({behavior:"smooth",block:"start"});
    } else if (target === "home") {
      $("profileScreen").classList.add("hidden");
      $("crashPanel").classList.add("hidden");
      $("minesPanel").classList.add("hidden");
      $("ladderPanel").classList.add("hidden");
      $("blackjackPanel").classList.add("hidden");
      document.body.classList.remove("game-open");
      $("quickDock").classList.remove("hidden");
      window.scrollTo({top:0,behavior:"smooth"});
    } else if (target === "crash") {
      $("profileScreen").classList.add("hidden");
      $("minesPanel").classList.add("hidden");
      $("ladderPanel").classList.add("hidden");
      $("blackjackPanel").classList.add("hidden");
      $("crashPanel").classList.remove("hidden");
      document.body.classList.add("game-open");
      $("quickDock").classList.add("hidden");
      $("crashBalance").textContent = $("balance").textContent;
      await loadCrashHistory();
      $("crashPanel").scrollTop = 0;
    } else if (target === "profile") {
      $("crashPanel").classList.add("hidden");
      $("minesPanel").classList.add("hidden");
      $("ladderPanel").classList.add("hidden");
      $("blackjackPanel").classList.add("hidden");
      $("roulettePanel").classList.add("hidden");
      $("plinkoPanel").classList.add("hidden");
      $("profileScreen").classList.remove("hidden");
      document.body.classList.add("game-open");
      $("quickDock").classList.add("hidden");
      await loadPlayerProfile();
      $("profileScreen").scrollIntoView({behavior:"smooth",block:"start"});
    } else if (target === "balance") {
      $("depositOpen").click();
    }
  });
});

let activeMinesRoundId = null;
let minesBusy = false;
let minesCurrent = null;
function setMinesMessage(message) { $("minesFeedback").textContent = message; }
function updateMinesDisplay(round) {
  minesCurrent = round;
  $("minesMultiplier").textContent = Number(round.multiplier || 1).toFixed(2) + "×";
  $("minesCashoutValue").textContent = formatMoney(Math.floor(Number(round.bet_kopecks || 0) * Number(round.multiplier || 1)));
  $("minesRoundState").textContent = round.status === "active" ? "РАУНД ИДЁТ" : round.status === "lost" ? "МИНА · РАУНД ЗАВЕРШЁН" : "ВЫИГРЫШ ЗАБРАН";
  const opened = new Set(round.opened_cells || []);
  const mines = new Set(round.mine_cells || []);
  document.querySelectorAll(".mine-cell").forEach((cell, index) => {
    cell.disabled = round.status !== "active" || opened.has(index);
    if (opened.has(index)) { cell.classList.add("safe"); cell.textContent = "✦"; }
    if (mines.has(index)) { cell.classList.add("bomb"); cell.textContent = "✹"; }
    else if (round.status !== "active" && !opened.has(index)) cell.classList.add("missed");
  });
  $("minesStart").classList.toggle("hidden", round.status === "active");
  $("minesStart").disabled = round.status === "active";
  $("minesCashout").classList.toggle("hidden", round.status !== "active");
  $("minesCashout").disabled = !round.safe_count;
  $("minesBet").disabled = round.status === "active";
  $("minesCount").disabled = round.status === "active";
}
function renderMinesBoard() {
  const board = $("minesBoard");
  board.innerHTML = "";
  for (let i=0;i<25;i++) {
    const cell = document.createElement("button");
    cell.type = "button"; cell.className = "mine-cell"; cell.dataset.cell = String(i);
    cell.setAttribute("aria-label", "Клетка " + (i+1));
    cell.textContent = "＋";
    cell.addEventListener("click", () => pickMinesCell(i));
    board.appendChild(cell);
  }
}
function resetMinesBoard() {
  activeMinesRoundId = null; minesCurrent = null;
  renderMinesBoard();
  $("minesStart").classList.remove("hidden"); $("minesStart").disabled = false;
  $("minesCashout").classList.add("hidden");
  $("minesBet").disabled = false; $("minesCount").disabled = false;
  $("minesMultiplier").textContent = "1.00×";
  $("minesRoundState").textContent = "ГОТОВ К ИГРЕ";
}
async function resumeMinesRound() {
  try {
    const data = await api("/v1/casino/mines-active");
    if (!data.round) return;
    const round = data.round;
    activeMinesRoundId = round.round_id;
    $("minesBet").value = (round.bet_kopecks/100).toFixed(2);
    $("minesCount").value = String(round.mine_count);
    renderMinesBoard(); updateMinesDisplay(round);
    $("minesBalance").textContent = $("balance").textContent;
    $("minesPanel").classList.remove("hidden");
    $("crashPanel").classList.add("hidden");
    document.body.classList.add("game-open");
    $("quickDock").classList.add("hidden");
    setMinesMessage("Ты вернулся в активную игру. Продолжай или забери выплату.");
  } catch (_) {}
}
async function startMines() {
  if (minesBusy || activeMinesRoundId) return;
  const amount = Number($("minesBet").value);
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000000) { setMinesMessage("Ставка должна быть от 1 до 1 000 000 000 виртуальных ₽."); return; }
  minesBusy = true; $("minesStart").disabled = true; setMinesMessage("Создаём поле на сервере…");
  try {
    const round = await api("/v1/casino/mines/start", {method:"POST",body:JSON.stringify({bet_kopecks:Math.round(amount*100),mine_count:Number($("minesCount").value)})});
    activeMinesRoundId = round.round_id;
    renderMinesBoard(); updateMinesDisplay(round);
    $("minesBalance").textContent = $("balance").textContent;
    await loadWallet();
    $("minesBalance").textContent = $("balance").textContent;
    setMinesMessage("Поле готово. Выбирай клетку — мины скрыты сервером.");
    playSound("start");
  } catch(error) {
    setMinesMessage(error.message || "Не удалось начать MINES.");
    $("minesStart").disabled = false;
  } finally { minesBusy = false; }
}
async function pickMinesCell(cell) {
  if (!activeMinesRoundId || minesBusy || !minesCurrent || minesCurrent.status !== "active") return;
  minesBusy = true;
  const target = document.querySelector('.mine-cell[data-cell="' + cell + '"]');
  if (target) target.disabled = true;
  try {
    const round = await api("/v1/casino/mines/" + encodeURIComponent(activeMinesRoundId) + "/pick", {method:"POST",body:JSON.stringify({cell})});
    updateMinesDisplay(round);
    if (round.status === "lost") {
      playSound("mine"); setMinesMessage("БАХ! Ты попал на мину. Ставка потеряна. Попробуй ещё раз.");
      activeMinesRoundId = null; await loadWallet();
    } else if (round.status === "won") {
      playSound("win"); setMinesMessage("Все безопасные клетки открыты! Выплата " + formatMoney(round.payout_kopecks) + " зачислена.");
      activeMinesRoundId = null; await loadWallet();
    } else {
      playSound("safe");
      setMinesMessage("Безопасно! " + round.safe_count + " клеток открыто · множитель " + Number(round.multiplier).toFixed(2) + "×.");
    }
    $("minesBalance").textContent = $("balance").textContent;
  } catch(error) {
    setMinesMessage(error.message || "Не удалось открыть клетку.");
    if (target) target.disabled = false;
  } finally { minesBusy = false; }
}
async function cashoutMines() {
  if (!activeMinesRoundId || minesBusy || !minesCurrent || !minesCurrent.safe_count) return;
  minesBusy = true; $("minesCashout").disabled = true;
  try {
    const round = await api("/v1/casino/mines/" + encodeURIComponent(activeMinesRoundId) + "/cashout", {method:"POST",body:"{}"});
    updateMinesDisplay(round); activeMinesRoundId = null;
    playSound("cash");
    setMinesMessage("Выплата " + formatMoney(round.payout_kopecks) + " зачислена на баланс казино.");
    await loadWallet(); $("minesBalance").textContent = $("balance").textContent;
  } catch(error) {
    setMinesMessage(error.message || "Не удалось забрать выплату.");
    $("minesCashout").disabled = false;
  } finally { minesBusy = false; }
}
renderMinesBoard();
$("minesStart").addEventListener("click", startMines);
$("minesCashout").addEventListener("click", cashoutMines);
$("openMines").addEventListener("click", async () => {
  $("crashPanel").classList.add("hidden");
  $("ladderPanel").classList.add("hidden");
  $("blackjackPanel").classList.add("hidden");
  $("minesPanel").classList.remove("hidden");
  document.body.classList.add("game-open");
  $("quickDock").classList.add("hidden");
  $("minesBalance").textContent = $("balance").textContent;
  await resumeMinesRound();
  if (!activeMinesRoundId) resetMinesBoard();
});
$("closeMines").addEventListener("click", () => {
  if (activeMinesRoundId) { setMinesMessage("Раунд сохранён. Вернись в MINES, чтобы продолжить или забрать выплату."); }
  $("minesPanel").classList.add("hidden");
  document.body.classList.remove("game-open");
  $("quickDock").classList.remove("hidden");
  $("games").scrollIntoView({behavior:"smooth",block:"start"});
});
document.querySelectorAll("[data-mines-bet]").forEach(button => button.addEventListener("click", () => {
  if (!$("minesBet").disabled) $("minesBet").value = button.dataset.minesBet;
}));


let activeLadderRoundId = null;
let ladderBusy = false;
let ladderCurrent = null;

function setLadderMessage(message) { $("ladderFeedback").textContent = message; }

function renderLadderBoard(round) {
  const host = $("ladderBoard");
  host.innerHTML = "";
  const reached = Number(round?.reached_steps || 0);
  const revealed = Array.isArray(round?.safe_sides) ? round.safe_sides : null;
  for (let step = 7; step >= 0; step--) {
    const row = document.createElement("div");
    row.className = "ladder-row" + (step < reached ? " completed" : "") + (step === reached && round?.status === "active" ? " current" : "");
    const number = document.createElement("span");
    number.className = "ladder-step-number";
    number.textContent = String(step + 1).padStart(2, "0");
    row.appendChild(number);
    if (step < reached) {
      const done = document.createElement("div");
      done.className = "ladder-complete-mark";
      done.textContent = "✓";
      done.setAttribute("aria-label", "Ступень пройдена");
      row.appendChild(done);
    } else {
      for (let side = 0; side < 2; side++) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ladder-door";
        button.textContent = side === 0 ? "←" : "→";
        button.setAttribute("aria-label", (side === 0 ? "Левая" : "Правая") + " дверь, ступень " + (step + 1));
        const active = round?.status === "active" && step === reached;
        button.disabled = !active || ladderBusy;
        if (revealed && revealed[step] === side) {
          button.classList.add("ladder-safe");
          button.textContent = "✦";
        } else if (revealed && step >= reached) {
          button.classList.add("ladder-trap");
          button.textContent = "✕";
        }
        if (revealed && round?.status === "lost" && step === reached && revealed[step] !== side) {
          button.classList.add("ladder-hit");
        }
        button.addEventListener("click", () => pickLadderStep(step, side));
        row.appendChild(button);
      }
    }
    host.appendChild(row);
  }
}

function updateLadderDisplay(round) {
  ladderCurrent = round;
  const steps = Number(round.reached_steps || 0);
  const multiplier = Number(round.multiplier || 1);
  $("ladderMultiplier").textContent = multiplier.toFixed(2) + "×";
  $("ladderCashoutValue").textContent = formatMoney(Math.floor(Number(round.bet_kopecks || 0) * multiplier));
  $("ladderNextValue").textContent = formatMoney(Math.floor(Number(round.bet_kopecks || 0) * 1.98 ** (steps + 1)));
  $("ladderRoundState").textContent = round.status === "active" ? "ПОДЪЁМ · СТУПЕНЬ " + (steps + 1) + " ИЗ 8" : round.status === "lost" ? "НЕУДАЧНЫЙ ШАГ" : "ФИНИШ · ВЫИГРЫШ";
  renderLadderBoard(round);
  $("ladderStart").classList.toggle("hidden", round.status === "active");
  $("ladderStart").disabled = round.status === "active";
  $("ladderCashout").classList.toggle("hidden", round.status !== "active");
  $("ladderCashout").disabled = steps <= 0 || ladderBusy;
  $("ladderBet").disabled = round.status === "active";
}

function resetLadderBoard() {
  activeLadderRoundId = null;
  ladderCurrent = null;
  updateLadderDisplay({status:"ready",bet_kopecks:Math.round(Number($("ladderBet").value || 10)*100),reached_steps:0,multiplier:1});
  $("ladderStart").classList.remove("hidden");
  $("ladderStart").disabled = false;
  $("ladderCashout").classList.add("hidden");
  $("ladderBet").disabled = false;
  $("ladderNextValue").textContent = formatMoney(Math.floor(Number($("ladderBet").value || 10)*100*1.98));
  $("ladderRoundState").textContent = "ГОТОВ К ИГРЕ";
  renderLadderBoard({status:"ready",reached_steps:0});
}

async function resumeLadderRound() {
  try {
    const data = await api("/v1/casino/ladder-active");
    if (!data.round) return;
    activeLadderRoundId = data.round.round_id;
    updateLadderDisplay(data.round);
    $("ladderBet").value = (data.round.bet_kopecks / 100).toFixed(2);
    $("ladderBalance").textContent = $("balance").textContent;
    $("ladderPanel").classList.remove("hidden");
    $("crashPanel").classList.add("hidden");
    $("minesPanel").classList.add("hidden");
    document.body.classList.add("game-open");
    $("quickDock").classList.add("hidden");
    setLadderMessage("Активная игра восстановлена. Продолжай подъём или забери выплату.");
  } catch (error) {
    console.warn("Не удалось восстановить ЛЕСЕНКУ", error);
  }
}

async function startLadder() {
  if (ladderBusy || activeLadderRoundId) return;
  const amount = Number($("ladderBet").value);
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000000) {
    setLadderMessage("Ставка должна быть от 1 до 1 000 000 000 виртуальных ₽.");
    return;
  }
  const bet = Math.round(amount * 100);
  if (!Number.isSafeInteger(bet) || bet <= 0) {
    setLadderMessage("Проверь сумму ставки.");
    return;
  }
  ladderBusy = true;
  $("ladderStart").disabled = true;
  setLadderMessage("Готовим лесенку на сервере…");
  try {
    const round = await api("/v1/casino/ladder/start", {method:"POST",body:JSON.stringify({bet_kopecks:bet})});
    activeLadderRoundId = round.round_id;
    updateLadderDisplay(round);
    await loadWallet();
    $("ladderBalance").textContent = $("balance").textContent;
    setLadderMessage("Раунд начался. Выбирай левую или правую дверь на первой ступени.");
    playSound("start");
  } catch (error) {
    setLadderMessage(error.message || "Не удалось начать ЛЕСЕНКУ.");
    try { await resumeLadderRound(); } catch (_) {}
    if (!activeLadderRoundId) $("ladderStart").disabled = false;
  } finally {
    ladderBusy = false;
    if (ladderCurrent?.status === "active") renderLadderBoard(ladderCurrent);
  }
}

async function pickLadderStep(step, side) {
  if (!activeLadderRoundId || ladderBusy || !ladderCurrent || ladderCurrent.status !== "active" || step !== ladderCurrent.reached_steps) return;
  ladderBusy = true;
  renderLadderBoard(ladderCurrent);
  try {
    const round = await api("/v1/casino/ladder/" + encodeURIComponent(activeLadderRoundId) + "/pick", {
      method:"POST", body:JSON.stringify({step,side})
    });
    updateLadderDisplay(round);
    if (round.status === "lost") {
      activeLadderRoundId = null;
      playSound("mine");
      setLadderMessage("Не та дверь! Подъём завершён, ставка потеряна. Попробуй ещё раз.");
      await loadWallet();
    } else if (round.status === "won") {
      activeLadderRoundId = null;
      playSound("win");
      setLadderMessage("Ты прошёл всю лесенку! Выплата " + formatMoney(round.payout_kopecks) + " зачислена.");
      await loadWallet();
    } else {
      playSound("safe");
      setLadderMessage("Есть! Ступень пройдена · множитель " + Number(round.multiplier).toFixed(2) + "×. Продолжай или забери выплату.");
    }
    $("ladderBalance").textContent = $("balance").textContent;
  } catch (error) {
    setLadderMessage(error.message || "Не удалось сделать шаг.");
  } finally {
    ladderBusy = false;
    if (ladderCurrent?.status === "active") renderLadderBoard(ladderCurrent);
  }
}

async function cashoutLadder() {
  if (!activeLadderRoundId || ladderBusy || !ladderCurrent || ladderCurrent.reached_steps <= 0) return;
  ladderBusy = true;
  $("ladderCashout").disabled = true;
  try {
    const round = await api("/v1/casino/ladder/" + encodeURIComponent(activeLadderRoundId) + "/cashout", {method:"POST",body:"{}"});
    updateLadderDisplay(round);
    activeLadderRoundId = null;
    playSound("cash");
    setLadderMessage("Зачислено " + formatMoney(round.payout_kopecks) + " на баланс казино.");
    await loadWallet();
    $("ladderBalance").textContent = $("balance").textContent;
  } catch (error) {
    setLadderMessage(error.message || "Не удалось забрать выплату.");
    $("ladderCashout").disabled = false;
  } finally {
    ladderBusy = false;
  }
}

$("ladderStart").addEventListener("click", startLadder);
$("ladderCashout").addEventListener("click", cashoutLadder);

let activeBlackjackRoundId = null;
let blackjackBusy = false;
let blackjackCurrent = null;

function blackjackMessage(message) { $("bjFeedback").textContent = message; }

function blackjackCardNode(card, hidden = false) {
  const node = document.createElement("div");
  node.className = "bj-card" + (hidden ? " bj-card-back" : (card.suit === "♥" || card.suit === "♦" ? " bj-red" : ""));
  if (hidden) {
    node.innerHTML = '<span class="bj-back-logo">N</span>';
    node.setAttribute("aria-label", "Закрытая карта");
    return node;
  }
  const top = document.createElement("span");
  top.className = "bj-card-corner";
  top.textContent = card.rank + card.suit;
  const center = document.createElement("b");
  center.textContent = card.suit;
  const bottom = document.createElement("span");
  bottom.className = "bj-card-corner bj-card-bottom";
  bottom.textContent = card.rank + card.suit;
  node.append(top, center, bottom);
  node.setAttribute("aria-label", card.rank + " " + card.suit);
  return node;
}

function renderBlackjackCards(hostId, cards, hidden = false) {
  const host = $(hostId);
  host.innerHTML = "";
  (cards || []).forEach(card => host.appendChild(blackjackCardNode(card)));
  if (hidden) host.appendChild(blackjackCardNode(null, true));
}

function updateBlackjackDisplay(round) {
  blackjackCurrent = round;
  renderBlackjackCards("bjPlayerCards", round.player_cards || []);
  renderBlackjackCards("bjDealerCards", round.dealer_cards || [], Boolean(round.dealer_hidden));
  $("bjPlayerValue").textContent = String(round.player_value ?? "—");
  $("bjDealerValue").textContent = round.dealer_hidden ? "?" : String(round.dealer_value ?? "—");
  const states = {
    active: "ТВОЙ ХОД",
    won: "ПОБЕДА",
    lost: "ДИЛЕР ПОБЕДИЛ",
    push: "НИЧЬЯ",
    blackjack: "BLACKJACK · 3:2"
  };
  $("bjRoundState").textContent = states[round.status] || "РАЗДАЧА";
  $("bjStart").classList.toggle("hidden", round.status === "active");
  $("bjStart").disabled = round.status === "active" || blackjackBusy;
  $("bjBet").disabled = round.status === "active";
  $("bjActions").classList.toggle("hidden", round.status !== "active");
  $("bjHit").disabled = blackjackBusy;
  $("bjStand").disabled = blackjackBusy;
  $("bjDouble").disabled = blackjackBusy || round.player_cards.length !== 2 || round.doubled;
  $("bjDouble").classList.toggle("hidden", round.player_cards.length !== 2 || round.doubled);
}

function resetBlackjack() {
  activeBlackjackRoundId = null;
  blackjackCurrent = null;
  $("bjPlayerCards").innerHTML = "";
  $("bjDealerCards").innerHTML = "";
  $("bjPlayerValue").textContent = $("bjDealerValue").textContent = "—";
  $("bjRoundState").textContent = "СДЕЛАЙ СТАВКУ И НАЧНИ ИГРУ";
  $("bjStart").classList.remove("hidden");
  $("bjStart").disabled = false;
  $("bjActions").classList.add("hidden");
  $("bjBet").disabled = false;
  blackjackMessage("Цель — набрать больше очков, чем дилер, но не больше 21.");
}

async function resumeBlackjackRound() {
  try {
    const data = await api("/v1/casino/blackjack-active");
    if (!data.round) return;
    activeBlackjackRoundId = data.round.round_id;
    updateBlackjackDisplay(data.round);
    $("bjBet").value = (data.round.bet_kopecks / 100).toFixed(2);
    $("bjBalance").textContent = $("balance").textContent;
    $("blackjackPanel").classList.remove("hidden");
    $("crashPanel").classList.add("hidden");
    $("minesPanel").classList.add("hidden");
    $("ladderPanel").classList.add("hidden");
    document.body.classList.add("game-open");
    $("quickDock").classList.add("hidden");
    blackjackMessage("Активная раздача восстановлена. Продолжай игру.");
  } catch (error) {
    console.warn("Не удалось восстановить BLACKJACK", error);
  }
}

async function startBlackjack() {
  if (blackjackBusy || activeBlackjackRoundId) return;
  const amount = Number($("bjBet").value);
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000000) {
    blackjackMessage("Ставка должна быть от 1 до 1 000 000 000 виртуальных ₽.");
    return;
  }
  const bet = Math.round(amount * 100);
  if (!Number.isSafeInteger(bet) || bet <= 0) {
    blackjackMessage("Проверь сумму ставки.");
    return;
  }
  blackjackBusy = true;
  $("bjStart").disabled = true;
  blackjackMessage("Перемешиваем колоду и раздаём карты…");
  try {
    const round = await api("/v1/casino/blackjack/start", {method:"POST",body:JSON.stringify({bet_kopecks:bet})});
    activeBlackjackRoundId = round.status === "active" ? round.round_id : null;
    updateBlackjackDisplay(round);
    await loadWallet();
    $("bjBalance").textContent = $("balance").textContent;
    if (round.status === "blackjack") {
      playSound("win");
      blackjackMessage("Натуральный блэкджек! Выплата 3:2 зачислена на баланс.");
    } else if (round.status === "push") {
      blackjackMessage("У дилера тоже блэкджек. Ставка возвращена.");
    } else if (round.status === "lost") {
      playSound("mine");
      blackjackMessage("У дилера блэкджек. В этой раздаче победил дилер.");
    } else {
      playSound("start");
      blackjackMessage("Карты на столе. Твой ход — взять карту или остановиться.");
    }
  } catch (error) {
    blackjackMessage(error.message || "Не удалось начать раздачу.");
  } finally {
    blackjackBusy = false;
    if (blackjackCurrent) updateBlackjackDisplay(blackjackCurrent);
  }
}

async function blackjackAction(action) {
  if (!activeBlackjackRoundId || blackjackBusy || !blackjackCurrent || blackjackCurrent.status !== "active") return;
  blackjackBusy = true;
  updateBlackjackDisplay(blackjackCurrent);
  try {
    const round = await api("/v1/casino/blackjack/" + encodeURIComponent(activeBlackjackRoundId) + "/action", {
      method:"POST", body:JSON.stringify({action})
    });
    updateBlackjackDisplay(round);
    if (round.status !== "active") {
      activeBlackjackRoundId = null;
      await loadWallet();
      $("bjBalance").textContent = $("balance").textContent;
      if (round.status === "won") {
        playSound("win");
        blackjackMessage("Победа! Дилер проиграл. Выплата " + formatMoney(round.payout_kopecks) + " зачислена.");
      } else if (round.status === "push") {
        playSound("cash");
        blackjackMessage("Ничья. Ставка возвращена на баланс.");
      } else {
        playSound("mine");
        blackjackMessage("Перебор или у дилера больше очков. Раунд завершён.");
      }
    } else {
      playSound("safe");
      blackjackMessage("Твой счёт: " + round.player_value + ". Решай — ещё карту или хватит.");
    }
  } catch (error) {
    blackjackMessage(error.message || "Не удалось выполнить действие.");
  } finally {
    blackjackBusy = false;
    if (blackjackCurrent) updateBlackjackDisplay(blackjackCurrent);
  }
}

$("bjStart").addEventListener("click", startBlackjack);
$("bjHit").addEventListener("click", () => blackjackAction("hit"));
$("bjStand").addEventListener("click", () => blackjackAction("stand"));
$("bjDouble").addEventListener("click", () => blackjackAction("double"));
$("openBlackjack").addEventListener("click", async () => {
  $("crashPanel").classList.add("hidden");
  $("minesPanel").classList.add("hidden");
  $("ladderPanel").classList.add("hidden");
  $("blackjackPanel").classList.remove("hidden");
  document.body.classList.add("game-open");
  $("quickDock").classList.add("hidden");
  $("bjBalance").textContent = $("balance").textContent;
  await resumeBlackjackRound();
  if (!activeBlackjackRoundId) resetBlackjack();
});
$("closeBlackjack").addEventListener("click", () => {
  if (activeBlackjackRoundId) blackjackMessage("Раздача сохранена на сервере. Вернись, чтобы продолжить.");
  $("blackjackPanel").classList.add("hidden");
  document.body.classList.remove("game-open");
  $("quickDock").classList.remove("hidden");
  $("games").scrollIntoView({behavior:"smooth",block:"start"});
});
document.querySelectorAll("[data-bj-bet]").forEach(button => button.addEventListener("click", () => {
  if (!$("bjBet").disabled) $("bjBet").value = button.dataset.bjBet;
}));

$("openLadder").addEventListener("click", async () => {
  $("crashPanel").classList.add("hidden");
  $("minesPanel").classList.add("hidden");
  $("blackjackPanel").classList.add("hidden");
  $("ladderPanel").classList.remove("hidden");
  document.body.classList.add("game-open");
  $("quickDock").classList.add("hidden");
  $("ladderBalance").textContent = $("balance").textContent;
  await resumeLadderRound();
  if (!activeLadderRoundId) resetLadderBoard();
});
$("closeLadder").addEventListener("click", () => {
  if (activeLadderRoundId) setLadderMessage("Раунд сохранён на сервере. Вернись в ЛЕСЕНКУ, чтобы продолжить.");
  $("ladderPanel").classList.add("hidden");
  document.body.classList.remove("game-open");
  $("quickDock").classList.remove("hidden");
  $("games").scrollIntoView({behavior:"smooth",block:"start"});
});
document.querySelectorAll("[data-ladder-bet]").forEach(button => button.addEventListener("click", () => {
  if (!$("ladderBet").disabled) {
    $("ladderBet").value = button.dataset.ladderBet;
    $("ladderNextValue").textContent = formatMoney(Math.floor(Number(button.dataset.ladderBet) * 100 * 1.98));
  }
}));

$("openCrash").addEventListener("click", async () => {
  $("crashPanel").classList.remove("hidden");
  $("minesPanel").classList.add("hidden");
  $("ladderPanel").classList.add("hidden");
  $("blackjackPanel").classList.add("hidden");
  document.body.classList.add("game-open");
  $("quickDock").classList.add("hidden");
  $("crashBalance").textContent = $("balance").textContent;
  await loadCrashHistory();
  $("crashPanel").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("closeCrash").addEventListener("click", () => {
  $("crashPanel").classList.add("hidden");
  document.body.classList.remove("game-open");
  $("quickDock").classList.remove("hidden");
  $("games").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("crashStart").addEventListener("click", startCrash);
$("crashCashout").addEventListener("click", cashoutCrash);
document.querySelectorAll("[data-bet]").forEach(button => button.addEventListener("click", () => {
  if (!$("crashBet").disabled) $("crashBet").value = button.dataset.bet;
}));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && activeCrashRoundId) refreshCrashState();
});


/* NEON EUROPEAN ROULETTE — server decides every outcome */
const rouletteRedNumbers = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
let rouletteBets = [];
let rouletteBusy = false;
let rouletteRotation = 0;
let rouletteRequestKey = null;
function rouletteColor(number){return number===0?"green":rouletteRedNumbers.has(number)?"red":"black";}
function rouletteLabel(selection,value){
  const labels={number:"Число "+value,color:value==="red"?"Красное":"Чёрное",parity:value==="odd"?"Нечёт":"Чёт",half:value==="low"?"1–18":"19–36",dozen:value+"-я дюжина",column:value+"-я колонка"};
  return labels[selection]||String(value);
}
function rouletteMessage(message){$("rouletteFeedback").textContent=message;}
function renderRouletteSlip(){
  const host=$("rouletteSlip");host.innerHTML="";
  if(!rouletteBets.length){host.innerHTML='<p class="crash-empty">Выбери числа или исходы на поле</p>';}
  rouletteBets.forEach((bet,index)=>{
    const row=document.createElement("div");row.className="roulette-slip-row";
    const name=document.createElement("span");name.textContent=rouletteLabel(bet.selection,bet.value);
    const amount=document.createElement("b");amount.textContent=formatMoney(bet.amount_kopecks);
    const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.setAttribute("aria-label","Убрать ставку");
    remove.addEventListener("click",()=>{rouletteBets.splice(index,1);renderRouletteSlip();});
    row.append(name,amount,remove);host.appendChild(row);
  });
  const total=rouletteBets.reduce((sum,bet)=>sum+bet.amount_kopecks,0);
  $("rouletteTotal").textContent=formatMoney(total);
  $("rouletteSpin").disabled=!rouletteBets.length||rouletteBusy;
}
function addRouletteBet(selection,value){
  if(rouletteBusy)return;
  const amount=Number($("rouletteBet").value);
  if(!Number.isFinite(amount)||amount<1||amount > 1000000000){rouletteMessage("Ставка должна быть от 1 до 1 000 000 000 виртуальных ₽.");return;}
  const amount_kopecks=Math.round(amount*100);
  if(!Number.isSafeInteger(amount_kopecks)||amount_kopecks<=0){rouletteMessage("Проверь сумму ставки.");return;}
  const key=selection+":"+value;
  const existing=rouletteBets.find(b=>b.selection+":"+b.value===key);
  if(existing)existing.amount_kopecks+=amount_kopecks;
  else if(rouletteBets.length>=36){rouletteMessage("Можно добавить не более 36 ставок за раунд.");return;}
  else rouletteBets.push({selection,value:String(value),amount_kopecks});
  renderRouletteSlip();rouletteMessage("Ставка добавлена. Можно выбрать ещё исход.");
}
const EUROPEAN_WHEEL_ORDER=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
function buildRouletteWheel(){
  const track=$("rouletteWheelTrack");track.innerHTML="";
  const step=360/37;
  const colors=EUROPEAN_WHEEL_ORDER.map(n=>n===0?"#13734f":rouletteColor(n)==="red"?"#a72b40":"#17171d");
  const stops=colors.map((color,i)=>color+" "+(i*step).toFixed(4)+"deg "+((i+1)*step).toFixed(4)+"deg").join(",");
  track.style.background="conic-gradient(from -"+(step/2).toFixed(4)+"deg,"+stops+")";
  EUROPEAN_WHEEL_ORDER.forEach((number,index)=>{
    const label=document.createElement("span");label.className="roulette-wheel-pocket "+(number===0?"green":rouletteColor(number));
    label.textContent=String(number);
    label.style.setProperty("--pocket",String(index));
    const angle=index*step;
    label.style.transform="translate(-50%,-50%) rotate("+angle+"deg) translateY(-"+(window.innerWidth<560?106:120)+"px) rotate("+(-angle)+"deg)";
    track.appendChild(label);
  });
}
function buildRouletteGrid(){
  const host=$("rouletteNumberGrid");host.innerHTML="";
  const zero=document.createElement("button");zero.type="button";zero.className="roulette-number zero";zero.textContent="0";zero.style.gridColumn="1";zero.style.gridRow="1 / span 12";
  zero.addEventListener("click",()=>addRouletteBet("number",0));host.appendChild(zero);
  for(let n=1;n<=36;n++){
    const button=document.createElement("button");button.type="button";
    button.className="roulette-number "+rouletteColor(n);button.textContent=String(n);
    button.style.gridRow=String(Math.ceil(n/3));button.style.gridColumn=String(4-((n-1)%3));
    button.addEventListener("click",()=>addRouletteBet("number",n));host.appendChild(button);
  }
}
async function spinRoulette(){
  if(rouletteBusy||!rouletteBets.length)return;
  const bets=rouletteBets.map(b=>({...b}));
  const total=bets.reduce((sum,b)=>sum+b.amount_kopecks,0);
  rouletteBusy=true;$("rouletteSpin").disabled=true;$("rouletteBet").disabled=true;
  rouletteMessage("Ставки приняты сервером. Колесо вращается…");
  $("rouletteResult").textContent="УДАЧИ!";
  try{
    rouletteRequestKey=rouletteRequestKey||crypto.randomUUID();
    const result=await api("/v1/casino/roulette/spin",{method:"POST",body:JSON.stringify({bets,request_key:rouletteRequestKey})});
    const number=Number(result.winning_number),color=rouletteColor(number);
    const turns=5+Math.floor(Math.random()*3);
    const pocketIndex=EUROPEAN_WHEEL_ORDER.indexOf(number);
    const target=rouletteRotation+turns*360-pocketIndex*(360/37);
    rouletteRotation=target;
    $("rouletteWheel").style.transform="rotate("+target+"deg)";
    await new Promise(resolve=>setTimeout(resolve,4300));
    $("rouletteWheelNumber").textContent=String(number);
    $("rouletteResult").textContent=number+" · "+(color==="red"?"КРАСНОЕ":color==="black"?"ЧЁРНОЕ":"ЗЕЛЁНОЕ");
    $("rouletteResult").className="roulette-result result-"+color;
    rouletteMessage(result.payout_kopecks>0?"Выплата "+formatMoney(result.payout_kopecks)+" зачислена на баланс.":"В этот раз без выигрыша. Следующий раунд?");
    if(result.payout_kopecks>0)playSound("win");else playSound("mine");
    const history=$("rouletteHistory");
    if(history.querySelector("span"))history.innerHTML="";
    const item=document.createElement("i");item.className=color;item.textContent=String(number);history.prepend(item);
    while(history.children.length>12)history.lastElementChild.remove();
    await loadWallet();$("rouletteBalance").textContent=$("balance").textContent;
    rouletteBets=[];rouletteRequestKey=null;renderRouletteSlip();
  }catch(error){rouletteMessage(error.message||"Не удалось выполнить спин. Проверь баланс и попробуй снова.");}
  finally{rouletteBusy=false;$("rouletteBet").disabled=false;renderRouletteSlip();}
}
async function loadRouletteHistory(){
  try{
    const data=await api("/v1/casino/roulette-history?limit=12");
    const host=$("rouletteHistory");host.innerHTML="";
    (data.items||[]).forEach(item=>{
      const n=document.createElement("i");n.className=item.color;n.textContent=String(item.winning_number);host.appendChild(n);
    });
    if(!host.children.length)host.innerHTML="<span>Пока нет раундов</span>";
  }catch(error){console.warn("Не удалось загрузить историю рулетки",error);}
}
function openRoulette(){
  ["crashPanel","minesPanel","ladderPanel","blackjackPanel"].forEach(id=>$(id).classList.add("hidden"));
  $("roulettePanel").classList.remove("hidden");document.body.classList.add("game-open");
  $("quickDock").classList.add("hidden");$("rouletteBalance").textContent=$("balance").textContent;
  rouletteBets=[];rouletteRequestKey=null;renderRouletteSlip();rouletteMessage("Выбери ставку. Можно добавить несколько исходов.");
  loadRouletteHistory();
  $("roulettePanel").scrollTop=0;
}
$("openRoulette").addEventListener("click",openRoulette);
$("closeRoulette").addEventListener("click",()=>{
  $("roulettePanel").classList.add("hidden");document.body.classList.remove("game-open");
  $("quickDock").classList.remove("hidden");$("games").scrollIntoView({behavior:"smooth",block:"start"});
});
$("rouletteSpin").addEventListener("click",spinRoulette);
$("rouletteClear").addEventListener("click",()=>{if(!rouletteBusy){rouletteBets=[];renderRouletteSlip();rouletteMessage("Ставки очищены.");}});
document.querySelectorAll("[data-roulette-pick]").forEach(button=>button.addEventListener("click",()=>{
  const [selection,value]=button.dataset.roulettePick.split(":");addRouletteBet(selection,value);
}));
document.querySelectorAll("[data-roulette-chip]").forEach(button=>button.addEventListener("click",()=>{if(!rouletteBusy)$("rouletteBet").value=button.dataset.rouletteChip;}));
buildRouletteWheel();
buildRouletteGrid();

(async function init() {
  try {
    await fetch(API_BASE + "/health");
    setConnection("online", "Сервер доступен");
  } catch { setConnection("offline", "Сервер временно недоступен"); }
  if (accessToken) {
    try { await showDashboard(); } catch { /* expired session is handled by showDashboard */ }
  }
})();

/* NEON lobby discovery: local game search and category filters */
(() => {
  const search = document.getElementById("gameSearch");
  const filters = [...document.querySelectorAll("[data-game-filter]")];
  const cards = [...document.querySelectorAll(".game-card[data-category]")];
  if (!search || !cards.length) return;
  let activeFilter = "all";
  const apply = () => {
    const query = search.value.trim().toLocaleLowerCase("ru");
    cards.forEach(card => {
      const matchesFilter = activeFilter === "all" || activeFilter === "recent" || card.dataset.category === activeFilter;
      const matchesQuery = !query || (card.dataset.gameName + " " + card.textContent).toLocaleLowerCase("ru").includes(query);
      card.hidden = !(matchesFilter && matchesQuery);
    });
  };
  filters.forEach(button => button.addEventListener("click", () => {
    activeFilter = button.dataset.gameFilter;
    filters.forEach(item => item.classList.toggle("active", item === button));
    apply();
  }));
  search.addEventListener("input", apply);
  document.addEventListener("keydown", event => {
    if (event.key === "/" && !["INPUT","TEXTAREA"].includes(document.activeElement.tagName) && !document.activeElement.isContentEditable) {
      event.preventDefault(); search.focus();
    }
    if (event.key === "Escape" && document.activeElement === search) { search.value = ""; apply(); search.blur(); }
  });
})();


/* NEON PLINKO GAME — server-authoritative drop and client-only animation */
(() => {
  const svg = $("plinkoSvg");
  if (!svg) return;
  const rows = 12, cx = 320, top = 24, rowGap = 29, colGap = 38.5;
  const ns = "http://www.w3.org/2000/svg";
  const make = (tag, attrs) => { const el = document.createElementNS(ns, tag); Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,String(v))); return el; };
  function drawBoard() {
    svg.innerHTML = "";
    for(let row=0;row<rows;row++){
      const count=row+3, start=cx-(count-1)*colGap/2;
      for(let col=0;col<count;col++) svg.appendChild(make("circle",{cx:start+col*colGap,cy:top+row*rowGap,r:4.2,class:"plinko-peg"}));
    }
    const ball=make("circle",{cx,cy:8,r:10,class:"plinko-ball",id:"plinkoBall"});
    svg.appendChild(ball);
  }
  drawBoard();
  let savedPending=null;
  try{savedPending=JSON.parse(sessionStorage.getItem("neonPlinkoPendingDrop")||"null");}catch{}
  let busy=false, history=[];
  let pendingRequestKey=typeof savedPending?.request_key==="string"?savedPending.request_key:null;
  let pendingBetKopecks=Number.isSafeInteger(savedPending?.bet_kopecks)?savedPending.bet_kopecks:null;
  if(!pendingRequestKey||pendingBetKopecks===null){pendingRequestKey=null;pendingBetKopecks=null;try{sessionStorage.removeItem("neonPlinkoPendingDrop");}catch{}}

  const savePending=()=>{try{if(pendingRequestKey)sessionStorage.setItem("neonPlinkoPendingDrop",JSON.stringify({request_key:pendingRequestKey,bet_kopecks:pendingBetKopecks}));else sessionStorage.removeItem("neonPlinkoPendingDrop");}catch{}};
  const message=(v)=>$("plinkoFeedback").textContent=v;
  if(pendingRequestKey){$("plinkoBet").value=(pendingBetKopecks/100).toFixed(2);$("plinkoBet").disabled=true;$("plinkoDrop").textContent="ПОВТОРИТЬ ТОТ ЖЕ БРОСОК";message("Есть незавершённый запрос. Повтори тот же бросок — повторного списания не будет.");}
  const position=(step,rightCount)=>({x:cx+(2*rightCount-(step+1))*colGap/2,y:top+step*rowGap+13});
  function resetBall(){const b=$("plinkoBall");b.setAttribute("cx",cx);b.setAttribute("cy",8);}
  async function animatePath(path,bucket){
    const ball=$("plinkoBall"); resetBall();
    for(let step=0;step<path.length;step++){
      const rightCount=path.slice(0,step+1).reduce((sum,move)=>sum+(Number(move)===1?1:0),0);
      const p=position(step,rightCount);
      const from={x:Number(ball.getAttribute("cx")),y:Number(ball.getAttribute("cy"))};
      const started=performance.now(),duration=105;
      await new Promise(resolve=>{
        const frame=now=>{
          const t=Math.min(1,(now-started)/duration),eased=1-Math.pow(1-t,3);
          ball.setAttribute("cx",from.x+(p.x-from.x)*eased);
          ball.setAttribute("cy",from.y+(p.y-from.y)*eased);
          if(t<1)requestAnimationFrame(frame);else resolve();
        };requestAnimationFrame(frame);
      });
    }
    const finalX=cx+(bucket-6)*colGap;
    const finalY=top+rows*rowGap+17;
    ball.setAttribute("cx",finalX);ball.setAttribute("cy",finalY);
    $("plinkoBins").children[bucket]?.classList.add("hit");
  }
  async function drop(){
    if(busy)return;
    const amount=Number($("plinkoBet").value),kopecks=Math.round(amount*100);
    if(!Number.isFinite(amount)||amount<1||amount > 1000000000||!Number.isSafeInteger(kopecks)){message("Ставка должна быть от 1 до 1 000 000 000 виртуальных ₽.");return;}
    if(pendingRequestKey && pendingBetKopecks!==kopecks){message("Сначала повтори предыдущий запрос с той же ставкой — проверяем его результат.");return;}
    if(!pendingRequestKey){pendingRequestKey=crypto.randomUUID();pendingBetKopecks=kopecks;savePending();}
    busy=true;$("plinkoDrop").disabled=true;$("plinkoDrop").textContent="ШАРИК В ПУТИ…";
    $("plinkoBins").querySelectorAll(".hit").forEach(el=>el.classList.remove("hit"));
    $("plinkoRoundState").textContent="ШАРИК ПАДАЕТ";message("Получаем результат от сервера…");
    try{
      const result=await api("/v1/casino/plinko/drop",{method:"POST",body:JSON.stringify({bet_kopecks:kopecks,request_key:pendingRequestKey})});
      if(!Array.isArray(result.path)||result.path.length!==rows||!result.path.every(move=>move===0||move===1)||!Number.isInteger(result.bucket)||result.bucket<0||result.bucket>12||result.path.reduce((sum,move)=>sum+move,0)!==result.bucket)throw new Error("Сервер вернул некорректную траекторию. Повтори этот же запрос.");
       const expectedMultiplier=[8,4,2,1.4,1.1,.8,.5,.8,1.1,1.4,2,4,8][result.bucket];
       const multiplier=Number(result.multiplier);
       if(!Number.isFinite(multiplier)||multiplier!==expectedMultiplier||!Number.isSafeInteger(result.payout_kopecks)||result.payout_kopecks!==Math.floor(kopecks*expectedMultiplier))throw new Error("Результат сервера не прошёл проверку. Повтори этот же запрос.");
       pendingRequestKey=null;pendingBetKopecks=null;savePending();$("plinkoBet").disabled=false;
      await animatePath(result.path,result.bucket);
      $("plinkoLastResult").textContent=multiplier.toFixed(2)+"×";
      $("plinkoLastPayout").textContent="Выплата: "+formatMoney(result.payout_kopecks);
      $("plinkoRoundState").textContent=multiplier>=2?"КРУПНЫЙ МНОЖИТЕЛЬ":"РАУНД ЗАВЕРШЁН";
      message((result.payout_kopecks>kopecks?"Выигрыш":"Результат")+": "+formatMoney(result.payout_kopecks)+".");
      history.unshift(multiplier);history=history.slice(0,8);
      $("plinkoHistory").innerHTML="";
      history.forEach(value=>{const el=document.createElement("span");el.textContent=value.toFixed(2)+"×";el.className=value>=2?"high":value<1?"low":"";$("plinkoHistory").appendChild(el);});
      playSound(result.payout_kopecks>kopecks?"win":"safe");
      await loadWallet();$("plinkoBalance").textContent=$("balance").textContent;
    }catch(error){message(error.message||"Не удалось выполнить бросок.");$("plinkoRoundState").textContent="ОШИБКА РАУНДА";}
    finally{busy=false;$("plinkoDrop").disabled=false;$("plinkoDrop").innerHTML=pendingRequestKey?"ПОВТОРИТЬ ТОТ ЖЕ БРОСОК":'БРОСИТЬ ШАРИК <span>↗</span>';$("plinkoBet").disabled=!!pendingRequestKey;}
  }
  $("plinkoDrop").addEventListener("click",drop);
  document.querySelectorAll("[data-plinko-bet]").forEach(button=>button.addEventListener("click",()=>{if(!busy&&!pendingRequestKey)$("plinkoBet").value=button.dataset.plinkoBet;}));
  $("openPlinko").addEventListener("click",async()=>{
    ["crashPanel","minesPanel","ladderPanel","blackjackPanel","roulettePanel","profileScreen"].forEach(id=>$(id)?.classList.add("hidden"));
    $("plinkoPanel").classList.remove("hidden");document.body.classList.add("game-open");$("quickDock").classList.add("hidden");
    $("plinkoBalance").textContent=$("balance").textContent;resetBall();await loadWallet();$("plinkoBalance").textContent=$("balance").textContent;
    $("plinkoPanel").scrollIntoView({behavior:"smooth",block:"start"});
  });
  $("closePlinko").addEventListener("click",()=>{
    $("plinkoPanel").classList.add("hidden");document.body.classList.remove("game-open");$("quickDock").classList.remove("hidden");
    $("games").scrollIntoView({behavior:"smooth",block:"start"});
  });
})();

/* NEON CASINO WITHDRAW — same-user virtual wallet transfer */
(() => {
  const modal=$("withdrawModal"),form=$("withdrawForm"),submit=$("withdrawSubmit");
  if(!modal||!form)return;
  let busy=false,pending=null;
  try{pending=JSON.parse(sessionStorage.getItem("neonWithdrawPending")||"null");}catch{}
  if(!pending||typeof pending.request_key!=="string"||!Number.isSafeInteger(pending.amount_kopecks)){pending=null;try{sessionStorage.removeItem("neonWithdrawPending");}catch{}}
  const savePending=()=>{try{if(pending)sessionStorage.setItem("neonWithdrawPending",JSON.stringify(pending));else sessionStorage.removeItem("neonWithdrawPending");}catch{}};
  const close=()=>{if(!busy){modal.classList.add("hidden");$("withdrawError").textContent="";}};
  async function open(){
    $("withdrawError").textContent="";$("withdrawAmount").value="";
    // Keep the active game/profile behind the dialog; the modal overlay is promoted above every screen.
    modal.style.zIndex="3000";
    $("withdrawCasinoBalance").textContent=$("balance").textContent;
    $("withdrawWalletBalance").textContent="Загрузка…";
    modal.classList.remove("hidden");
    try{
      const [casino,wallet]=await Promise.all([api("/v1/casino/wallet"),api("/v1/wallet")]);
      $("withdrawCasinoBalance").textContent=formatMoney(casino.balance_kopecks);
      $("withdrawWalletBalance").textContent=formatMoney(wallet.balance_kopecks);
      $("withdrawAmount").max=(casino.balance_kopecks/100).toFixed(2);
      modal.dataset.casinoBalance=String(casino.balance_kopecks);
    }catch(error){$("withdrawWalletBalance").textContent="—";$("withdrawError").textContent=error.message;}
    $("withdrawAmount").focus();
  }
  const launcher=document.createElement("button");
  launcher.type="button";launcher.className="withdraw-launch-button";
  launcher.textContent="Вывести в NEON WALLET ↗";launcher.addEventListener("click",open);
  const depositDialog=document.querySelector("#depositModal .deposit-dialog");
  if(depositDialog)depositDialog.insertBefore(launcher,depositDialog.querySelector("#depositSubmit"));
  $("withdrawClose").addEventListener("click",close);
  modal.addEventListener("click",event=>{if(event.target===modal)close();});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!modal.classList.contains("hidden"))close();});
  document.querySelectorAll("[data-withdraw-percent]").forEach(button=>button.addEventListener("click",()=>{
    if(busy)return;
    const balance=Number(modal.dataset.casinoBalance||0),pct=Number(button.dataset.withdrawPercent);
    $("withdrawAmount").value=(Math.floor(balance*pct/100)/100).toFixed(2);
  }));
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(busy)return;
    const amount=Number($("withdrawAmount").value),kopecks=Math.round(amount*100);
    if(!Number.isFinite(amount)||amount<1||amount>1000000000||!Number.isSafeInteger(kopecks)){
      $("withdrawError").textContent="Введи сумму от 1 до 1 000 000 000 виртуальных ₽.";return;
    }
    if(kopecks>Number(modal.dataset.casinoBalance||0)){
      $("withdrawError").textContent="На балансе казино недостаточно средств.";return;
    }
    // Do not lock the form when an earlier request is awaiting safe retry.
    if(pending&&pending.amount_kopecks!==kopecks){
      $("withdrawError").textContent="Предыдущий перевод ещё проверяется. Повтори его с той же суммой.";
      return;
    }
    busy=true;submit.disabled=true;submit.textContent="ВЫПОЛНЯЕМ ПЕРЕВОД…";$("withdrawError").textContent="";
    if(!pending){pending={request_key:crypto.randomUUID(),amount_kopecks:kopecks};savePending();}
    try{
      const result=await api("/v1/casino/withdraw",{method:"POST",headers:{"Idempotency-Key":pending.request_key},body:JSON.stringify(pending)});
      pending=null;savePending();
      $("withdrawCasinoBalance").textContent=formatMoney(result.casino_balance_kopecks);
      $("withdrawWalletBalance").textContent=formatMoney(result.wallet_balance_kopecks);
      modal.dataset.casinoBalance=String(result.casino_balance_kopecks);
      $("withdrawAmount").max=(result.casino_balance_kopecks/100).toFixed(2);
      const toast=$("withdrawToast");toast.textContent="Переведено в NEON WALLET: "+formatMoney(result.amount_kopecks);toast.classList.remove("hidden");
      setTimeout(()=>toast.classList.add("hidden"),4200);
      modal.classList.add("hidden");await loadWallet();
      document.querySelectorAll("#plinkoBalance,#crashBalance,#minesBalance,#ladderBalance,#rouletteBalance,#blackjackBalance").forEach(el=>{if(el)el.textContent=$("balance").textContent;});
      playSound("cash");
    }catch(error){$("withdrawError").textContent=error.message||"Не удалось выполнить вывод.";}
    finally{busy=false;submit.disabled=false;submit.innerHTML='Подтвердить вывод <span>→</span>';}
  });
})();


/* NEON extended game flows: Dice, Hi-Lo and Tower are fully server-authoritative. */
(() => {
 const panel=$("instantGamesPanel"),G=window.NEONGames,A=window.NEONGames912;
 if(!panel||!G||!A)return;
 const labels={dice:"DICE ／ ROLL",hilo:"HI-LO ／ SERIES",baccarat:"BACCARAT ／ TABLE",tower:"TOWER ／ CLIMB"};
 const choices={dice:[["over","ВЫШЕ ПОРОГА"],["under","НИЖЕ ПОРОГА"]],hilo:[["higher","ВЫШЕ"],["lower","НИЖЕ"]],baccarat:[["player","PLAYER"],["banker","BANKER"],["tie","TIE"]]};
 const visuals={dice:"⚄",hilo:"♠",baccarat:"♛",tower:"▥"};
 let game="dice",choice="over",busy=false,round=null;
 const options=$("instantChoiceOptions"),actions=$("instantRoundActions");
 const show=(id,v)=>$(id).classList.toggle("hidden",!v);
 function setGame(next){
  game=next;round=null;choice=(choices[game]||[])[0]?.[0]||"higher";
  $("instantGameTitle").textContent=labels[game];$("instantStageLabel").textContent=({dice:"БРОСОК 1–100",hilo:"СЛЕДУЮЩАЯ КАРТА",baccarat:"ВЫБЕРИ ПОБЕДИТЕЛЯ",tower:"ПОШАГОВЫЙ ПОДЪЁМ"})[game];
  $("instantResultVisual").textContent=visuals[game];$("instantResultTitle").textContent="Готов к игре?";
  $("instantResultCopy").textContent=({dice:"Выбери направление и порог. Итог броска определяет сервер.",hilo:"Запусти серию, затем угадывай каждую следующую карту.",baccarat:"Ставка на один результат Baccarat.",tower:"Выбери высоту и количество колонок. Поднимайся этаж за этажом."})[game];
  $("instantResultDetails").replaceChildren();actions.replaceChildren();show("instantRoundActions",false);
  show("instantTowerSelect",game==="tower");show("instantDiceThresholdWrap",game==="dice");show("instantChoiceGroup",game!=="tower");
  options.replaceChildren();(choices[game]||[]).forEach(([value,label])=>{const b=document.createElement("button");b.type="button";b.className="instant-choice"+(choice===value?" active":"");b.textContent=label;b.addEventListener("click",()=>{choice=value;options.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));});options.append(b);});
  document.querySelectorAll("[data-instant-tab]").forEach(b=>b.classList.toggle("active",b.dataset.instantTab===game));
  $("instantPlay").textContent=game==="hilo"?"НАЧАТЬ СЕРИЮ":game==="tower"?"НАЧАТЬ БАШНЮ":"СДЕЛАТЬ СТАВКУ ↗";
  $("instantFeedback").textContent="Все результаты рассчитываются сервером.";
 }
 const rank=n=>({1:"A",11:"J",12:"Q",13:"K"}[n]||String(n));
 function addDetail(v){const span=document.createElement("span");span.textContent=v;$("instantResultDetails").append(span);}
 function renderHilo(){
  $("instantResultVisual").textContent="🂠 "+rank(round.current_card);$("instantResultTitle").textContent="Карта: "+rank(round.current_card);
  $("instantResultCopy").textContent="Шаг "+round.step+" · текущий множитель "+Number(round.multiplier).toFixed(2)+"×";
  actions.replaceChildren();
  const cash=document.createElement("button");cash.type="button";cash.className="instant-choice";cash.textContent="ЗАБРАТЬ "+(Number(round.bet_kopecks*round.multiplier)/100).toFixed(2)+" ₽";cash.disabled=round.step<1;cash.addEventListener("click",()=>hiloCashout());actions.append(cash);show("instantRoundActions",true);
  $("instantPlay").textContent="ПРОГНОЗ: "+(choice==="higher"?"ВЫШЕ":"НИЖЕ");
 }
 function renderTower(){
  $("instantResultVisual").textContent="▥ "+round.step+"/"+round.rows;$("instantResultTitle").textContent="ЭТАЖ "+round.step+" ИЗ "+round.rows;
  $("instantResultCopy").textContent="Множитель "+Number(round.multiplier).toFixed(2)+"× · выбери безопасную колонку.";
  actions.replaceChildren();for(let c=0;c<round.columns;c++){const b=document.createElement("button");b.type="button";b.className="instant-choice";b.textContent="КОЛОНКА "+(c+1);b.addEventListener("click",()=>towerPick(c));actions.append(b);}
  const cash=document.createElement("button");cash.type="button";cash.className="instant-choice";cash.textContent="ЗАБРАТЬ ВЫПЛАТУ";cash.disabled=round.step<1;cash.addEventListener("click",towerCashout);actions.append(cash);show("instantRoundActions",true);
 }
 async function restoreRound(){
  round=null;actions.replaceChildren();show("instantRoundActions",false);
  if(game==="hilo"){const r=await A.HiLo.active();round=r.round;if(round)renderHilo();}
  if(game==="tower"){const r=await A.Tower.active();round=r.round;if(round)renderTower();}
  if(round){$("instantResultTitle").textContent="АКТИВНАЯ СЕССИЯ ВОССТАНОВЛЕНА";$("instantFeedback").textContent="Сессия восстановлена с сервера. Продолжай игру.";}
 }
 async function open(next){
  setGame(next);["crashPanel","minesPanel","ladderPanel","blackjackPanel","roulettePanel","plinkoPanel","profileScreen","casesPanel","neonSlotsPanel"].forEach(id=>$(id)?.classList.add("hidden"));
  panel.classList.remove("hidden");document.body.classList.add("game-open");$("quickDock").classList.add("hidden");
  await loadWallet();$("instantBalance").textContent=$("balance").textContent;await restoreRound();
  panel.scrollIntoView({behavior:"smooth",block:"start"});
 }
 document.querySelectorAll("[data-open-instant-game]").forEach(b=>b.addEventListener("click",()=>open(b.dataset.openInstantGame)));
 document.querySelectorAll("[data-instant-tab]").forEach(b=>b.addEventListener("click",async()=>{setGame(b.dataset.instantTab);await restoreRound();}));
 $("closeInstantGames").addEventListener("click",()=>{panel.classList.add("hidden");document.body.classList.remove("game-open");$("quickDock").classList.remove("hidden");$("games").scrollIntoView({behavior:"smooth",block:"start"});});
 document.querySelectorAll("[data-instant-bet]").forEach(b=>b.addEventListener("click",()=>{$("instantBet").value=b.dataset.instantBet;}));
 $("instantDiceThreshold").addEventListener("input",e=>$("instantDiceThresholdValue").textContent=e.target.value);
 async function hiloCashout(){if(busy||!round)return;busy=true;try{round=await A.HiLo.pick(round.round_id,"cashout");$("instantResultTitle").textContent="ВЫПЛАТА ЗАБРАНА";$("instantFeedback").textContent="Зачислено "+formatMoney(round.payout_kopecks);round=null;show("instantRoundActions",false);await loadWallet();$("instantBalance").textContent=$("balance").textContent;}catch(e){$("instantFeedback").textContent=e.message;}finally{busy=false;}}
 async function towerPick(column){if(busy||!round)return;busy=true;try{const r=await A.Tower.pick(round.round_id,column);round=r;if(r.status==="lost"){$("instantResultTitle").textContent="ЛОВУШКА · РАУНД ЗАВЕРШЁН";$("instantFeedback").textContent="Ставка потеряна.";round=null;show("instantRoundActions",false);}else if(r.status==="won"){$("instantResultTitle").textContent="БАШНЯ ПРОЙДЕНА · "+Number(r.multiplier).toFixed(2)+"×";$("instantFeedback").textContent="Выплата "+formatMoney(r.payout_kopecks);round=null;show("instantRoundActions",false);await loadWallet();$("instantBalance").textContent=$("balance").textContent;}else renderTower();}catch(e){$("instantFeedback").textContent=e.message;}finally{busy=false;}}
 async function towerCashout(){if(busy||!round)return;busy=true;try{const r=await A.Tower.cashout(round.round_id);$("instantResultTitle").textContent="ВЫПЛАТА ЗАБРАНА";$("instantFeedback").textContent="Зачислено "+formatMoney(r.payout_kopecks);round=null;show("instantRoundActions",false);await loadWallet();$("instantBalance").textContent=$("balance").textContent;}catch(e){$("instantFeedback").textContent=e.message;}finally{busy=false;}}
 $("instantPlay").addEventListener("click",async()=>{
  if(busy)return;const amount=Number($("instantBet").value),bet=Math.round(amount*100);
  if(!Number.isFinite(amount)||amount<.01||amount>1_000_000_000||!Number.isSafeInteger(bet)){$("instantFeedback").textContent="Ставка от 0,01 до 1 000 000 000 виртуальных ₽.";return;}
  busy=true;$("instantPlay").disabled=true;$("instantFeedback").textContent="Обрабатываем запрос на сервере…";
  try{
   if(game==="dice"){
    const threshold=Number($("instantDiceThreshold").value),r=await A.Dice.roll(bet,threshold,choice);
    $("instantResultVisual").textContent=String(r.roll);$("instantResultTitle").textContent=r.won?"ПОБЕДА · "+r.multiplier.toFixed(2)+"×":"НЕ УГАДАЛ";$("instantResultCopy").textContent="Выпало "+r.roll+" · порог "+threshold+" · "+(choice==="over"?"выше":"ниже");
    $("instantFeedback").textContent="Выплата "+formatMoney(r.payout_kopecks);await loadWallet();$("instantBalance").textContent=$("balance").textContent;
   }else if(game==="hilo"){
    if(!round){round=await A.HiLo.start(bet);renderHilo();$("instantFeedback").textContent="Серия началась. Теперь выбери выше или ниже и нажми прогноз.";}
    else{const r=await A.HiLo.pick(round.round_id,choice);round=r;if(r.status==="lost"){$("instantResultVisual").textContent="💥";$("instantResultTitle").textContent="СЕРИЯ ОКОНЧЕНА";$("instantFeedback").textContent="Следующая карта оказалась не по прогнозу. Выплата 0 ₽.";round=null;show("instantRoundActions",false);}else{renderHilo();$("instantFeedback").textContent="Верно! Множитель вырос до "+Number(r.multiplier).toFixed(2)+"×.";}}
    await loadWallet();$("instantBalance").textContent=$("balance").textContent;
   }else if(game==="tower"){
    if(!round){round=await A.Tower.start(bet,Number($("instantFloors").value),Number($("instantTowerColumns").value));renderTower();$("instantFeedback").textContent="Башня создана сервером. Выбирай колонку на первом этаже.";}
   }else{
    const r=await api("/v1/casino/instant/play",{method:"POST",body:JSON.stringify({game,choice,bet_kopecks:bet,request_key:crypto.randomUUID()})});
    const d=r.result||{};$("instantResultTitle").textContent=({player:"ПОБЕДИЛ PLAYER",banker:"ПОБЕДИЛ BANKER",tie:"НИЧЬЯ"})[d.winner]||"РАУНД ЗАВЕРШЁН";
    $("instantResultCopy").textContent="Player: "+d.player_total+" · Banker: "+d.banker_total;$("instantResultVisual").textContent=d.winner==="tie"?"＝":d.winner==="player"?"♠":"♛";
    $("instantFeedback").textContent=r.won?"ПОБЕДА · "+formatMoney(r.payout_kopecks):"Выплата 0 ₽";await loadWallet();$("instantBalance").textContent=$("balance").textContent;
   }
  }catch(e){$("instantFeedback").textContent=e.message||"Не удалось выполнить ход.";}
  finally{$("instantPlay").disabled=false;$("instantPlay").textContent=game==="hilo"?(round?"ПРОГНОЗ: "+(choice==="higher"?"ВЫШЕ":"НИЖЕ"):"НАЧАТЬ СЕРИЮ"):game==="tower"?(round?"БАШНЯ ИДЁТ":"НАЧАТЬ БАШНЮ"):"СДЕЛАТЬ СТАВКУ ↗";busy=false;}
 });
 setGame("dice");
})();
