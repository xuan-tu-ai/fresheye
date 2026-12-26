import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { listSpecies } from "../api/client";
import type { SpeciesOut } from "../api/types";
import { EyeIllustration } from "../components/EyeIllustration";
import { ChevronIcon, LockIcon } from "../components/icons";
import { Alert, Label, Logo, Spinner } from "../components/ui";

const ROW = "flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left active:bg-seaglass-soft";

/** Start screen of the "Đánh giá" tab: choose the species, since each one has its own calibration set. */
export function InspectPage() {
  const [species, setSpecies] = useState<SpeciesOut[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [other, setOther] = useState(false);

  useEffect(() => {
    listSpecies().then(setSpecies, () => setOffline(true));
  }, []);

  return (
    <div className="grid gap-5">
      <header className="flex items-center justify-between">
        <Logo />
        <Link
          to="/quan-tri"
          className="flex min-h-11 items-center gap-1.5 text-small font-semibold text-ink-soft"
        >
          <LockIcon width={18} height={18} />
          Quản trị
        </Link>
      </header>

      <section className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-serif text-[2.125rem] leading-[1.1] font-bold">Cá có tươi không?</h1>
          <p className="mt-2 text-ink-soft">Chọn loài cá, rồi chụp cận cảnh mắt cá.</p>
        </div>
        <EyeIllustration />
      </section>

      <section>
        <Label>Chọn loài cá</Label>
        {offline && (
          <Alert className="mt-3">Chưa kết nối được máy chủ. Hãy kiểm tra mạng rồi mở lại.</Alert>
        )}
        {!species && !offline && (
          <p role="status" className="mt-4 flex items-center gap-3 text-ink-soft">
            <Spinner className="size-6" /> Đang tải danh sách loài…
          </p>
        )}
        {species && (
          <ul className="mt-3 divide-y divide-rule overflow-hidden rounded-card border-[1.5px] border-navy bg-paper">
            {species.map((s) => (
              <li key={s.id}>
                <Link to={`/chup/${s.id}`} className={ROW}>
                  <img
                    src={s.cover_url}
                    alt=""
                    className="size-12 flex-none rounded-control border border-rule object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-tight">{s.name_vi}</span>
                    <span className="block text-small italic text-ink-soft">{s.name_sci}</span>
                  </span>
                  <ChevronIcon className="flex-none" />
                </Link>
              </li>
            ))}
            <li>
              <button type="button" aria-expanded={other} onClick={() => setOther(!other)} className={ROW}>
                <span className="grid size-12 flex-none place-items-center rounded-control border-[1.5px] border-dashed border-navy text-title font-semibold">
                  ?
                </span>
                <span className="flex-1 font-semibold">Loài khác</span>
              </button>
              {other && (
                <Alert className="mx-3 mb-3">
                  Loài này chưa có bộ mẫu hiệu chỉnh nên FreshEye chưa thể đánh giá.
                </Alert>
              )}
            </li>
          </ul>
        )}
      </section>
    </div>
  );
}
