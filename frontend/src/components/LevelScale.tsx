import type { ImageOut, Level } from "../api/types";
import { LEVEL_NAMES } from "./ui";

const LEVELS: Level[] = [0, 1, 2];
const ZONE: Record<Level, string> = {
  0: "bg-level-very-fresh",
  1: "bg-level-fresh",
  2: "bg-level-not-fresh",
};

/** Left offset in percent; the drawn scale spans -1 to 2, so each level takes a third. */
function place(position: number): number {
  return Math.min(98, Math.max(2, ((position + 1) / 3) * 100));
}

/** Freshness scale of the species with one numbered mark per graded photo. */
export function LevelScale({ images }: { images: ImageOut[] }) {
  const graded = images
    .map((image, index) => ({ ...image, number: index + 1 }))
    .filter((image) => image.position !== null)
    .sort((a, b) => a.position! - b.position!);
  // Marks closer than a mark's width go up one row so that no number is hidden.
  const lastInRow: number[] = [];
  const marks = graded.map((image) => {
    const left = place(image.position!);
    let row = lastInRow.findIndex((last) => left - last >= 8);
    if (row === -1) row = lastInRow.length;
    lastInRow[row] = left;
    return { number: image.number, left, row };
  });

  return (
    <div role="img" aria-label={graded.map((g) => `Ảnh ${g.number}: ${LEVEL_NAMES[g.label!]}`).join(", ")}>
      <div className="relative" style={{ height: `${lastInRow.length * 26 + 4}px` }}>
        {marks.map((mark) => (
          <span
            key={mark.number}
            className="absolute grid size-6 -translate-x-1/2 place-items-center rounded-full bg-navy text-caption font-semibold text-white"
            style={{ left: `${mark.left}%`, bottom: `${mark.row * 26 + 4}px` }}
          >
            {mark.number}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-0.5">
        {LEVELS.map((level) => (
          <span key={level} className={`h-2.5 ${ZONE[level]} first:rounded-l-full last:rounded-r-full`} />
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-3 text-center text-caption text-ink-soft">
        {LEVELS.map((level) => (
          <span key={level}>{LEVEL_NAMES[level]}</span>
        ))}
      </div>
    </div>
  );
}
