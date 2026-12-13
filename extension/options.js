const appUrl = document.getElementById("appUrl");
const token = document.getElementById("token");
const ok = document.getElementById("ok");

chrome.storage.local.get(["appUrl", "token"]).then((s) => {
  appUrl.value = s.appUrl || "http://localhost:3000";
  token.value = s.token || "";
});

async function ensurePermission(url) {
  try {
    const origin = new URL(url).origin + "/*";
    const has = await chrome.permissions.contains({ origins: [origin] });
    if (has) return true;
    return await chrome.permissions.request({ origins: [origin] });
  } catch {
    return false;
  }
}

document.getElementById("save").addEventListener("click", async () => {
  const url = (appUrl.value.trim() || "http://localhost:3000").replace(/\/+$/, "");
  const granted = await ensurePermission(url);
  if (!granted) {
    ok.textContent = "Chưa cấp quyền truy cập domain này";
    ok.style.color = "#b91c1c";
    return;
  }
  await chrome.storage.local.set({ appUrl: url, token: token.value.trim() });
  ok.style.color = "#047857";
  ok.textContent = "Đã lưu";
  setTimeout(() => (ok.textContent = ""), 1500);
});
