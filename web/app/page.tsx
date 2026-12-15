"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  const [tab, setTab] = useState<"create" | "deck" | "settings">("create");
  const [search, setSearch] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const tokenInputRef = useRef<HTMLInputElement>(null);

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
    } else {
      setShowToken(true);
      setTab("settings");
    }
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

  const filteredDeck = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? deck.filter((d) => d.headword.toLowerCase().includes(q)) : deck;
  }, [deck, search]);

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
        setTab("settings");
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
    setTab("create");
    setDrawerOpen(false);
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
        setTab("settings");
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

  const tokenLen = cleanToken(token).length;

  const go = (next: "create" | "deck" | "settings") => {
    setTab(next);
    setDrawerOpen(false);
  };
  const focusUrl = () => {
    go("create");
    window.setTimeout(() => {
      urlInputRef.current?.focus();
      urlInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 30);
  };
  const focusToken = () => {
    go("settings");
    window.setTimeout(() => tokenInputRef.current?.focus(), 30);
  };
  const onMenuClick = () => {
    if (window.innerWidth < 1024) setDrawerOpen(true);
    else setCollapsed((c) => !c);
  };
  const onSearchChange = (v: string) => {
    setSearch(v);
    if (v.trim() && tab !== "deck") setTab("deck");
  };

  return (
    <div className={"app" + (collapsed ? " collapsed" : "") + (drawerOpen ? " drawer-open" : "")}>
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-btn"
            aria-label={collapsed ? "Mở thanh bên" : "Đóng thanh bên"}
            onClick={onMenuClick}
          >
            <Icon name="menu" />
          </button>
          <a
            className="brand"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              focusUrl();
            }}
          >
            <span className="brand-mark">
              <Icon name="cards" size={18} />
            </span>
            <span className="brand-name">
              Cambridge <span className="brand-arrow">→</span> Anki
            </span>
          </a>
        </div>

        <div className="topbar-search">
          <Icon name="search" size={18} />
          <input
            type="text"
            inputMode="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm trong bộ thẻ…"
            aria-label="Tìm trong bộ thẻ"
          />
          {search && (
            <button type="button" className="icon-btn sm" aria-label="Xoá tìm kiếm" onClick={() => setSearch("")}>
              <Icon name="x" size={16} />
            </button>
          )}
        </div>

        <div className="topbar-right">
          {!token && (
            <button type="button" className="btn yellow topbar-cta" onClick={focusToken}>
              Nhập mã truy cập
            </button>
          )}
          {token && deck.length > 0 && (
            <button type="button" className="btn yellow topbar-cta" onClick={downloadDeck} disabled={deckBusy}>
              {deckBusy ? "Đang tạo…" : "Tải .apkg (" + deck.length + ")"}
            </button>
          )}
          <button type="button" className="icon-btn primary-round" aria-label="Tạo thẻ mới" title="Tạo thẻ mới" onClick={focusUrl}>
            <Icon name="plus" />
          </button>
          <button
            type="button"
            className={"icon-btn avatar" + (tab === "settings" ? " active" : "")}
            aria-label="Cài đặt"
            title="Cài đặt"
            onClick={() => go("settings")}
          >
            <Icon name="settings" />
          </button>
        </div>
      </header>

      <aside className="sidebar" aria-label="Thanh bên">
        <nav className="side-nav" aria-label="Mục chính">
          <button
            type="button"
            className={"nav-item" + (tab === "create" ? " active" : "")}
            aria-current={tab === "create" ? "page" : undefined}
            onClick={() => go("create")}
          >
            <Icon name="cards" />
            <span>Tạo thẻ</span>
          </button>
          <button
            type="button"
            className={"nav-item" + (tab === "deck" ? " active" : "")}
            aria-current={tab === "deck" ? "page" : undefined}
            onClick={() => go("deck")}
          >
            <Icon name="library" />
            <span>Bộ thẻ</span>
            {deck.length > 0 && <span className="nav-count">{deck.length}</span>}
          </button>
          <button
            type="button"
            className={"nav-item" + (tab === "settings" ? " active" : "")}
            aria-current={tab === "settings" ? "page" : undefined}
            onClick={() => go("settings")}
          >
            <Icon name="settings" />
            <span>Cài đặt</span>
          </button>
        </nav>

        <hr className="side-sep" />
        <div className="side-label">Bộ thẻ của bạn</div>
        {deck.length === 0 ? (
          <p className="side-empty">Chưa có từ nào. Dán link Cambridge để thêm thẻ đầu tiên.</p>
        ) : (
          <div className="side-words">
            {deck.slice(0, 12).map((d) => (
              <button
                type="button"
                className="side-word"
                key={d.id}
                onClick={() => {
                  setSearch(d.headword);
                  go("deck");
                }}
              >
                <Icon name="book" size={18} />
                <span>{d.headword}</span>
              </button>
            ))}
          </div>
        )}

        <div className="side-foot">
          <div className={"status-line " + (token ? "ok" : "warn")}>
            <span className="dot" />
            {token ? "Đã có mã truy cập" : "Chưa có mã truy cập"}
          </div>
          {anki.configured && (
            <div className={"status-line " + (anki.reachable === false ? "warn" : "ok")}>
              <span className="dot" />
              {anki.reachable === false ? "Anki desktop chưa kết nối" : "Anki desktop sẵn sàng"}
            </div>
          )}
        </div>
      </aside>
      {drawerOpen && <div className="side-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />}

      <main className="main">
        <div className="content">
          <header className="page-head">
            <h1>Thư viện của bạn</h1>
            <p className="page-sub">Cambridge → Anki — thẻ tối giản, có audio và nghĩa tiếng Việt</p>
          </header>

          <div className="tabs" role="tablist" aria-label="Các mục">
            <button
              type="button"
              role="tab"
              id="tab-create"
              aria-selected={tab === "create"}
              aria-controls="panel-create"
              className={"tab" + (tab === "create" ? " active" : "")}
              onClick={() => go("create")}
            >
              Tạo thẻ
            </button>
            <button
              type="button"
              role="tab"
              id="tab-deck"
              aria-selected={tab === "deck"}
              aria-controls="panel-deck"
              className={"tab" + (tab === "deck" ? " active" : "")}
              onClick={() => go("deck")}
            >
              Bộ thẻ{deck.length > 0 ? " (" + deck.length + ")" : ""}
            </button>
            <button
              type="button"
              role="tab"
              id="tab-settings"
              aria-selected={tab === "settings"}
              aria-controls="panel-settings"
              className={"tab" + (tab === "settings" ? " active" : "")}
              onClick={() => go("settings")}
            >
              Cài đặt
            </button>
          </div>

          <form
            className="banner"
            onSubmit={(e) => {
              e.preventDefault();
              fetchFromUrl();
            }}
          >
            <span className="banner-icon" aria-hidden="true">
              <Icon name="cards" />
            </span>
            <span className="banner-label">Tạo thẻ từ Cambridge</span>
            <div className="banner-form">
              <input
                ref={urlInputRef}
                type="url"
                inputMode="url"
                placeholder="https://dictionary.cambridge.org/dictionary/english/home"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                aria-label="Link Cambridge"
              />
              <button type="submit" className="btn primary" disabled={!urlInput.trim() || fetching}>
                {fetching ? "Đang lấy…" : "Lấy dữ liệu"}
              </button>
            </div>
          </form>
          <p className="banner-hint">
            Dán link một từ trên Cambridge — app tự lấy trang EN + trang VI + audio rồi dựng thẻ. Không cần
            extension, dùng được trên điện thoại: mở từ trên Cambridge → giữ thanh địa chỉ → Copy → dán vào
            đây. Nhận cả link <code>/dictionary/english/word</code>, <code>/dictionary/english-vietnamese/word</code>{" "}
            và <code>/vi/dictionary/...</code>.
          </p>

          {flash && (
            <div className="flash" role="status">
              <Icon name="check" size={18} />
              <span>{flash}</span>
              <button type="button" className="icon-btn sm" aria-label="Đóng thông báo" onClick={() => setFlash("")}>
                <Icon name="x" size={16} />
              </button>
            </div>
          )}

          {tab === "create" && (
            <section id="panel-create" role="tabpanel" aria-labelledby="tab-create" className="panel-wrap">
              {state === "idle" && !entry && (
                <div className="empty">
                  <span className="empty-icon" aria-hidden="true">
                    <Icon name="book" size={26} />
                  </span>
                  <h2>Chưa có thẻ nào đang soạn</h2>
                  <p>
                    Dán link một từ trên Cambridge vào ô phía trên rồi bấm <strong>Lấy dữ liệu</strong>. App
                    sẽ tự lấy trang EN + trang VI + audio và dựng thẻ để bạn chọn nghĩa.
                  </p>
                </div>
              )}

              {state === "loading" && (
                <div className="panel loading-panel" role="status">
                  <span className="spinner" aria-hidden="true" />
                  <span>Đang phân tích dữ liệu…</span>
                </div>
              )}

              {state === "error" && (
                <div className="panel">
                  <div className="alert error" role="alert">
                    <Icon name="alert" size={18} />
                    <span>{error}</span>
                  </div>
                  <div className="row" style={{ marginTop: 16 }}>
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => {
                        setError("");
                        setState("idle");
                      }}
                    >
                      <Icon name="arrowLeft" size={16} />
                      Dán link khác
                    </button>
                  </div>
                </div>
              )}

              {state === "ready" && entry && (
                <>
                  <article className="word-head">
                    <span className="word-mark" aria-hidden="true">
                      {entry.headword.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <h2 className="headword">{entry.headword}</h2>
                      <div className="badges">
                        {entry.groups.map((g) => (
                          <span className="badge" key={g.id}>
                            {g.pos}
                            {g.cefr ? " · " + g.cefr : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  </article>

                  {entry.warnings.map((w) => (
                    <div className="alert warn" key={w}>
                      <Icon name="alert" size={18} />
                      <span>{w}</span>
                    </div>
                  ))}

                  <div className="panel">
                    <div className="panel-head">
                      <h3>Chọn nghĩa đưa vào thẻ</h3>
                      <p className="panel-sub">
                        Mặc định mỗi từ loại chỉ giữ <strong>1 nghĩa chính</strong>. Tick thêm nếu bạn thấy
                        cần — thẻ càng ít chữ càng dễ nhớ.
                      </p>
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

                  <div className="sticky">
                    <div className="sticky-inner">
                      <div className="sticky-meta">
                        <strong>{chosenCount} thẻ</strong> · {entry.media.length} audio
                      </div>
                      <div className="sticky-actions">
                        <button type="button" className="btn ghost" onClick={() => go("settings")}>
                          <Icon name="settings" size={16} />
                          Tuỳ chọn
                        </button>
                        <button type="button" className="btn ghost" onClick={addToDeck} disabled={adding || !currentId}>
                          <Icon name="plus" size={16} />
                          {adding ? "Đang thêm…" : "Thêm vào bộ"}
                        </button>
                        {anki.configured && (
                          <button
                            type="button"
                            className="btn ghost"
                            onClick={() => sendToAnki("one")}
                            disabled={sending || !chosenCount}
                            title={
                              anki.reachable === false
                                ? "AnkiConnect chưa kết nối: " + (anki.error ?? "")
                                : "Gửi thẳng vào Anki desktop"
                            }
                          >
                            <Icon name="send" size={16} />
                            {sending ? "Đang gửi…" : "Gửi vào Anki"}
                          </button>
                        )}
                        <button type="button" className="btn primary" onClick={download} disabled={downloading || !chosenCount}>
                          <Icon name="download" size={16} />
                          {downloading ? "Đang tạo…" : "Tải .apkg"}
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {tab === "deck" && (
            <section id="panel-deck" role="tabpanel" aria-labelledby="tab-deck" className="panel-wrap">
              {deck.length === 0 ? (
                <div className="empty">
                  <span className="empty-icon" aria-hidden="true">
                    <Icon name="library" size={26} />
                  </span>
                  <h2>Bộ thẻ đang trống</h2>
                  <p>
                    Dán link Cambridge ở ô phía trên, chọn nghĩa rồi bấm <strong>Thêm vào bộ</strong>. Các từ
                    đã thêm sẽ nằm ở đây để gửi vào Anki hoặc tải .apkg.
                  </p>
                  <button type="button" className="btn primary" onClick={() => go("create")}>
                    Tới Tạo thẻ
                  </button>
                </div>
              ) : (
                <>
                  <div className="deck-head">
                    <div>
                      <h2 className="section-title">
                        Bộ thẻ{" "}
                        <span className="count">
                          ({filteredDeck.length}
                          {search.trim() ? "/" + deck.length : ""} từ)
                        </span>
                      </h2>
                      <p className="panel-sub">
                        Bộ thẻ giữ trong RAM 30 phút (restart app là mất). Import lại cùng một từ sẽ cập nhật
                        thẻ cũ, không tạo thẻ trùng.
                      </p>
                    </div>
                    <div className="deck-actions">
                      <button type="button" className="btn primary" onClick={downloadDeck} disabled={deckBusy}>
                        <Icon name="download" size={16} />
                        {deckBusy ? "Đang tạo…" : "Tải .apkg cho cả bộ (" + deck.length + " từ)"}
                      </button>
                      {anki.configured && (
                        <button
                          type="button"
                          className="btn ghost"
                          onClick={() => sendToAnki("deck")}
                          disabled={sending || deckBusy}
                        >
                          <Icon name="send" size={16} />
                          {sending ? "Đang gửi…" : "Gửi cả bộ vào Anki (" + deck.length + " từ)"}
                        </button>
                      )}
                      <button type="button" className="btn ghost danger" onClick={clearDeckItems} disabled={deckBusy}>
                        <Icon name="trash" size={16} />
                        Xoá hết
                      </button>
                    </div>
                  </div>

                  {anki.configured && anki.reachable === false && (
                    <div className="alert warn" style={{ marginBottom: 16 }}>
                      <Icon name="alert" size={18} />
                      <span>
                        AnkiConnect chưa kết nối được: {anki.error} — mở Anki desktop (add-on AnkiConnect bật)
                        rồi tải lại trang.
                      </span>
                    </div>
                  )}

                  {filteredDeck.length === 0 ? (
                    <div className="empty">
                      <span className="empty-icon" aria-hidden="true">
                        <Icon name="search" size={26} />
                      </span>
                      <h2>Không tìm thấy từ nào</h2>
                      <p>Không có từ nào khớp “{search.trim()}” trong bộ thẻ.</p>
                      <button type="button" className="btn ghost" onClick={() => setSearch("")}>
                        Xoá tìm kiếm
                      </button>
                    </div>
                  ) : (
                    <ul className="set-list">
                      {filteredDeck.map((d) => (
                        <li className="set-row" key={d.id}>
                          <span className="set-icon" aria-hidden="true">
                            <Icon name="cards" />
                          </span>
                          <div className="set-info">
                            <span className="set-title">{d.headword}</span>
                            <span className="set-meta">
                              {d.groups} nhóm từ loại · {d.audio} audio
                            </span>
                          </div>
                          <button
                            type="button"
                            className="icon-btn danger"
                            aria-label={"Bỏ " + d.headword + " khỏi bộ thẻ"}
                            title="Bỏ khỏi bộ thẻ"
                            onClick={() => removeDeckItem(d.id)}
                            disabled={deckBusy}
                          >
                            <Icon name="trash" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>
          )}

          {tab === "settings" && (
            <section id="panel-settings" role="tabpanel" aria-labelledby="tab-settings" className="panel-wrap settings-grid">
              <div className="panel">
                <div className="panel-head">
                  <h3>Mã truy cập</h3>
                  <p className="panel-sub">
                    Lưu một lần trên mỗi máy; không có mã thì chỉ xem được, không lấy dữ liệu hay tải .apkg.
                  </p>
                </div>
                <div className="token-row">
                  <input
                    ref={tokenInputRef}
                    type="text"
                    name="anki-token"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="mono"
                    placeholder="dán mã 48 ký tự hex"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveToken();
                    }}
                    aria-label="Mã truy cập (CAPTURE_TOKEN)"
                  />
                  <button type="button" className="btn primary" onClick={saveToken} disabled={!cleanToken(token)}>
                    Lưu
                  </button>
                </div>
                <div className="token-meter">
                  <div className="meter" aria-hidden="true">
                    <span style={{ width: Math.min(100, (tokenLen / 48) * 100) + "%" }} />
                  </div>
                  <span className="muted small">
                    Đã nhận <strong>{tokenLen}</strong>/48 ký tự (tự bỏ khoảng trắng, dấu nháy, xuống dòng khi
                    dán).
                  </span>
                </div>
                <div className={"status-line " + (tokenLen === 48 ? "ok" : "warn")}>
                  <span className="dot" />
                  {tokenLen === 48 ? "Mã hợp lệ — đã lưu trên máy này." : "Chưa đủ 48 ký tự."}
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h3>Tuỳ chọn thẻ</h3>
                  <p className="panel-sub">Áp dụng cho lần tải .apkg và gửi vào Anki tiếp theo.</p>
                </div>
                <label className="field" htmlFor="deck-name">
                  Tên deck
                </label>
                <input id="deck-name" type="text" value={deckName} onChange={(e) => setDeckName(e.target.value)} />
                <div className="checks">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={includeDefinitionEn}
                      onChange={(e) => setIncludeDefinitionEn(e.target.checked)}
                    />
                    <span>
                      <strong>Hiện định nghĩa tiếng Anh ở mặt sau</strong>
                    </span>
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={includeExtraEn}
                      onChange={(e) => setIncludeExtraEn(e.target.checked)}
                    />
                    <span>
                      <strong>Thêm nghĩa tiếng Anh chưa có bản Việt</strong>
                    </span>
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={audioOnBack}
                      onChange={(e) => setAudioOnBack(e.target.checked)}
                    />
                    <span>
                      <strong>Phát lại audio khi xem đáp án</strong>
                      <small>tắt nếu bạn chỉ muốn nghe 1 lần</small>
                    </span>
                  </label>
                </div>
                <div className="note">
                  Audio tự phát khi mở thẻ. Nếu không nghe thấy: Anki desktop → Tools → Preferences → Audio →
                  bật <em>Automatically play audio</em>.
                </div>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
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

type IconName =
  | "menu"
  | "search"
  | "plus"
  | "x"
  | "cards"
  | "library"
  | "settings"
  | "book"
  | "trash"
  | "check"
  | "alert"
  | "download"
  | "send"
  | "arrowLeft";

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const p = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "menu":
      return (
        <svg {...p}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      );
    case "search":
      return (
        <svg {...p}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case "plus":
      return (
        <svg {...p}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "x":
      return (
        <svg {...p}>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      );
    case "cards":
      return (
        <svg {...p}>
          <rect x="8" y="4" width="12" height="15" rx="2.5" />
          <path d="M5 8v9.5A2.5 2.5 0 0 0 7.5 20H16" />
        </svg>
      );
    case "library":
      return (
        <svg {...p}>
          <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H8v16H5.5A1.5 1.5 0 0 1 4 18.5z" />
          <path d="M8 4h4v16H8z" />
          <path d="m13.6 5.2 3.2-.9a1.5 1.5 0 0 1 1.9 1.1l2 9.4a1.5 1.5 0 0 1-1.1 1.8l-2.6.6" />
        </svg>
      );
    case "settings":
      return (
        <svg {...p}>
          <path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h6M14 18h6" />
          <circle cx="14" cy="6" r="2" />
          <circle cx="8" cy="12" r="2" />
          <circle cx="12" cy="18" r="2" />
        </svg>
      );
    case "book":
      return (
        <svg {...p}>
          <path d="M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
          <path d="M5 17a3 3 0 0 1 3-3h9" />
        </svg>
      );
    case "trash":
      return (
        <svg {...p}>
          <path d="M4 7h16M9 7V5h6v2M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6" />
        </svg>
      );
    case "check":
      return (
        <svg {...p}>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      );
    case "alert":
      return (
        <svg {...p}>
          <path d="M12 4 3.5 19h17z" />
          <path d="M12 10v4M12 16.5v.2" />
        </svg>
      );
    case "download":
      return (
        <svg {...p}>
          <path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14" />
        </svg>
      );
    case "send":
      return (
        <svg {...p}>
          <path d="M21 3 10.5 13.5M21 3l-6.5 18-4-8.5L2 8.5z" />
        </svg>
      );
    case "arrowLeft":
      return (
        <svg {...p}>
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      );
  }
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
      <div className="group-head">
        <h4>
          {group.pos}
          {group.cefr ? " · " + group.cefr : ""}
          {group.pron.ipa ? <span className="ipa">/{group.pron.ipa}/</span> : null}
        </h4>
        <button type="button" className="btn ghost sm" onClick={() => onGroup(group, !anyOn)}>
          {anyOn ? "Bỏ chọn" : "Chọn hết"}
        </button>
      </div>

      {audio ? (
        <audio className="audio" controls src={audio} />
      ) : (
        <div className="muted small">không có audio US</div>
      )}

      <div className="senses">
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
      </div>

      {group.extraSensesEn.length > 0 && (
        <div className="muted small" style={{ marginTop: 10 }}>
          +{group.extraSensesEn.length} nghĩa tiếng Anh không có bản Việt (không xuất trừ khi bật “Thêm nghĩa
          tiếng Anh chưa có bản Việt” ở tab Cài đặt)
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
    <div className={"sense" + (checked ? "" : " off")}>
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        aria-label={"Chọn nghĩa: " + (sense.definitionVi || sense.definitionEn)}
      />
      <div className="sense-body">
        <div className="sense-top">
          <input
            type="text"
            className="sense-vi"
            value={sense.definitionVi ?? ""}
            onChange={(e) => onVi(e.target.value)}
            placeholder="(chưa có nghĩa Việt)"
            aria-label="Nghĩa tiếng Việt"
          />
          {primary && <span className="badge soft">chính</span>}
        </div>
        <div className="sense-en">{sense.definitionEn}</div>
      </div>
    </div>
  );
}
