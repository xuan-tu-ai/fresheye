import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { listInspections } from "../api/client";
import type { InspectionOut, Level } from "../api/types";
import { CameraIcon, ChevronIcon, HistoryIcon, OfflineIcon, RetryIcon } from "../components/icons";
import { Button, Chip, Label, LEVEL_NAMES, LevelMark, Spinner, StatePanel } from "../components/ui";
import { formatDay, formatTime } from "../lib/format";

const PAGE_SIZE = 20;

const FILTERS: { level: Level | null; label: string }[] = [
  { level: null, label: "Tất cả" },
  { level: 0, label: LEVEL_NAMES[0] },
  { level: 1, label: LEVEL_NAMES[1] },
  { level: 2, label: LEVEL_NAMES[2] },
];

function HistoryRow({ inspection }: { inspection: InspectionOut }) {
  return (
    <li>
      <Link
        to={`/ket-qua/${inspection.id}`}
        state={{ from: "/lich-su" }}
        className="flex items-center gap-3 rounded-card border-[1.5px] border-navy bg-paper p-3 active:opacity-80"
      >
        <img
          src={inspection.images[0].image_url}
          alt=""
          className="size-14 flex-none rounded-control border border-rule object-cover"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-serif text-row-title leading-tight font-bold">
            <LevelMark level={inspection.label} />
            {LEVEL_NAMES[inspection.label!]}
          </span>
          <span className="mt-1 block text-small text-ink-soft">
            {inspection.species_vi} · {inspection.images.length} ảnh ·{" "}
            {formatTime(inspection.created_at)}
          </span>
        </span>
        <ChevronIcon className="flex-none" />
      </Link>
    </li>
  );
}

/** Splits a newest-first list into runs that share a calendar day. */
function groupByDay(inspections: InspectionOut[]): [string, InspectionOut[]][] {
  const groups: [string, InspectionOut[]][] = [];
  for (const inspection of inspections) {
    const day = formatDay(inspection.created_at);
    const last = groups[groups.length - 1];
    if (last && last[0] === day) last[1].push(inspection);
    else groups.push([day, [inspection]]);
  }
  return groups;
}

/** "Lịch sử" tab: past inspections by day, filtered by level; a row reopens that inspection. */
export function HistoryPage() {
  const [filter, setFilter] = useState<Level | null>(null);
  const [items, setItems] = useState<InspectionOut[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setItems(null);
    setFailed(false);
    listInspections(PAGE_SIZE, 0, filter).then(
      (page) => {
        if (!current) return;
        setItems(page);
        setOffset(page.length);
        setHasMore(page.length === PAGE_SIZE);
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [filter, attempt]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const page = await listInspections(PAGE_SIZE, offset, filter);
      setItems((all) => [...(all ?? []), ...page]);
      setOffset(offset + page.length);
      setHasMore(page.length === PAGE_SIZE);
    } catch {
      setFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }

  const shown = items ?? [];

  return (
    <div className="grid gap-5">
      <header>
        <h1 className="font-serif text-page-title leading-tight font-bold">Lịch sử</h1>
        <p className="mt-1 text-ink-soft">Các lượt đánh giá đã thực hiện.</p>
      </header>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc theo mức độ tươi">
        {FILTERS.map((option) => (
          <Chip
            key={option.label}
            active={filter === option.level}
            className="min-h-11"
            onClick={() => setFilter(option.level)}
          >
            {option.label}
          </Chip>
        ))}
      </div>

      {failed && (
        <StatePanel
          icon={<OfflineIcon />}
          title="Chưa kết nối được"
          action={
            <Button icon={<RetryIcon />} onClick={() => setAttempt((n) => n + 1)}>
              Thử lại
            </Button>
          }
        >
          FreshEye chưa tải được lịch sử. Hãy kiểm tra mạng rồi thử lại.
        </StatePanel>
      )}

      {!failed && items === null && (
        <StatePanel icon={<Spinner className="size-8" />} title="Đang tải lịch sử">
          Bạn chờ một chút nhé.
        </StatePanel>
      )}

      {!failed && items !== null && shown.length === 0 && !hasMore && (
        <StatePanel
          icon={<HistoryIcon />}
          title={filter !== null ? "Không có lượt nào" : "Chưa có lượt đánh giá nào"}
          action={
            filter === null && (
              <Link
                to="/"
                className="flex min-h-[52px] items-center justify-center gap-2.5 rounded-control border-[1.5px] border-navy bg-navy px-4 font-semibold text-white active:opacity-80"
              >
                <CameraIcon />
                Đánh giá con cá đầu tiên
              </Link>
            )
          }
        >
          {filter !== null
            ? "Chưa có lượt đánh giá nào ở mức này."
            : "Sau khi bạn đánh giá, kết quả sẽ được lưu ở đây."}
        </StatePanel>
      )}

      {!failed &&
        groupByDay(shown).map(([day, group]) => (
          <section key={day}>
            <div className="flex items-baseline justify-between border-b border-rule pb-2">
              <Label>{day}</Label>
              <span className="text-small text-ink-soft">{group.length} lượt</span>
            </div>
            <ul className="mt-3 grid gap-2.5 lg:grid-cols-2">
              {group.map((inspection) => (
                <HistoryRow key={inspection.id} inspection={inspection} />
              ))}
            </ul>
          </section>
        ))}

      {!failed && hasMore && (
        <Button variant="secondary" disabled={loadingMore} onClick={loadMore}>
          {loadingMore ? "Đang tải…" : "Xem thêm"}
        </Button>
      )}
    </div>
  );
}
