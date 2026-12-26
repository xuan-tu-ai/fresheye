import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import { ApiError, createInspection, listSpecies, uploadImage } from "../api/client";
import type { SpeciesOut } from "../api/types";
import { ArrowRightIcon, BackIcon, CameraIcon, CloseIcon, ImageIcon } from "../components/icons";
import { Alert, Button, Card, Label, Tag } from "../components/ui";

const MAX_PHOTOS = 5;

const TIPS = [
  "Chụp cận cảnh, mắt cá chiếm phần lớn khung hình.",
  "Chụp nơi đủ sáng, tránh bóng đổ và phản chiếu.",
  "Nên chụp đủ năm ảnh của cùng một con cá.",
];

interface Photo {
  file: File;
  url: string;
}

/** Set when the result screen sends the user back to add photos to the same fish. */
export interface MorePhotos {
  inspectionId: number;
  count: number;
}

/** Step two: collect one to five eye photos of one fish, then send them for grading. */
export function CapturePage() {
  const speciesId = Number(useParams().speciesId);
  const navigate = useNavigate();
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  // Kept across retries so a failed upload does not open a second inspection.
  const more = useLocation().state as MorePhotos | null;
  const inspectionId = useRef<number | null>(more?.inspectionId ?? null);
  const [species, setSpecies] = useState<SpeciesOut | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [sent, setSent] = useState(more?.count ?? 0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    listSpecies().then(
      (all) => {
        const found = all.find((s) => s.id === speciesId);
        if (found) setSpecies(found);
        else navigate("/", { replace: true });
      },
      () => setProblem("Chưa kết nối được máy chủ. Hãy kiểm tra mạng."),
    );
  }, [speciesId, navigate]);

  function add(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    const room = MAX_PHOTOS - sent - photos.length;
    setProblem(files.length > room ? `Mỗi con cá chỉ dùng tối đa ${MAX_PHOTOS} ảnh.` : null);
    const added = files.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPhotos((all) => [...all, ...added]);
  }

  function remove(photo: Photo) {
    URL.revokeObjectURL(photo.url);
    setPhotos((all) => all.filter((p) => p !== photo));
  }

  async function grade() {
    setBusy(true);
    setProblem(null);
    let done = sent;
    try {
      inspectionId.current ??= (await createInspection(speciesId)).id;
      for (const photo of photos) {
        await uploadImage(inspectionId.current, photo.file);
        remove(photo);
        setSent((done += 1));
      }
      navigate(`/ket-qua/${inspectionId.current}`, { replace: true });
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.status === 422
          ? "Ảnh đầu tiên bên dưới không mở được. Hãy bỏ ảnh đó rồi bấm Đánh giá lại."
          : "Chưa gửi được ảnh. Hãy kiểm tra mạng rồi bấm Đánh giá lại.",
      );
      setBusy(false);
    }
  }

  const total = sent + photos.length;
  const full = total >= MAX_PHOTOS;

  return (
    <div className="grid gap-5">
      <header className="grid grid-cols-[44px_1fr_auto] items-center gap-2">
        <Link
          to="/"
          aria-label="Chọn loài khác"
          className="grid size-11 place-items-center rounded-full border-[1.5px] border-navy"
        >
          <BackIcon />
        </Link>
        <h1 className="text-center font-serif text-title font-bold">Chụp mắt cá</h1>
        <Tag>
          {total}/{MAX_PHOTOS}
        </Tag>
      </header>

      {species && (
        <div className="flex items-center gap-3 rounded-card border-[1.5px] border-navy bg-paper p-3">
          <img src={species.cover_url} alt="" className="size-12 rounded-control object-cover" />
          <p className="leading-tight">
            <span className="block font-semibold">{species.name_vi}</span>
            <span className="text-small italic text-ink-soft">{species.name_sci}</span>
          </p>
        </div>
      )}

      <Card>
        <Label>Hướng dẫn chụp</Label>
        <ol className="mt-3 grid gap-2.5">
          {TIPS.map((tip, index) => (
            <li key={tip} className="grid grid-cols-[auto_1fr] gap-3">
              <span
                aria-hidden="true"
                className="grid size-6 place-items-center rounded-full border-[1.5px] border-navy text-caption font-semibold"
              >
                {index + 1}
              </span>
              {tip}
            </li>
          ))}
        </ol>
      </Card>

      <section>
        <Label>Ảnh của con cá này</Label>
        <ul className="mt-3 grid grid-cols-5 gap-2">
          {photos.map((photo, index) => (
            <li key={photo.url} className="relative aspect-square">
              <img
                src={photo.url}
                alt={`Ảnh ${sent + index + 1}`}
                className="size-full rounded-control border-[1.5px] border-navy object-cover"
              />
              {!busy && (
                <button
                  type="button"
                  aria-label={`Bỏ ảnh ${sent + index + 1}`}
                  onClick={() => remove(photo)}
                  className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full border-[1.5px] border-navy bg-paper"
                >
                  <CloseIcon width={14} height={14} />
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: MAX_PHOTOS - total }, (_, i) => (
            <li
              key={i}
              aria-hidden="true"
              className="aspect-square rounded-control border-[1.5px] border-dashed border-ink-muted"
            />
          ))}
        </ul>
      </section>

      <section className="grid gap-3">
        {problem && <Alert>{problem}</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" icon={<CameraIcon />} disabled={busy || full} onClick={() => camera.current?.click()}>
            Chụp ảnh
          </Button>
          <Button variant="secondary" icon={<ImageIcon />} disabled={busy || full} onClick={() => library.current?.click()}>
            Thư viện
          </Button>
        </div>
        <Button variant="accent" disabled={busy || !species || photos.length === 0} onClick={grade}>
          {busy ? (
            <span role="status">
              Đang đánh giá ảnh {Math.min(sent + 1, total)}/{total}…
            </span>
          ) : (
            <>
              Đánh giá
              <ArrowRightIcon />
            </>
          )}
        </Button>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={add} />
        <input ref={library} type="file" accept="image/*" multiple hidden onChange={add} />
      </section>
    </div>
  );
}
