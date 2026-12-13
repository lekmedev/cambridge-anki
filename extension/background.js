async function settings() {
  const s = await chrome.storage.local.get(["appUrl", "token"]);
  return {
    appUrl: (s.appUrl || "http://localhost:3000").replace(/\/+$/, ""),
    token: s.token || "",
  };
}

async function upload(payload) {
  const { appUrl, token } = await settings();
  let res;
  try {
    res = await fetch(appUrl + "/api/capture", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { "x-capture-token": token } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new Error(
      "Không gọi được " + appUrl + ". Kiểm tra app đang chạy và đã cấp quyền domain trong Options."
    );
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error("App trả lỗi " + res.status + " " + text.slice(0, 160));
  }
  const data = await res.json();
  return { id: data.id, appUrl };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "UPLOAD") {
    upload(msg.payload)
      .then(({ id, appUrl }) => {
        chrome.tabs.create({ url: appUrl + "/?e=" + id });
        sendResponse({ ok: true, id });
      })
      .catch((err) => sendResponse({ ok: false, error: String(err.message || err) }));
    return true;
  }
  return false;
});
