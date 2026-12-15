"use client";

import { useEffect, useMemo, useState } from "react";
import type { DeckItem, Entry, Sense, WordGroup } from "@/lib/types";

type Selected = Record<string, boolean>;

/** Mã là hex 48 ký tự — bỏ mọi thứ khác (xuống dòng, dấu nháy, khoảng trắng dán kèm). */
const cleanToken = (v: string) => (v ?? "").replace(/[^0-9a-fA-F]/g, "").toLowerCase();

/** Cookie để server tự xác thực khi localStorage bị xoá (Safari/ITP, chế độ riêng tư). */
const setTokenCookie = (t: string) => {
  document.cookie = `anki_token=${encodeURIComponent(t)}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
};

export default function Home() {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [selected, setSelected] = useState<Selected>({});
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState("");
  const [deckName, setDeckName] = useState("Cambridge::English");
  const [includeExtraEn, setIncludeExtraEn] = useState(false);
  const [includeDefinitionEn, setIncludeDefinitionEn] = useState(false);
  const [audioOnBack, setAudioOnBack] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useState("");
  const [deck, setDeck] = useState<DeckItem[]>([]);
  const [deckBusy, setDeckBusy] = useState(false);
  const [currentId, setCurrentId] = useState("");
  const [anki, setAnki] = useState<{ configured: boolean; reachable?: boolean; error?: string }>({
    configured: false,
  });
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const k = params.get("k");
    if (k) {
      localStorage.setItem("ankiToken", k);
      params.delete("k");
      const q = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : ""));
    }
    const fromCookie = decodeURIComponent(
      document.cookie.match(/(?:^|;\s*)anki_token=([^;]+)/)?.[1] ?? ""
    );
    const saved = cleanToken(k || localStorage.getItem("ankiToken") || fromCookie || "");
    if (saved) {
      if (localStorage.getItem("ankiToken") !== saved) localStorage.setItem("ankiToken", saved);
      setTokenCookie(saved);
      setToken(saved);
    } else setShowToken(true);
    fetch("/api/deck", { headers: saved ? { "x-capture-token": saved } : {} })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items?: DeckItem[] }) => setDeck(d.items ?? []))
      .catch(() => {});
    fetch("/api/anki", { headers: saved ? { "x-capture-token": saved } : {} })
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((d: { configured?: boolean; reachable?: boolean; error?: string }) =>
        setAnki({ configured: !!d.configured, reachable: d.reachable, error: d.error })
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("e");
    if (!id) {
      setState("idle");
      return;
    }
    setState("loading");
    setCurrentId(id);
    fetch(`/api/entry/${id}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("Không tải được dữ liệu capture.");
        const data = (await r.json()) as { entry: Entry };
        setEntry(data.entry);
        setSelected(defaultSelection(data.entry));
        setState("ready");
      })
      .catch((e) => {
        setError(String(e.message ?? e));
        setState("error");
      });
  }, []);

  const chosenCount = useMemo(
    () =>
      entry
        ? entry.groups.filter(
            (g) =>
              g.senses.some((s) => selected[s.senseId]) ||
              (includeExtraEn && !g.senses.length && g.extraSensesEn.length > 0)
          ).length
        : 0,
    [entry, selected, includeExtraEn]
  );

  const audioFor = (g: WordGroup) => {
    const path = g.pron.audioPath;
    if (!path || !entry) return "";
    const found = entry.media.find((m) => m.path === path);
    return found ? `data:audio/mpeg;base64,${found.b64}` : "";
  };

  const toggle = (id: string) => setSelected((p) => ({ ...p, [id]: !p[id] }));

  const setGroup = (g: WordGroup, on: boolean) =>
    setSelected((p) => ({
      ...p,
      ...Object.fromEntries(g.senses.map((s) => [s.senseId, on])),
    }));

  const setVi = (groupId: string, senseId: string, value: string) => {
    setEntry((prev) =>
      prev
        ? ({
            ...prev,
            groups: prev.groups.map((g) =>
              g.id !== groupId
                ? g
                : {
                    ...g,
                    senses: g.senses.map((s) =>
                      s.senseId === senseId ? { ...s, definitionVi: value } : s
                    ),
                  }
            ),
          } as Entry)
        : prev
    );
  };

  const authHeaders = (tk?: string): Record<string, string> => {
    const t = cleanToken(tk ?? token);
    return t ? { "x-capture-token": t } : {};
  };

  const refreshDeck = async (tk?: string) => {
    try {
      const r = await fetch("/api/deck", { headers: authHeaders(tk) });
      if (r.status === 401) {
        setShowToken(true);
        setError("Cần mã truy cập để dùng bộ thẻ.");
        return;
      }
      const d = (await r.json()) as { items?: DeckItem[] };
      setDeck(d.items ?? []);
    } catch {
      /* im lặng */
    }
  };

  const fetchFromUrl = async () => {
    if (!urlInput.trim()) return;
    setFetching(true);
    setError("");
    setFlash("");
    try {
      const res = await fetch("/api/fetch", {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({ url: urlInput }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        error?: string;
        got?: number;
        need?: number;
      };
      if (res.status === 401) {
        setShowToken(true);
        throw new Error(
          `Mã không khớp: trình duyệt gửi ${data.got ?? 0} ký tự, server cần ${data.need ?? 48}. ` +
            `Dán lại đúng mã ở ô “Mã truy cập” bên dưới rồi bấm Lưu.`
        );
      }
      if (!res.ok || !data.id) throw new Error(data.error || `Lỗi ${res.status}`);
      const r = await fetch(`/api/entry/${data.id}`);
      if (!r.ok) throw new Error("Không tải lại được dữ liệu vừa lấy.");
      const { entry: fresh } = (await r.json()) as { entry: Entry };
      setCurrentId(data.id);
      setEntry(fresh);
      const viCount = fresh.groups.reduce(
        (n, g) => n + g.senses.filter((s) => (s.definitionVi ?? "").trim()).length,
        0
      );
      if (!viCount) setIncludeExtraEn(true);
      setSelected(defaultSelection(fresh));
      setState("ready");
      setUrlInput("");
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setState("error");
    } finally {
      setFetching(false);
    }
  };

  const addToDeck = async () => {
    const id = new URLSearchParams(window.location.search).get("e") || currentId;
    if (!entry || !id) return;
    setAdding(true);
    setFlash("");
    try {
      const res = await fetch("/api/deck", {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({ id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; count?: number };
      if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`);
      await refreshDeck();
      setFlash(`Đã thêm “${entry.headword}” vào bộ (${data.count} từ).`);
    } catch (e) {
      setFlash(String((e as Error).message ?? e));
    } finally {
      setAdding(false);
    }
  };

  const removeDeckItem = async (id: string) => {
    setDeckBusy(true);
    try {
      await fetch(`/api/deck?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      await refreshDeck();
    } finally {
      setDeckBusy(false);
    }
  };

  const downloadDeck = async () => {
    if (!deck.length) return;
    setDeckBusy(true);
    setFlash("");
    try {
      const res = await fetch("/api/pack", {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          ids: deck.map((d) => d.id),
          deckName,
          includeExtraEn,
          includeDefinitionEn,
          audioOnBack,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cambridge-${deck.length}-words.apkg`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFlash(String((e as Error).message ?? e));
    } finally {
      setDeckBusy(false);
    }
  };

  const clearDeckItems = async () => {
    setDeckBusy(true);
    try {
      await fetch("/api/deck?all=1", { method: "DELETE", headers: authHeaders() });
      await refreshDeck();
      setFlash("");
    } finally {
      setDeckBusy(false);
    }
  };

  const saveToken = async () => {
    const t = cleanToken(token);
    if (!t) return;
    localStorage.setItem("ankiToken", t);
    setTokenCookie(t);
    setToken(t);
    setShowToken(false);
    setError("");
    setState(entry ? "ready" : "idle");
    await refreshDeck(t);
  };

  const sendToAnki = async (mode: "one" | "deck") => {
    setSending(true);
    setFlash("");
    try {
      let payload: Record<string, unknown> = {
        deckName,
        includeExtraEn,
        includeDefinitionEn,
        audioOnBack,
      };
      if (mode === "deck") {
        payload = { ...payload, ids: deck.map((d) => d.id) };
      } else {
        if (!entry) return;
        payload = {
          ...payload,
          entry: {
            ...entry,
            groups: entry.groups
              .map((g) => ({ ...g, senses: g.senses.filter((s) => selected[s.senseId]) }))
              .filter((g) => g.senses.length || (includeExtraEn && g.extraSensesEn.length)),
          },
        };
      }
      const res = await fetch("/api/anki", {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        added?: number;
        duplicates?: number;
        media?: number;
        deck?: string;
      };
      if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`);
      setFlash(
        `Đã gửi vào Anki: ${data.added} thẻ mới` +
          (data.duplicates ? `, ${data.duplicates} thẻ đã có (bỏ qua)` : "") +
          `, ${data.media} audio → deck “${data.deck}”.`
      );
    } catch (e) {
      setFlash(String((e as Error).message ?? e));
    } finally {
      setSending(false);
    }
  };

  const download = async () => {
    if (!entry) return;
    setDownloading(true);
    try {
      const filtered: Entry = {
        ...entry,
        groups: entry.groups
          .map((g) => ({ ...g, senses: g.senses.filter((s) => selected[s.senseId]) }))
          .filter((g) => g.senses.length || (includeExtraEn && g.extraSensesEn.length)),
      };
      const res = await fetch("/api/pack", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entry: filtered,
          deckName,
          includeExtraEn,
          includeDefinitionEn,
          audioOnBack,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${entry.headword.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-cambridge.apkg`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <header className="qz-header">
        <div className="qz-header-inner">
          <div className="qz-logo">
            Cambridge<span>Anki</span>
          </div>
          <nav className="qz-nav">
            <a href="#tao-the" className="active">
              Tạo thẻ
            </a>
            <a href="#bo-the">Bộ thẻ{deck.length ? ` (${deck.length})` : ""}</a>
          </nav>
          <div className="qz-header-right">
            <span className="qz-avatar" title="Cambridge → Anki">
              C
            </span>
          </div>
        </div>
      </header>

      <main className="wrap" id="tao-the">
        <section className="hero">
          <h1>Học từ vựng Cambridge theo cách của bạn</h1>
          <p>
            Dán link một từ trên Cambridge — app tự lấy trang EN + trang VI + audio rồi dựng thẻ.
            Không cần extension, dùng được trên điện thoại.
          </p>
          <div className="searchbar">
            <span className="ico" aria-hidden="true">
              🔍
            </span>
            <input
              type="url"
              inputMode="url"
              aria-label="Link Cambridge"
              placeholder="Dán link Cambridge vào đây…"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") fetchFromUrl();
              }}
            />
            <button onClick={fetchFromUrl} disabled={!urlInput.trim() || fetching}>
              {fetching ? "Đang lấy…" : "Lấy dữ liệu"}
            </button>
          </div>
          <div className="hero-hint">
            Điện thoại: mở từ trên Cambridge → giữ thanh địa chỉ → Copy → dán vào đây. Nhận cả link{" "}
            <code>/dictionary/english/word</code>, <code>/dictionary/english-vietnamese/word</code>{" "}
            và <code>/vi/dictionary/...</code>.
          </div>
        </section>

      {state === "loading" && <div className="card spin">Đang phân tích dữ liệu…</div>}

      {state === "error" && (
        <div className="card">
          <div className="warn">{error}</div>
          <div className="row" style={{ marginTop: 14 }}>
            <button
              className="ghost"
              onClick={() => {
                setError("");
                setState("idle");
              }}
            >
              ← Dán link khác
            </button>
          </div>
        </div>
      )}

      {flash && (
        <div className="card">
          <div className="hintbox">{flash}</div>
        </div>
      )}

      {state === "ready" && entry && (
        <>
          <div className="card">
            <div className="headword">{entry.headword}</div>
            <div className="badges">
              {entry.groups.map((g) => (
                <span className="badge gray" key={g.id}>
                  {g.pos}
                  {g.cefr ? ` · ${g.cefr}` : ""}
                </span>
              ))}
            </div>
            {entry.warnings.map((w) => (
              <div className="warn" key={w}>
                {w}
              </div>
            ))}
          </div>

          <div className="card">
            <div className="hintbox" style={{ marginBottom: 6 }}>
              Mặc định mỗi từ loại chỉ giữ <strong>1 nghĩa chính</strong>. Tick thêm nếu bạn thấy cần —
              thẻ càng ít chữ càng dễ nhớ.
            </div>
            {entry.groups.map((g) => (
              <GroupEditor
                key={g.id}
                group={g}
                audio={audioFor(g)}
                selected={selected}
                onToggle={toggle}
                onGroup={setGroup}
                onVi={setVi}
              />
            ))}
          </div>

          <div className="card">
            <label className="field">Tên deck</label>
            <input type="text" value={deckName} onChange={(e) => setDeckName(e.target.value)} />
            <label className="check">
              <input
                type="checkbox"
                checked={includeDefinitionEn}
                onChange={(e) => setIncludeDefinitionEn(e.target.checked)}
              />
              Hiện định nghĩa tiếng Anh ở mặt sau
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={includeExtraEn}
                onChange={(e) => setIncludeExtraEn(e.target.checked)}
              />
              Thêm nghĩa tiếng Anh chưa có bản Việt
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={audioOnBack}
                onChange={(e) => setAudioOnBack(e.target.checked)}
              />
              Phát lại audio khi xem đáp án (tắt nếu bạn chỉ muốn nghe 1 lần)
            </label>
            <div className="hintbox" style={{ marginTop: 10 }}>
              Audio tự phát khi mở thẻ. Nếu không nghe thấy: Anki desktop → Tools → Preferences →
              Audio → bật <em>Automatically play audio</em>.
            </div>
          </div>

          <div className="sticky">
            <div className="inner">
              <div className="hintbox">
                {chosenCount} thẻ · {entry.media.length} audio
              </div>
              <div className="row">
                <button className="ghost" onClick={addToDeck} disabled={adding || !currentId}>
                  {adding ? "Đang thêm…" : "+ Thêm vào bộ"}
                </button>
                {anki.configured && (
                  <button
                    className="ghost"
                    onClick={() => sendToAnki("one")}
                    disabled={sending || !chosenCount}
                    title={anki.reachable === false ? `AnkiConnect chưa kết nối: ${anki.error ?? ""}` : "Gửi thẳng vào Anki desktop"}
                  >
                    {sending ? "Đang gửi…" : "Gửi vào Anki"}
                  </button>
                )}
                <button onClick={download} disabled={downloading || !chosenCount}>
                  {downloading ? "Đang tạo…" : "Tải .apkg"}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {deck.length > 0 && (
        <div className="card" id="bo-the">
          <div className="deck-head">
            <h2>Bộ thẻ ({deck.length} từ)</h2>
            <button className="ghost sm" onClick={clearDeckItems} disabled={deckBusy}>
              xoá hết
            </button>
          </div>
          <div className="deck-grid">
            {deck.map((d) => (
              <div className="deck-card" key={d.id}>
                <div className="dw">{d.headword}</div>
                <div className="dm">
                  {d.groups} từ loại
                </div>
                <button
                  className="x"
                  aria-label={`bỏ ${d.headword}`}
                  onClick={() => removeDeckItem(d.id)}
                  disabled={deckBusy}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button onClick={downloadDeck} disabled={deckBusy}>
              {deckBusy ? "Đang tạo…" : `Tải .apkg cho cả bộ (${deck.length} từ)`}
            </button>
            {anki.configured && (
              <button className="ghost" onClick={() => sendToAnki("deck")} disabled={sending || deckBusy}>
                {sending ? "Đang gửi…" : `Gửi cả bộ vào Anki (${deck.length} từ)`}
              </button>
            )}
          </div>
          {anki.configured && anki.reachable === false && (
            <div className="warn" style={{ marginTop: 10 }}>
              AnkiConnect chưa kết nối được: {anki.error} — mở Anki desktop (add-on AnkiConnect bật) rồi
              tải lại trang.
            </div>
          )}
          <div className="hintbox" style={{ marginTop: 10 }}>
            Bộ thẻ giữ trong RAM 30 phút (restart app là mất). Import lại cùng một từ sẽ cập nhật thẻ
            cũ, không tạo thẻ trùng.
          </div>
        </div>
      )}

      {showToken && (
        <div className="card">
          <label className="field">Mã truy cập (CAPTURE_TOKEN)</label>
          <div className="row">
            <input
              type="text"
              name="anki-token"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", letterSpacing: 0.5 }}
              placeholder="dán mã 48 ký tự hex"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveToken();
              }}
            />
            <button onClick={saveToken} disabled={!cleanToken(token)}>
              Lưu
            </button>
          </div>
          <div className="hintbox" style={{ marginTop: 8 }}>
            Đã nhận <strong>{cleanToken(token).length}</strong>/48 ký tự (tự bỏ khoảng trắng, dấu
            nháy, xuống dòng khi dán). Lưu một lần trên mỗi máy; không có mã thì chỉ xem được, không
            lấy dữ liệu hay tải .apkg.
          </div>
        </div>
      )}
      </main>
    </>
  );
}

function defaultSelection(entry: Entry): Selected {
  const out: Selected = {};
  for (const g of entry.groups) {
    g.senses.forEach((s, i) => {
      out[s.senseId] = i === 0;
    });
  }
  return out;
}

function GroupEditor({
  group,
  audio,
  selected,
  onToggle,
  onGroup,
  onVi,
}: {
  group: WordGroup;
  audio: string;
  selected: Selected;
  onToggle: (id: string) => void;
  onGroup: (g: WordGroup, on: boolean) => void;
  onVi: (groupId: string, senseId: string, value: string) => void;
}) {
  const anyOn = group.senses.some((s) => selected[s.senseId]);

  return (
    <div className="group">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3>
          {group.pos}
          {group.cefr ? ` · ${group.cefr}` : ""}
          {group.pron.ipa ? <span className="ipa"> /{group.pron.ipa}/</span> : null}
        </h3>
        <button className="ghost sm" onClick={() => onGroup(group, !anyOn)}>
          {anyOn ? "bỏ chọn" : "chọn hết"}
        </button>
      </div>

      {audio ? (
        <audio controls src={audio} style={{ width: "100%", height: 34, marginTop: 8 }} />
      ) : (
        <div className="hintbox">không có audio US</div>
      )}

      {group.senses.map((s, i) => (
        <SenseRow
          key={s.senseId}
          sense={s}
          primary={i === 0}
          checked={!!selected[s.senseId]}
          onToggle={() => onToggle(s.senseId)}
          onVi={(v) => onVi(group.id, s.senseId, v)}
        />
      ))}

      {group.extraSensesEn.length > 0 && (
        <div className="hintbox" style={{ marginTop: 10 }}>
          +{group.extraSensesEn.length} nghĩa tiếng Anh không có bản Việt (không xuất trừ khi bật ở dưới)
        </div>
      )}
    </div>
  );
}

function SenseRow({
  sense,
  primary,
  checked,
  onToggle,
  onVi,
}: {
  sense: Sense;
  primary: boolean;
  checked: boolean;
  onToggle: () => void;
  onVi: (v: string) => void;
}) {
  return (
    <div className="sense" style={{ opacity: checked ? 1 : 0.4 }}>
      <input type="checkbox" checked={checked} onChange={onToggle} />
      <div className="body">
        <div className="row" style={{ gap: 8 }}>
          <input
            type="text"
            style={{
              fontWeight: 600,
              padding: "5px 6px",
              border: "1px solid transparent",
              background: "transparent",
              fontSize: 16,
              flex: 1,
            }}
            value={sense.definitionVi ?? ""}
            onChange={(e) => onVi(e.target.value)}
            placeholder="(chưa có nghĩa Việt)"
          />
          {primary && <span className="badge">chính</span>}
        </div>
        <div className="en">{sense.definitionEn}</div>
      </div>
    </div>
  );
}
