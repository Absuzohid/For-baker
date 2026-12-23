const STORAGE_KEY = "nonXisoblagichV1";
const ACCOUNTS_STORAGE_KEY = "nonXisoblagichAccountsV1";
const ACTIVE_ACCOUNT_KEY = "nonXisoblagichActiveAccountV1";
const DEFAULT_BREAD_PRICE = 4500;

const $ = (selector) => document.querySelector(selector);

const localBackup = loadState();
const state = { records: [] };
let currentUser = null;
let accounts = loadAccounts();
let installPrompt = null;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
});

window.addEventListener("appinstalled", () => {
  installPrompt = null;
  showToast("Ilova qurilmaga o‘rnatildi.");
});

document.querySelectorAll(".install-app-button").forEach((button) => {
  button.addEventListener("click", async () => {
    if (!installPrompt) {
      showToast("Brauzer menyusidan “Ilovani o‘rnatish” yoki “Bosh ekranga qo‘shish”ni tanlang.");
      return;
    }
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    installPrompt = null;
    if (choice.outcome === "accepted") showToast("Ilova o‘rnatilmoqda.");
  });
});

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.records)) return saved;
  } catch (error) {
    console.error("Saqlangan malumotlarni ochib bolmadi:", error);
  }
  return { records: [] };
}

function loadAccounts() {
  try {
    const saved = JSON.parse(localStorage.getItem(ACCOUNTS_STORAGE_KEY));
    return saved && Array.isArray(saved.accounts) ? saved.accounts : [];
  } catch (error) {
    console.error("Akkauntlarni ochib bolmadi:", error);
    return [];
  }
}

function saveAccounts() {
  localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify({ accounts }));
}

function normalizedName(value) {
  return value.trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("uz");
}

function normalizedPhone(value) {
  return value.normalize("NFKC").replace(/[^\d+]/g, "");
}

function validPhone(phone) {
  const digits = phone.replace(/\D/g, "");
  return /^\+?\d+$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}

async function passwordHash(password, salt) {
  if (!crypto.subtle) throw new Error("Bu qurilmada parolni xavfsiz tekshirish imkoni yoq.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const digest = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt,
    iterations: 150000
  }, key, 256);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function createPasswordSalt() {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(salt, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function saltBytes(value) {
  return Uint8Array.from(value.match(/.{2}/g), (byte) => parseInt(byte, 16));
}

function setAuthMode(mode) {
  const registering = mode === "register";
  $("#registerForm").hidden = !registering;
  $("#loginForm").hidden = registering;
  $("#authTitle").textContent = registering ? "Akkaunt yaratish" : "Akkauntga kirish";
  $("#showLogin").hidden = !registering;
  $("#showRegister").hidden = registering;
  $("#authMessage").textContent = "";
  $("#authMessage").classList.remove("error");
}

function showAuthMessage(message, isError) {
  const element = $("#authMessage");
  element.textContent = message;
  element.classList.toggle("error", Boolean(isError));
}

function saveState() {
  if (!currentUser) throw new Error("Akkauntga kirilmagan.");
  currentUser.records = state.records;
  const index = accounts.findIndex((account) => account.phone === currentUser.phone);
  if (index < 0) throw new Error("Akkaunt qurilmada topilmadi.");
  accounts[index] = currentUser;
  saveAccounts();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ records: state.records }));
}

function copyRecords() {
  return JSON.parse(JSON.stringify(state.records));
}

async function persistChanges(previousRecords, successMessage) {
  try {
    await saveState();
    refreshAll();
    showToast(successMessage);
    return true;
  } catch (error) {
    console.error("Malumot qurilmada saqlanmadi:", error);
    state.records = previousRecords;
    refreshAll();
    showToast("Malumotni qurilmada saqlab bolmadi.");
    return false;
  }
}

function openAccount(user) {
  currentUser = user;
  state.records = Array.isArray(user.records) ? user.records : [];
  localStorage.setItem(ACTIVE_ACCOUNT_KEY, user.phone);
  $("#accountInfo").textContent = `${user.firstName} · ${user.phone}`;
  $("#authView").hidden = true;
  $("#appShell").hidden = false;
  onLoad();
}

function localToday() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function shiftDate(dateString, dayOffset) {
  const date = new Date(`${dateString}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return null;
  date.setDate(date.getDate() + dayOffset);
  if (!Number.isFinite(date.getTime())) return null;
  const year = date.getFullYear();
  if (year < 1000 || year > 9999) return null;
  return `${year}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatNumber(value) {
  return new Intl.NumberFormat("uz-UZ").format(Number(value) || 0);
}

function formatDate(dateString) {
  const date = new Date(`${dateString}T12:00:00`);
  if (Number.isNaN(date.getTime())) return dateString;
  return new Intl.DateTimeFormat("uz-UZ", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  }).format(date);
}

function getRecord(date) {
  return state.records.find((record) => record.date === date);
}

function ensureRecord(date) {
  let record = getRecord(date);
  if (!record) {
    record = { date, totalBread: 0, distributions: [] };
    state.records.push(record);
    state.records.sort((a, b) => b.date.localeCompare(a.date));
  }
  return record;
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : null;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function safeShopName(name) {
  return name.trim().replace(/\s+/g, " ");
}

function renderDistributionList() {
  const date = $("#recordDate").value;
  const record = getRecord(date);
  const list = $("#distributionList");

  if (!record || record.distributions.length === 0) {
    list.innerHTML = '<div class="empty">Bu kunda dokonlarga non berilmagan.</div>';
  } else {
    list.innerHTML = record.distributions.map((item) => `
      <div class="list-item">
        <div>
          <strong>${escapeHtml(item.shop)}</strong>
          <div class="details">
            ${formatNumber(item.quantity)} ta × ${formatNumber(item.days)} kun × ${formatNumber(item.price)} so'm
            <br><strong>${formatNumber(item.total)} so'm</strong>
          </div>
        </div>
        <div class="item-actions">
          <button class="delete-button" type="button" data-delete="${item.id}">Ochirish</button>
        </div>
      </div>
    `).join("");
  }

  renderDailySummary(record);
}

function renderDailySummary(record) {
  const distributed = record
    ? record.distributions.reduce((sum, item) => sum + item.quantity * item.days, 0)
    : 0;
  const totalPrice = record
    ? record.distributions.reduce((sum, item) => sum + item.total, 0)
    : 0;
  const remaining = record ? Math.max(record.totalBread - distributed, 0) : 0;

  $("#dailySummary").innerHTML = `
    <div class="summary-box">Jami tayyorlangan<strong>${formatNumber(record?.totalBread || 0)} ta</strong></div>
    <div class="summary-box">Dokonlarga berilgan<strong>${formatNumber(distributed)} ta</strong></div>
    <div class="summary-box">Qolgan (sana jami) <strong>${formatNumber(remaining)} ta</strong></div>
  `;

  $("#dailySummary").dataset.total = totalPrice;
  if (record) {
    $("#dailySummary").insertAdjacentHTML("beforeend",
      `<div class="summary-box" style="grid-column:1/-1">Umumiy pul<strong>${formatNumber(totalPrice)} so'm</strong></div>`);
  }
}

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = String(value);
  return element.innerHTML;
}

function renderShops() {
  const search = $("#shopSearch").value.trim().toLowerCase();
  const totals = new Map();

  state.records.forEach((record) => {
    record.distributions.forEach((item) => {
      const key = item.shop.trim();
      const current = totals.get(key) || { quantity: 0, total: 0, distributions: 0 };
      current.quantity += item.quantity * item.days;
      current.total += item.total;
      current.distributions += 1;
      totals.set(key, current);
    });
  });

  const rows = Array.from(totals.entries())
    .filter(([name]) => name.toLowerCase().includes(search))
    .sort(([a], [b]) => a.localeCompare(b, "uz"));

  $("#shopList").innerHTML = rows.length
    ? rows.map(([name, info]) => `
      <div class="list-item">
        <div>
          <strong>${escapeHtml(name)}</strong>
          <div class="details">${formatNumber(info.quantity)} ta non · ${info.distributions} ta berish · ${formatNumber(info.total)} so'm</div>
        </div>
      </div>
    `).join("")
    : '<div class="empty">Dokan malumotlari topilmadi.</div>';

  const names = Array.from(totals.keys());
  $("#shopSuggestions").innerHTML = names
    .map((name) => `<option value="${escapeHtml(name)}"></option>`)
    .join("");
}

function renderCalculator() {
  const shopSelect = $("#calculatorShop");
  const selectedShop = shopSelect.value;
  const shops = new Map();
  state.records.forEach((record) => {
    record.distributions.forEach((item) => {
      const name = item.shop.trim();
      const key = name.toLocaleLowerCase("uz");
      if (key && !shops.has(key)) shops.set(key, name);
    });
  });

  const shopNames = Array.from(shops.values()).sort((a, b) => a.localeCompare(b, "uz"));
  shopSelect.innerHTML = shopNames.length
    ? shopNames.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("")
    : '<option value="">Dokonlar hali yoq</option>';
  shopSelect.disabled = shopNames.length === 0;
  shopSelect.value = shopNames.find((name) => name.toLocaleLowerCase("uz") === selectedShop.toLocaleLowerCase("uz"))
    || shopNames[0]
    || "";

  const result = $("#calculatorResult");
  if (!shopSelect.value) {
    result.innerHTML = '<div class="empty">Hisoblash uchun avval dokonlarga non yozing.</div>';
    return;
  }

  const endDate = $("#calculatorDate").value;
  const days = Number($("#calculatorDays").value);
  if (!Number.isSafeInteger(days) || days < 1) {
    result.innerHTML = '<div class="empty">Kun sonini 1 yoki undan katta butun son qilib kiriting.</div>';
    return;
  }

  const startDate = shiftDate(endDate, 1 - days);
  if (!startDate) {
    result.innerHTML = '<div class="empty">Hisob sanasi yoki kun oraligi notogri.</div>';
    return;
  }

  const normalizedShop = shopSelect.value.toLocaleLowerCase("uz");
  const entries = state.records
    .filter((record) => record.date >= startDate && record.date <= endDate)
    .map((record) => ({
      date: record.date,
      quantity: record.distributions
        .filter((item) => item.shop.toLocaleLowerCase("uz") === normalizedShop)
        .reduce((sum, item) => sum + item.quantity, 0)
    }))
    .filter((day) => day.quantity > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const breadCount = entries.reduce((sum, day) => sum + day.quantity, 0);
  const total = breadCount * DEFAULT_BREAD_PRICE;
  const dateList = entries.length
    ? entries.map((day) => `<span>${formatDate(day.date)}: ${formatNumber(day.quantity)} ta</span>`).join("")
    : "<span>Bu oraliqda non berilmagan.</span>";
  const missingDays = Math.max(days - entries.length, 0);

  result.innerHTML = `
    <div class="calculator-result-card">
      <span>Hisob oraligi</span>
      <strong>${formatDate(startDate)} — ${formatDate(endDate)}</strong>
      <small>${formatNumber(days)} kun</small>
    </div>
    <div class="calculator-result-card calculator-day-list">
      <span>Har kunlik saqlangan nonlar</span>
      ${dateList}
      ${missingDays ? `<small>${formatNumber(missingDays)} kunlik yozuv yoq, ular 0 ta deb olindi.</small>` : ""}
    </div>
    <div class="calculator-result-card calculator-total">
      <span>Jami: ${formatNumber(breadCount)} ta × ${formatNumber(DEFAULT_BREAD_PRICE)} so'm</span>
      <strong>${Number.isSafeInteger(total) ? `${formatNumber(total)} so'm` : "Hisob juda katta"}</strong>
    </div>
  `;
}

function renderHistory() {
  const list = $("#historyList");
  if (state.records.length === 0) {
    list.innerHTML = '<div class="empty">Hali tarix boyicha malumot yoq.</div>';
    return;
  }

  list.innerHTML = state.records.map((record) => {
    const distributed = record.distributions.reduce((sum, item) => sum + item.quantity * item.days, 0);
    const total = record.distributions.reduce((sum, item) => sum + item.total, 0);
    return `
      <div class="list-item">
        <div>
          <strong>${formatDate(record.date)}</strong>
          <div class="details">
            Tayyorlangan: ${formatNumber(record.totalBread)} ta · Berilgan: ${formatNumber(distributed)} ta · Pul: ${formatNumber(total)} so'm
          </div>
        </div>
        <div class="item-actions">
          <button class="open-button" type="button" data-open="${record.date}">Ochish</button>
        </div>
      </div>
    `;
  }).join("");
}

function refreshAll() {
  renderDistributionList();
  renderShops();
  renderCalculator();
  renderHistory();
}

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((item) => item.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.remove("active"));
    tab.classList.add("active");
    $(`#${tab.dataset.tab}`).classList.add("active");
  });
});

$("#recordDate").value = localToday();
$("#calculatorDate").value = localToday();

$("#todayButton").addEventListener("click", () => {
  $("#recordDate").value = localToday();
  const record = getRecord($("#recordDate").value);
  $("#totalBread").value = record?.totalBread || "";
  renderDistributionList();
});

$("#recordDate").addEventListener("change", () => {
  const record = getRecord($("#recordDate").value);
  $("#totalBread").value = record?.totalBread || "";
  renderDistributionList();
});

$("#saveBread").addEventListener("click", async () => {
  const totalBread = positiveInteger($("#totalBread").value);
  if (totalBread === null) {
    showToast("Iltimos, non sonini togri kiriting.");
    return;
  }

  const previousRecords = copyRecords();
  const record = ensureRecord($("#recordDate").value);
  record.totalBread = totalBread;
  await persistChanges(previousRecords, "Tayyorlangan nonlar soni saqlandi.");
});

$("#distributionForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const shop = safeShopName($("#shopName").value);
  const quantity = positiveInteger($("#breadCount").value);
  const days = positiveInteger($("#breadDays").value);
  const price = DEFAULT_BREAD_PRICE;

  if (!shop) {
    showToast("Dokan nomini yozing.");
    $("#shopName").focus();
    return;
  }
  if (quantity === null || quantity <= 0) {
    showToast("Non sonini togri kiriting.");
    $("#breadCount").focus();
    return;
  }
  if (days === null || days <= 0) {
    showToast("Kun sonini togri kiriting.");
    $("#breadDays").focus();
    return;
  }
  const previousRecords = copyRecords();
  const record = ensureRecord($("#recordDate").value);
  const distributed = record.distributions.reduce((sum, item) => sum + item.quantity * item.days, 0);
  if (distributed + quantity * days > record.totalBread && record.totalBread > 0) {
    if (!confirm("Berilayotgan nonlar tayyorlangan jami sondan oshib ketmoqda. Baribir qoshilsinmi?")) {
      return;
    }
  }

  record.distributions.push({
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    shop,
    quantity,
    days,
    price,
    total: quantity * days * price
  });
  const saved = await persistChanges(previousRecords, `${shop} dokoniga non qoshildi.`);
  if (!saved) return;
  event.target.reset();
  $("#breadDays").value = "1";
});

$("#distributionList").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-delete]");
  if (!button) return;
  if (!confirm("Bu qoshilgan nonlar malumoti ochirilsinmi?")) return;

  const previousRecords = copyRecords();
  const record = getRecord($("#recordDate").value);
  record.distributions = record.distributions.filter((item) => item.id !== button.dataset.delete);
  await persistChanges(previousRecords, "Malumot ochirildi.");
});

$("#shopSearch").addEventListener("input", renderShops);
$("#calculatorShop").addEventListener("change", renderCalculator);
$("#calculatorDate").addEventListener("change", renderCalculator);
$("#calculatorDays").addEventListener("input", renderCalculator);

$("#historyList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-open]");
  if (!button) return;
  $("#recordDate").value = button.dataset.open;
  renderDistributionList();
  document.querySelectorAll(".tab").forEach((item) => item.classList.toggle("active", item.dataset.tab === "register"));
  document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.id === "register"));
});

$("#clearAll").addEventListener("click", async () => {
  if (!confirm("Hamma kunlar va dokonlar boyicha barcha malumotlar butunlay ochirilsinmi?")) return;
  if (!confirm("Oxirgi tasdiq: barcha saqlangan malumotlar qaytarib bolmaydi. Ochiraymi?")) return;
  const previousRecords = copyRecords();
  state.records = [];
  await persistChanges(previousRecords, "Barcha malumotlar ochirildi.");
});

$("#exportData").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `non-hisobi-${localToday()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Zaxira nusxa tayyorlandi.");
});

$("#importFile").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const imported = JSON.parse(reader.result);
      if (!imported || !Array.isArray(imported.records)) throw new Error("Noto'g'ri fayl");
      if (!confirm("Joriy malumotlar fayldagi malumotlar bilan almashtirilsinmi?")) return;
      const previousRecords = copyRecords();
      state.records = imported.records;
      await persistChanges(previousRecords, "Zaxira nusxa tiklandi.");
    } catch (error) {
      showToast("Bu zaxira nusxa fayli emas.");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file);
});

$("#printDay").addEventListener("click", () => window.print());

function onLoad() {
  $("#recordDate").value = localToday();
  $("#calculatorDate").value = localToday();
  const record = getRecord($("#recordDate").value);
  $("#totalBread").value = record?.totalBread || "";
  refreshAll();
}

$("#showLogin").addEventListener("click", () => setAuthMode("login"));
$("#showRegister").addEventListener("click", () => setAuthMode("register"));

$("#registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = $("#registerForm button[type='submit']");
  submitButton.disabled = true;
  const firstName = $("#registerFirstName").value.trim().replace(/\s+/g, " ");
  const phone = normalizedPhone($("#registerPhone").value);
  const password = $("#registerPassword").value;

  try {
    if (!normalizedName(firstName)) {
      showAuthMessage("Ismingizni kiriting.", true);
      return;
    }
    if (!validPhone(phone)) {
      showAuthMessage("Telefon raqamini 7 dan 15 tagacha raqam bilan kiriting.", true);
      return;
    }
    if (password.length < 6) {
      showAuthMessage("Parol kamida 6 ta belgidan iborat bolsin.", true);
      return;
    }
    if (accounts.some((account) => account.phone === phone)) {
      showAuthMessage("Bu telefon raqamiga hisob avval yaratilgan. Kirish tugmasini bosing.", true);
      return;
    }
    const legacy = accounts.length === 0 ? localBackup : { records: [] };
    const salt = createPasswordSalt();
    const account = {
      firstName,
      phone,
      passwordSalt: salt,
      passwordHash: await passwordHash(password, saltBytes(salt)),
      records: Array.isArray(legacy.records) ? legacy.records : []
    };
    accounts = [...accounts, account];
    saveAccounts();
    $("#registerForm").reset();
    openAccount(account);
    showToast("Akkaunt shu qurilmada yaratildi va saqlandi.");
  } catch (error) {
    console.error("Akkaunt yaratib bolmadi:", error);
    showAuthMessage(error.message || "Akkaunt yaratib bolmadi.", true);
  } finally {
    submitButton.disabled = false;
  }
});

$("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = $("#loginForm button[type='submit']");
  submitButton.disabled = true;
  try {
    const firstName = normalizedName($("#loginFirstName").value);
    const phone = normalizedPhone($("#loginPhone").value);
    const account = accounts.find((item) => item.phone === phone);
    const enteredPasswordHash = account?.passwordSalt
      ? await passwordHash($("#loginPassword").value, saltBytes(account.passwordSalt))
      : "";
    if (!account || normalizedName(account.firstName) !== firstName || account.passwordHash !== enteredPasswordHash) {
      showAuthMessage("Ism, telefon raqami yoki parol mos kelmadi.", true);
      return;
    }
    $("#loginForm").reset();
    openAccount(account);
  } catch (error) {
    console.error("Akkauntga kirib bolmadi:", error);
    showAuthMessage(error.message || "Akkauntga kirib bolmadi.", true);
  } finally {
    submitButton.disabled = false;
  }
});

$("#logoutButton").addEventListener("click", async () => {
  currentUser = null;
  state.records = [];
  localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
  $("#appShell").hidden = true;
  $("#authView").hidden = false;
  setAuthMode("login");
});

const savedPhone = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
const savedAccount = accounts.find((account) => account.phone === savedPhone);
if (savedAccount) openAccount(savedAccount);
else setAuthMode(accounts.length ? "login" : "register");

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./service-worker.js")
    .catch((error) => console.error("Ilovani oflayn ishlashga tayyorlab bolmadi:", error));
}
