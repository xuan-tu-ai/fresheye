import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

import type { Box } from "../api/types";
import { CloseIcon } from "./icons";
import { Alert, Button } from "./ui";

/** Smallest allowed box side, as a fraction of the photo. */
const MIN_SIDE = 0.05;
const DEFAULT_BOX: Box = [0.3, 0.3, 0.7, 0.7];
const STEP = 0.01;

/** Which edges a drag moves: [left, top, right, bottom]. */
type Edges = [boolean, boolean, boolean, boolean];
const WHOLE: Edges = [true, true, true, true];
const CORNERS: { edges: Edges; label: string; place: string }[] = [
  { edges: [true, true, false, false], label: "Góc trên trái", place: "left-0 top-0 cursor-nwse-resize" },
  { edges: [false, true, true, false], label: "Góc trên phải", place: "left-full top-0 cursor-nesw-resize" },
  { edges: [true, false, false, true], label: "Góc dưới trái", place: "left-0 top-full cursor-nesw-resize" },
  { edges: [false, false, true, true], label: "Góc dưới phải", place: "left-full top-full cursor-nwse-resize" },
];

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** The box after moving the chosen edges by (dx, dy), kept inside the photo. */
function moved(box: Box, edges: Edges, dx: number, dy: number): Box {
  if (edges.every(Boolean)) {
    const x = clamp(dx, -box[0], 1 - box[2]);
    const y = clamp(dy, -box[1], 1 - box[3]);
    return [box[0] + x, box[1] + y, box[2] + x, box[3] + y];
  }
  return [
    edges[0] ? clamp(box[0] + dx, 0, box[2] - MIN_SIDE) : box[0],
    edges[1] ? clamp(box[1] + dy, 0, box[3] - MIN_SIDE) : box[1],
    edges[2] ? clamp(box[2] + dx, box[0] + MIN_SIDE, 1) : box[2],
    edges[3] ? clamp(box[3] + dy, box[1] + MIN_SIDE, 1) : box[3],
  ];
}

interface BoxEditorProps {
  src: string;
  box: Box | null;
  busy?: boolean;
  problem?: string | null;
  saveLabel: string;
  onSave: (box: Box) => void;
  onClose: () => void;
}

/** Full-screen dialog to draw the eye box by hand: drag the box, or one of its corners. */
export function BoxEditor({ src, box: initial, busy, problem, saveLabel, onSave, onClose }: BoxEditorProps) {
  const [box, setBox] = useState<Box>(initial ?? DEFAULT_BOX);
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ edges: Edges; x: number; y: number; from: Box } | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function start(event: PointerEvent, edges: Edges) {
    event.preventDefault();
    event.stopPropagation();
    frame.current?.setPointerCapture(event.pointerId);
    drag.current = { edges, x: event.clientX, y: event.clientY, from: box };
  }

  function move(event: PointerEvent) {
    const d = drag.current;
    const area = frame.current?.getBoundingClientRect();
    if (!d || !area) return;
    setBox(moved(d.from, d.edges, (event.clientX - d.x) / area.width, (event.clientY - d.y) / area.height));
  }

  function nudge(event: KeyboardEvent, edges: Edges) {
    const by = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    setBox(moved(box, edges, by[0], by[1]));
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="box-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto h-dvh max-h-none w-full max-w-[390px] bg-seaglass text-navy backdrop:bg-navy/70"
    >
      <div className="flex h-full flex-col">
        <header className="grid grid-cols-[44px_1fr_44px] items-center gap-2 px-4 py-3">
          <button
            type="button"
            aria-label="Đóng"
            disabled={busy}
            onClick={onClose}
            className="grid size-11 place-items-center rounded-full border-[1.5px] border-navy disabled:opacity-40"
          >
            <CloseIcon />
          </button>
          <h2 id="box-editor-title" className="text-center font-serif text-title font-bold">
            Khoanh mắt cá
          </h2>
        </header>

        <div className="grid min-h-0 flex-1 place-items-center bg-navy p-5">
          <div
            ref={frame}
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            className="relative touch-none select-none"
          >
            <img src={src} alt="Ảnh cần khoanh mắt cá" draggable={false} className="block max-h-[62dvh] max-w-full" />
            <div
              role="group"
              tabIndex={0}
              aria-label="Khung mắt cá. Dùng phím mũi tên để di chuyển."
              onPointerDown={(event) => start(event, WHOLE)}
              onKeyDown={(event) => nudge(event, WHOLE)}
              className="absolute cursor-move border-[3px] border-coral shadow-[0_0_0_1.5px_#fff]"
              style={{
                left: `${box[0] * 100}%`,
                top: `${box[1] * 100}%`,
                width: `${(box[2] - box[0]) * 100}%`,
                height: `${(box[3] - box[1]) * 100}%`,
              }}
            >
              {CORNERS.map((corner) => (
                <button
                  key={corner.label}
                  type="button"
                  aria-label={`${corner.label}. Dùng phím mũi tên để chỉnh.`}
                  onPointerDown={(event) => start(event, corner.edges)}
                  onKeyDown={(event) => nudge(event, corner.edges)}
                  className={`absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center ${corner.place}`}
                >
                  <span className="size-4 rounded-full border-2 border-white bg-coral" />
                </button>
              ))}
            </div>
          </div>
        </div>

        <section className="grid gap-3 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3">
          {problem ? (
            <Alert>{problem}</Alert>
          ) : (
            <p className="text-center text-ink-soft">Kéo khung hoặc bốn góc để khung ôm sát mắt cá.</p>
          )}
          <Button variant="accent" disabled={busy} onClick={() => onSave(box)}>
            {busy ? "Đang xử lý…" : saveLabel}
          </Button>
        </section>
      </div>
    </dialog>
  );
}
