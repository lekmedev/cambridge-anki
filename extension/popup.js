const go = document.getElementById("go");
const status = document.getElementById("status");

function setStatus(text, isErr) {
  status.textContent = text;
  status.className = "status" + (isErr ? " err" : "");
}

document.getElementById("opts").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

go.addEventListener("click", async () => {
  go.disabled = true;
  setStatus("Đang lấy dữ liệu…");
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !tab.url.includes("dictionary.cambridge.org/dictionary/")) {
      throw new Error("Hãy mở đúng trang từ trên Cambridge trước.");
    }
    const res = await chrome.tabs.sendMessage(tab.id, { type: "CAPTURE" });
    if (!res || !res.ok) throw new Error((res && res.error) || "Không lấy được dữ liệu.");
    setStatus("Đang gửi sang app…");
    const up = await chrome.runtime.sendMessage({ type: "UPLOAD", payload: res.payload });
    if (!up || !up.ok) throw new Error((up && up.error) || "Upload thất bại.");
    setStatus("Xong! Đã mở tab app.");
    window.close();
  } catch (err) {
    setStatus(String(err.message || err), true);
    go.disabled = false;
  }
});
