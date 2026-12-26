import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";

import { adminDetect, ApiError, saveSpecies } from "../api/client";
import type { Box, Level } from "../api/types";
import { BoxEditor } from "../components/BoxEditor";
import { BackIcon, CloseIcon, PlusIcon } from "../components/icons";
import { PhotoWithBox } from "../components/PhotoWithBox";
import { Alert, Button, Card, LEVEL_NAMES, LevelMark, Spinner } from "../components/ui";
import { getToken, setToken } from "../lib/admin";

const LEVELS: Level[] = [0, 1, 2];
const PER_LEVEL = 3;
const LEVEL_HINT: Record<Level, string> = {
  0: "Bảo quản lạnh ngày 1–2",
  1: "Bảo quản lạnh ngày 3–4",
  2: "Bảo quản lạnh ngày 5–6",
};

interface Sample {
  key: string;
  file: File;
  url: string;
  level: Level;
  box: Box | null;
  state: "detecting" | "ready" | "no-eye" | "bad";
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="grid gap-1.5 text-small font-medium">
      {label}
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-12 rounded-control border-[1.5px] border-navy bg-white px-3 text-body font-normal"
      />
    </label>
  );
}

/** Add a species, or replace its calibration set: names, nine labelled photos, checked eye boxes. */
export function CalibrationPage() {
  const navigate = useNavigate();
  const initial = useLocation().state as { nameVi?: string; nameSci?: string } | null;
  const picker = useRef<HTMLInputElement>(null);
  const pickLevel = useRef<Level>(0);
  const [nameVi, setNameVi] = useState(initial?.nameVi ?? "");
  const [nameSci, setNameSci] = useState(initial?.nameSci ?? "");
  const [samples, setSamples] = useState<Sample[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [existing, setExisting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const token = getToken();
  if (!token) return <Navigate to="/quan-tri" replace />;

  function patch(key: string, change: Partial<Sample>) {
    setSamples((all) => all.map((s) => (s.key === key ? { ...s, ...change } : s)));
  }

  /** A dead token sends the admin back to the login form; other errors stay on this page. */
  function expired(error: unknown): boolean {
    if (!(error instanceof ApiError) || error.status !== 401) return false;
    setToken(null);
    navigate("/quan-tri", { replace: true });
    return true;
  }

  async function add(event: ChangeEvent<HTMLInputElement>) {
    const level = pickLevel.current;
    const room = PER_LEVEL - samples.filter((s) => s.level === level).length;
    const added = [...(event.target.files ?? [])].slice(0, room).map<Sample>((file) => {
      const url = URL.createObjectURL(file);
      return { key: url, url, file, level, box: null, state: "detecting" };
    });
    event.target.value = "";
    setSamples((all) => [...all, ...added]);
    for (const sample of added) {
      try {
        const { box } = await adminDetect(token!, sample.file);
        patch(sample.key, { box, state: box ? "ready" : "no-eye" });
      } catch (error) {
        if (expired(error)) return;
        patch(sample.key, { state: "bad" });
      }
    }
  }

  const missing = LEVELS.filter((level) => samples.filter((s) => s.level === level).length < PER_LEVEL);
  const unchecked = samples.filter((s) => s.state !== "ready").length;

  async function save(replace: boolean) {
    setProblem(null);
    if (!nameVi.trim() || !nameSci.trim()) {
      setProblem("Hãy nhập tên tiếng Việt và tên khoa học của loài.");
      return;
    }
    if (missing.length > 0) {
      setProblem(`Mỗi mức cần đủ ba ảnh. Còn thiếu: ${missing.map((l) => LEVEL_NAMES[l]).join(", ")}.`);
      return;
    }
    if (unchecked > 0) {
      setProblem("Còn ảnh chưa có khung mắt. Hãy khoanh mắt hoặc thay ảnh đó.");
      return;
    }
    setBusy(true);
    try {
      const photos = [...samples].sort((a, b) => a.level - b.level);
      await saveSpecies(token!, nameVi, nameSci, photos.map((s) => ({ ...s, box: s.box! })), replace);
      navigate("/quan-tri", { state: { saved: nameVi.trim() } });
    } catch (error) {
      if (expired(error)) return;
      if (error instanceof ApiError && error.status === 409) setExisting(error.message);
      else setProblem("Chưa lưu được bộ mẫu. Hãy kiểm tra mạng rồi thử lại.");
      setBusy(false);
    }
  }

  const edited = samples.find((s) => s.key === editing);

  return (
    <div className="grid gap-5">
      <header className="flex items-center gap-3">
        <Link
          to="/quan-tri"
          aria-label="Về danh sách loài"
          className="grid size-11 flex-none place-items-center rounded-full border-[1.5px] border-navy"
        >
          <BackIcon />
        </Link>
        <h1 className="font-serif text-title font-bold">Nạp bộ mẫu hiệu chỉnh</h1>
      </header>

      <Card className="grid gap-4 lg:grid-cols-2">
        <Field label="Tên tiếng Việt" value={nameVi} onChange={setNameVi} />
        <Field label="Tên khoa học" value={nameSci} onChange={setNameSci} />
      </Card>

      <p className="text-ink-soft">
        Tải lên chín ảnh mắt của chín con cá khác nhau, mỗi mức độ tươi ba ảnh. Kiểm tra khung mắt
        màu cam trên từng ảnh; bấm vào ảnh để sửa khung.
      </p>

      <div className="grid gap-4 lg:grid-cols-3">
        {LEVELS.map((level) => {
          const group = samples.filter((s) => s.level === level);
          return (
            <Card key={level} className="p-4">
              <h2 className="flex items-center gap-2 font-semibold">
                <LevelMark level={level} /> {LEVEL_NAMES[level]}
                <span className="ml-auto text-small font-normal text-ink-soft">
                  {group.length}/{PER_LEVEL}
                </span>
              </h2>
              <p className="text-small text-ink-soft">{LEVEL_HINT[level]}</p>
              <ul className="mt-3 grid grid-cols-3 items-start gap-2">
                {group.map((s, i) => (
                  <li key={s.key} className="relative">
                    <button
                      type="button"
                      aria-label={`Sửa khung mắt ảnh ${i + 1}, mức ${LEVEL_NAMES[level]}`}
                      disabled={s.state === "detecting" || s.state === "bad"}
                      onClick={() => setEditing(s.key)}
                      className={`block w-full overflow-hidden rounded-control border-[1.5px] ${
                        s.state === "ready" ? "border-navy" : "border-coral-ink"
                      }`}
                    >
                      <PhotoWithBox src={s.url} box={s.box} alt="" thin />
                    </button>
                    <button
                      type="button"
                      aria-label={`Bỏ ảnh ${i + 1}, mức ${LEVEL_NAMES[level]}`}
                      disabled={busy}
                      onClick={() => setSamples((all) => all.filter((x) => x.key !== s.key))}
                      className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full border-[1.5px] border-navy bg-paper"
                    >
                      <CloseIcon width={14} height={14} />
                    </button>
                    {s.state === "detecting" && <Spinner className="mt-1.5 size-5" />}
                    {s.state === "no-eye" && (
                      <p className="mt-1 text-caption font-medium text-coral-ink">Không thấy mắt, bấm để khoanh</p>
                    )}
                    {s.state === "bad" && (
                      <p className="mt-1 text-caption font-medium text-coral-ink">Ảnh lỗi, hãy thay</p>
                    )}
                  </li>
                ))}
                {group.length < PER_LEVEL && (
                  <li>
                    <button
                      type="button"
                      aria-label={`Thêm ảnh mức ${LEVEL_NAMES[level]}`}
                      onClick={() => {
                        pickLevel.current = level;
                        picker.current?.click();
                      }}
                      className="grid aspect-square w-full place-items-center rounded-control border-[1.5px] border-dashed border-navy bg-seaglass-soft"
                    >
                      <PlusIcon />
                    </button>
                  </li>
                )}
              </ul>
            </Card>
          );
        })}
      </div>
      <input ref={picker} type="file" accept="image/*" multiple hidden onChange={add} />

      {problem && <Alert>{problem}</Alert>}
      {existing ? (
        <Card className="grid gap-3 border-coral-ink">
          <p role="alert" className="font-semibold">
            Loài “{existing}” đã có bộ mẫu. Bạn có muốn thay bằng bộ mẫu này không?
          </p>
          <p className="text-small text-ink-soft">
            Bộ mẫu mới được dùng cho các lượt đánh giá sau; kết quả cũ không đổi.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" disabled={busy} onClick={() => setExisting(null)}>
              Không thay
            </Button>
            <Button variant="accent" disabled={busy} onClick={() => save(true)}>
              Thay bộ mẫu
            </Button>
          </div>
        </Card>
      ) : (
        <Button variant="accent" disabled={busy} className="lg:ml-auto lg:max-w-[320px]" onClick={() => save(false)}>
          {busy ? "Đang hiệu chỉnh…" : "Xác nhận và lưu bộ mẫu"}
        </Button>
      )}

      {edited && (
        <BoxEditor
          src={edited.url}
          box={edited.box}
          saveLabel="Dùng khung này"
          onSave={(box) => {
            patch(edited.key, { box, state: "ready" });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
