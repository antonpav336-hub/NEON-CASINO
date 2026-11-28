const API_BASE = "https://neon-wallet-api-rpkc.onrender.com";
const $ = (id) => document.getElementById(id);
let mode = "login";
let accessToken = localStorage.getItem("neon_access_token") || "";
let currentUser = null;
let activeDepositPoll = null;

function setConnection(state, label) {
  const el = $("connection");
  el.classList.toggle("online", state === "online");
  el.innerHTML = "<i></i> " + label;
}
async function api(path, options = {}) {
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
}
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
    await resumeCrashRound();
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
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000) {
    $("depositError").textContent = "Введи сумму от 1 до 1 000 000 виртуальных ₽.";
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
        $("crashRoundState").textContent = "КРАШ · " + Number(round.final_multiplier || round.current_multiplier).toFixed(2) + "×";
        setCrashMessage("Раунд завершился. Ставка сгорела. Попробуй ещё раз.");
      } else {
        $("crashVisual").classList.add("cashed");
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
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000) {
    setCrashMessage("Ставка должна быть от 1 до 1 000 000 виртуальных ₽.");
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
  const avatar = localStorage.getItem("neon_profile_avatar") || "violet";
  const avatarSymbols = {violet:"N",cyan:"✦",pink:"⚡",gold:"◇",green:"✧",blue:"★"};
  const avatarEl = $("playerAvatar");
  avatarEl.className = "player-avatar avatar-" + avatar;
  avatarEl.textContent = avatarSymbols[avatar] || "N";
  document.querySelectorAll(".avatar-choice").forEach(el => el.classList.toggle("selected", el.dataset.avatar === avatar));
  const reduced = localStorage.getItem("neon_reduce_motion") === "true";
  const sound = localStorage.getItem("neon_sound") === "true";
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
  try {
    const data = await api("/v1/casino/crash-history?limit=30");
    profileHistoryCache = data.items || [];
    const items = profileHistoryCache;
    const wins = items.filter(x => x.status === "cashed_out");
    const payout = wins.reduce((sum,x) => sum + Number(x.payout_kopecks || 0),0);
    const best = wins.reduce((max,x) => Math.max(max,Number(x.final_multiplier || 0)),0);
    $("statRounds").textContent = String(items.length);
    $("statWins").textContent = String(wins.length);
    $("statPayout").textContent = formatMoney(payout);
    $("statBest").textContent = best ? best.toFixed(2) + "×" : "—";
    const host = $("profileHistory");
    host.innerHTML = items.length ? items.map(item => {
      const won = item.status === "cashed_out";
      const mult = Number(item.final_multiplier || 1).toFixed(2);
      const result = won ? "Выплата " + formatMoney(item.payout_kopecks || 0) : "Ставка " + formatMoney(item.bet_kopecks || 0);
      return '<div class="profile-history-row"><div><b class="' + (won ? "history-win" : "history-loss") + '">' + (won ? "Выигрыш" : "Краш") + '</b><small>' + new Date(item.started_at).toLocaleString("ru-RU") + ' · ' + result + '</small></div><strong>' + mult + '×</strong><strong class="' + (won ? "history-win" : "history-loss") + '">' + (won ? "+" + formatMoney(item.payout_kopecks || 0) : "−" + formatMoney(item.bet_kopecks || 0)) + '</strong></div>';
    }).join("") : '<p class="profile-empty">Пока нет сыгранных раундов. История появится после первой игры.</p>';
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
$("settingSound").addEventListener("change", () => localStorage.setItem("neon_sound", String($("settingSound").checked)));
$("profileLogout").addEventListener("click", logout);
$("profileBack").addEventListener("click", () => {
  $("profileScreen").classList.add("hidden");
  $("games").scrollIntoView({behavior:"smooth",block:"start"});
  document.querySelectorAll("[data-dock]").forEach(el => el.classList.toggle("active",el.dataset.dock==="games"));
});
document.querySelectorAll("[data-dock]").forEach((button) => {
  button.addEventListener("click", async () => {
    const target = button.dataset.dock;
    document.querySelectorAll("[data-dock]").forEach(item => item.classList.toggle("active", item === button));
    if (target === "home") {
      $("profileScreen").classList.add("hidden");
      $("crashPanel").classList.add("hidden");
      window.scrollTo({top:0,behavior:"smooth"});
    } else if (target === "games") {
      $("profileScreen").classList.add("hidden");
      $("crashPanel").classList.add("hidden");
      $("games").scrollIntoView({behavior:"smooth",block:"start"});
    } else if (target === "crash") {
      $("profileScreen").classList.add("hidden");
      if ($("crashPanel").classList.contains("hidden")) {
        $("crashPanel").classList.remove("hidden");
        $("crashBalance").textContent = $("balance").textContent;
        await loadCrashHistory();
      }
      $("crashPanel").scrollIntoView({behavior:"smooth",block:"start"});
    } else if (target === "profile") {
      $("crashPanel").classList.add("hidden");
      $("profileScreen").classList.remove("hidden");
      await loadPlayerProfile();
      $("profileScreen").scrollIntoView({behavior:"smooth",block:"start"});
    } else if (target === "balance") {
      $("depositOpen").click();
    }
  });
});
$("openCrash").addEventListener("click", async () => {
  $("crashPanel").classList.remove("hidden");
  $("crashBalance").textContent = $("balance").textContent;
  await loadCrashHistory();
  $("crashPanel").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("closeCrash").addEventListener("click", () => {
  $("crashPanel").classList.add("hidden");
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

(async function init() {
  try {
    await fetch(API_BASE + "/health");
    setConnection("online", "Сервер доступен");
  } catch { setConnection("offline", "Сервер временно недоступен"); }
  if (accessToken) {
    try { await showDashboard(); } catch { /* expired session is handled by showDashboard */ }
  }
})();