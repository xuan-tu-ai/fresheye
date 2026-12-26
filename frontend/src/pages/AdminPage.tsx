import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";

import { adminLogin, ApiError, getCalibration, listSpecies } from "../api/client";
import type { CalibrationImageOut, Level, SpeciesOut } from "../api/types";
import { CheckIcon, LockIcon, PlusIcon } from "../components/icons";
import { Alert, Button, Card, Label, LEVEL_NAMES, LevelMark, Spinner } from "../components/ui";
import { getToken, setToken } from "../lib/admin";
import { formatDay } from "../lib/format";

const LEVELS: Level[] = [0, 1, 2];

function LoginForm({ onLogin }: { onLogin: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      setToken((await adminLogin(password)).token);
      onLogin();
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.status === 401
          ? "Mật khẩu không đúng."
          : "Chưa kết nối được máy chủ. Hãy thử lại.",
      );
      setBusy(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-[390px]">
      <form onSubmit={submit} className="grid gap-4">
        <p className="flex items-center gap-2 font-semibold">
          <LockIcon /> Dành cho quản trị viên
        </p>
        <label className="grid gap-1.5 text-small font-medium">
          Mật khẩu
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="min-h-12 rounded-control border-[1.5px] border-navy bg-white px-3 text-body font-normal"
          />
        </label>
        {problem && <Alert>{problem}</Alert>}
        <Button type="submit" disabled={busy}>
          {busy ? "Đang đăng nhập…" : "Đăng nhập"}
        </Button>
      </form>
    </Card>
  );
}

/** One species; opening it loads the nine photos of its calibration set. */
function SpeciesCard({ species, onExpired }: { species: SpeciesOut; onExpired: () => void }) {
  const [images, setImages] = useState<CalibrationImageOut[] | null>(null);

  function load() {
    if (images) return;
    getCalibration(getToken() ?? "", species.id).then(setImages, (error) => {
      if (error instanceof ApiError && error.status === 401) onExpired();
    });
  }

  return (
    <li className="rounded-card border-[1.5px] border-navy bg-paper p-4">
      <div className="flex items-center gap-3">
        <img src={species.cover_url} alt="" className="size-14 flex-none rounded-control object-cover" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="font-semibold">{species.name_vi}</p>
          <p className="text-small italic text-ink-soft">{species.name_sci}</p>
          <p className="mt-0.5 text-small text-ink-soft">
            Bộ mẫu 9 ảnh · {formatDay(species.calibrated_at)}
          </p>
        </div>
      </div>
      <details className="mt-3 border-t border-rule pt-2" onToggle={load}>
        <summary className="min-h-11 cursor-pointer py-2.5 text-small font-semibold">
          Xem bộ mẫu
        </summary>
        {!images && <Spinner className="size-6" />}
        {images && (
          <div className="grid grid-cols-3 gap-3">
            {LEVELS.map((level) => (
              <div key={level}>
                <p className="flex items-center gap-1.5 text-caption font-medium">
                  <LevelMark level={level} /> {LEVEL_NAMES[level]}
                </p>
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  {images
                    .filter((image) => image.label === level)
                    .map((image) => (
                      <img
                        key={image.seq}
                        src={image.image_url}
                        alt={`Ảnh mẫu ${LEVEL_NAMES[level]}`}
                        className="aspect-square w-full rounded object-cover"
                      />
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <Link
          to="/quan-tri/nap-bo-mau"
          state={{ nameVi: species.name_vi, nameSci: species.name_sci }}
          className="mt-2 inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4"
        >
          Thay bộ mẫu
        </Link>
      </details>
    </li>
  );
}

/** Password-protected list of species and their calibration sets. */
export function AdminPage() {
  const saved = (useLocation().state as { saved?: string } | null)?.saved;
  const [open, setOpen] = useState(getToken() !== null);
  const [species, setSpecies] = useState<SpeciesOut[] | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (open) listSpecies().then(setSpecies, () => setOffline(true));
  }, [open]);

  function logout() {
    setToken(null);
    setOpen(false);
  }

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-page-title leading-tight font-bold">Quản trị loài cá</h1>
          <p className="mt-1 text-ink-soft">Mỗi loài cần một bộ mẫu hiệu chỉnh gồm chín ảnh mắt.</p>
        </div>
        {open && (
          <button type="button" onClick={logout} className="min-h-11 text-small font-semibold underline underline-offset-4">
            Đăng xuất
          </button>
        )}
      </header>

      {!open && <LoginForm onLogin={() => setOpen(true)} />}
      {open && (
        <>
          {saved && (
            <p
              role="status"
              className="flex items-center gap-2.5 rounded-control border-[1.5px] border-level-very-fresh bg-seaglass-soft px-3 py-2.5 font-medium text-level-very-fresh"
            >
              <CheckIcon className="flex-none" /> Đã lưu bộ mẫu của {saved}. Người dùng có thể đánh
              giá loài này ngay.
            </p>
          )}
          {offline && <Alert>Chưa kết nối được máy chủ. Hãy kiểm tra mạng rồi mở lại.</Alert>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Label>{species ? `${species.length} loài được hỗ trợ` : "Đang tải…"}</Label>
            <Link
              to="/quan-tri/nap-bo-mau"
              className="flex min-h-11 items-center gap-2 rounded-control border-[1.5px] border-navy bg-coral px-4 font-semibold active:opacity-80"
            >
              <PlusIcon width={20} height={20} /> Thêm loài mới
            </Link>
          </div>
          <ul className="grid items-start gap-3 lg:grid-cols-2">
            {species?.map((s) => <SpeciesCard key={s.id} species={s} onExpired={logout} />)}
          </ul>
        </>
      )}
    </div>
  );
}
