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
  $("authSubmit").textContent = mode === "register" ? "Создать аккаунт" : "Войти в NEON";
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
  const [casinoWallet, wallet, history] = await Promise.all([
    api("/v1/casino/wallet"), api("/v1/wallet"), api("/v1/transactions?limit=8")
  ]);
  $("balance").textContent = formatMoney(casinoWallet.balance_kopecks);
  $("walletBalance").textContent = formatMoney(wallet.balance_kopecks);
  const items = history.items || [];
  $("transactions").innerHTML = "";
  if (!items.length) {
    $("transactions").innerHTML = '<p class="muted">Пока нет операций. История кошелька появится здесь.</p>';
    return;
  }
  for (const tx of items) {
    const incoming = tx.recipient_account_id === wallet.account_id;
    const row = document.createElement("div");
    row.className = "transaction-row";
    const left = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = tx.description || tx.kind;
    const date = document.createElement("small");
    date.textContent = new Date(tx.created_at).toLocaleString("ru-RU");
    left.append(title, date);
    const amount = document.createElement("span");
    amount.className = "amount";
    amount.textContent = (incoming ? "+" : "−") + formatMoney(tx.amount_kopecks);
    amount.style.color = incoming ? "#62dda8" : "#f08aa7";
    row.append(left, amount);
    $("transactions").append(row);
  }
}
async function showDashboard() {
  try {
    const me = await api("/v1/me");
    currentUser = me.user;
    $("playerName").textContent = currentUser.username;
    $("authView").classList.add("hidden");
    $("dashboardView").classList.remove("hidden");
    $("logoutBtn").classList.remove("hidden");
    await loadWallet();
    setConnection("online", "Сервер подключён");
  } catch (error) {
    if (error.message.includes("авторизац") || error.message.includes("Сессия") || error.message.includes("Пользователь не найден")) logout();
    throw error;
  }
}
function logout() {
  if (activeDepositPoll) clearInterval(activeDepositPoll);
  activeDepositPoll = null;
  accessToken = "";
  currentUser = null;
  localStorage.removeItem("neon_access_token");
  $("dashboardView").classList.add("hidden");
  $("authView").classList.remove("hidden");
  $("logoutBtn").classList.add("hidden");
}
$("logoutBtn").addEventListener("click", logout);
$("refreshBtn").addEventListener("click", async () => {
  $("refreshBtn").textContent = "Обновляем…";
  try { await loadWallet(); } catch { setConnection("offline", "Нет связи"); }
  $("refreshBtn").textContent = "Обновить ↻";
});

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
    } catch (error) {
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
  button.textContent = "Отправляем запрос…";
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
    button.textContent = "Отправить запрос в кошелёк";
  }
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
