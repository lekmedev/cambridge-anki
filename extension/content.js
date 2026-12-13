const ORIGIN = "https://dictionary.cambridge.org";
const MAX_AUDIO = 8;
const MAX_AUDIO_BYTES = 400 * 1024;

function normPath(src) {
  if (!src) return null;
  let p = src.trim();
  if (p.startsWith("//")) p = "https:" + p;
  p = p.replace(/^https?:\/\/dictionary\.cambridge\.org/i, "");
  p = p.replace(/^\/[a-z]{2}(-[a-z]{2})?\/media\//, "/media/");
  const q = p.indexOf("?");
  if (q >= 0) p = p.slice(0, q);
  return p.startsWith("/") ? p : "/" + p;
}

function usAudioPaths(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out = [];
  for (const s of doc.querySelectorAll('source[type="audio/mpeg"]')) {
    const p = normPath(s.getAttribute("src"));
    if (p && /\/us_pron\//.test(p) && !out.includes(p)) out.push(p);
  }
  return out;
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function fetchHtml(url) {
  try {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function capture() {
  const path = location.pathname;
  const m = path.match(/^\/dictionary\/([^/]+)\/(.+?)\/?$/);
  if (!m) throw new Error("Không nhận ra URL từ điển.");
  const dataset = m[1];
  const word = m[2];

  const htmlEn = document.documentElement.outerHTML;
  let finalHtmlEn = htmlEn;
  let urlEn = location.href.split("#")[0];

  const viUrl = ORIGIN + "/dictionary/english-vietnamese/" + word;
  let htmlVi = null;
  let urlVi = viUrl;

  if (dataset === "english-vietnamese") {
    htmlVi = htmlEn;
    finalHtmlEn = (await fetchHtml(ORIGIN + "/dictionary/english/" + word)) || htmlEn;
    urlEn = ORIGIN + "/dictionary/english/" + word;
    urlVi = location.href.split("#")[0];
  } else {
    htmlVi = await fetchHtml(viUrl);
  }

  if (htmlVi && !htmlVi.includes("english-vietnamese") && !htmlVi.includes('lang="vi"')) {
    htmlVi = null;
  }

  const paths = [];
  const addAll = (html) => {
    if (!html) return;
    for (const p of usAudioPaths(html)) if (!paths.includes(p)) paths.push(p);
  };
  addAll(finalHtmlEn);
  addAll(htmlVi);
  addAll(document.documentElement.outerHTML);

  const audios = [];
  for (const p of paths.slice(0, MAX_AUDIO)) {
    try {
      const res = await fetch(ORIGIN + p, { credentials: "include" });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > MAX_AUDIO_BYTES) continue;
      audios.push({ path: p, b64: toBase64(buf) });
    } catch {
      /* skip */
    }
  }

  return {
    url: urlEn,
    urlVi: htmlVi ? urlVi : undefined,
    htmlEn: finalHtmlEn,
    htmlVi: htmlVi || undefined,
    audios,
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "CAPTURE") {
    capture()
      .then((payload) => sendResponse({ ok: true, payload }))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message ? err.message : err) }));
    return true;
  }
  return false;
});
