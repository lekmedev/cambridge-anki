"use client";

import { useEffect, useMemo, useState } from "react";
import type { Entry, Sense, WordGroup } from "@/lib/types";

type Selected = Record<string, boolean>;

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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("e");
    if (!id) {
      setState("idle");
      return;
    }
    setState("loading");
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
        ? entry.groups.filter((g) => g.senses.some((s) => selected[s.senseId])).length
        : 0,
    [entry, selected]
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
    <main className="wrap">
      <div className="top">
        <h1>Cambridge → Anki</h1>
        <span>thẻ tối giản, có audio và nghĩa tiếng Việt</span>
      </div>

      {state === "idle" && (
        <div className="card">
          <div className="hintbox">
            <strong>1.</strong> Cài extension (thư mục <code>extension/</code>) vào Chrome.
            <br />
            <strong>2.</strong> Mở từ cần học trên Cambridge.
            <br />
            <strong>3.</strong> Bấm icon extension → <em>Capture</em>.
          </div>
          <div className="row" style={{ marginTop: 18 }}>
            <input
              type="url"
              placeholder="https://dictionary.cambridge.org/dictionary/english/..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
            <button onClick={() => urlInput && window.open(urlInput, "_blank")} disabled={!urlInput}>
              Mở trang
            </button>
          </div>
        </div>
      )}

      {state === "loading" && <div className="card spin">Đang phân tích dữ liệu…</div>}

      {state === "error" && (
        <div className="card">
          <div className="warn">{error}</div>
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
              <button onClick={download} disabled={downloading || !chosenCount}>
                {downloading ? "Đang tạo…" : "Tải .apkg"}
              </button>
            </div>
          </div>
        </>
      )}
    </main>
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
