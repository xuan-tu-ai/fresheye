import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import { ApiError, deleteImage, getInspection, setBox, streamChat } from "../api/client";
import type { Box, ImageOut, InspectionOut, Level } from "../api/types";
import { AssistantBubble } from "../components/AssistantBubble";
import { AssistantText } from "../components/AssistantText";
import { BoxEditor } from "../components/BoxEditor";
import {
  AlertIcon,
  BackIcon,
  CameraIcon,
  ChevronIcon,
  FrameIcon,
  OfflineIcon,
  RetryIcon,
} from "../components/icons";
import { LevelScale } from "../components/LevelScale";
import { PhotoWithBox } from "../components/PhotoWithBox";
import {
  Alert,
  Button,
  Card,
  Label,
  LEVEL_NAMES,
  LevelMark,
  Spinner,
  StatePanel,
  Tag,
} from "../components/ui";
import { storedExplanation } from "../lib/conversation";
import type { MorePhotos } from "./CapturePage";

const RECOMMENDED_PHOTOS = 5;

function morePhotos(inspection: InspectionOut): MorePhotos {
  return { inspectionId: inspection.id, count: inspection.images.length };
}

interface PhotosProps {
  images: ImageOut[];
  onEdit: (image: ImageOut) => void;
  onRemove: (image: ImageOut) => void;
}

/** The photos with their eye boxes; a photo without an eye asks for a hand-drawn box or removal. */
function Photos({ images, onEdit, onRemove }: PhotosProps) {
  const [picked, setPicked] = useState(0);
  const missing = images.findIndex((image) => image.label === null);
  const index = Math.min(missing === -1 ? picked : missing, images.length - 1);
  const image = images[index];

  return (
    <section className="grid gap-3">
      <div className="overflow-hidden rounded-card border-[1.5px] border-navy bg-navy">
        <PhotoWithBox src={image.image_url} box={image.box} alt={`Ảnh ${index + 1} của con cá`} />
      </div>
      <ul className="grid grid-cols-5 gap-2">
        {images.map((item, i) => (
          <li key={item.seq}>
            <button
              type="button"
              aria-label={`Xem ảnh ${i + 1}`}
              aria-pressed={i === index}
              onClick={() => setPicked(i)}
              className={`relative block aspect-square w-full overflow-hidden rounded-control border-[1.5px] border-navy ${
                i === index ? "outline-3 outline-offset-2 outline-coral-ink" : ""
              }`}
            >
              <img src={item.image_url} alt="" className="size-full object-cover" />
              <span className="absolute left-1 top-1 grid size-5 place-items-center rounded-full bg-navy text-caption font-semibold text-white">
                {i + 1}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {image.label === null ? (
        <>
          <Alert>
            Không tìm thấy mắt cá trong ảnh {index + 1}. Hãy tự khoanh vùng mắt, hoặc bỏ ảnh này và
            chụp lại.
          </Alert>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => onRemove(image)}>
              Bỏ ảnh này
            </Button>
            <Button icon={<FrameIcon />} onClick={() => onEdit(image)}>
              Khoanh mắt
            </Button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-semibold">
            <LevelMark level={image.label} />
            Ảnh {index + 1}: {LEVEL_NAMES[image.label]}
          </p>
          <button
            type="button"
            onClick={() => onEdit(image)}
            className="flex min-h-11 items-center gap-1.5 text-small font-semibold underline underline-offset-4"
          >
            <FrameIcon width={18} height={18} />
            {image.box_source === "manual" ? "Khung chỉnh tay" : "Sửa khung mắt"}
          </button>
        </div>
      )}
    </section>
  );
}

function VerdictCard({ inspection, level }: { inspection: InspectionOut; level: Level }) {
  const graded = inspection.images.filter((image) => image.label !== null).length;
  return (
    <Card>
      <Label>Mức độ tươi của con cá</Label>
      <p className="mt-2 flex items-center gap-3 font-serif text-[2.75rem] leading-tight font-bold">
        <LevelMark level={level} className="size-5 border-[3px]" />
        {LEVEL_NAMES[level]}
      </p>
      <p className="mt-1 border-b border-rule pb-4 text-ink-soft">
        {inspection.species_vi} · {graded > 1 ? `trung vị của ${graded} ảnh` : "một ảnh"}
      </p>
      <p className="mb-2 mt-4 text-small font-medium text-ink-soft">
        Vị trí từng ảnh trên thang độ tươi
      </p>
      <LevelScale images={inspection.images} />
      {graded < RECOMMENDED_PHOTOS && (
        <div className="mt-4 rounded-control bg-seaglass-soft px-3 pt-2.5 text-small">
          Kết quả ổn định hơn khi chụp đủ {RECOMMENDED_PHOTOS} ảnh của cùng một con cá.
          {inspection.images.length < RECOMMENDED_PHOTOS && (
            <Link
              to={`/chup/${inspection.species_id}`}
              state={morePhotos(inspection)}
              className="flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              Chụp thêm ảnh
            </Link>
          )}
        </div>
      )}
    </Card>
  );
}

/** Starter questions under the explanation; tapping one opens the conversation with it. */
const FOLLOW_UPS = ["Vì sao có kết quả này?", "Nên bảo quản cá thế nào?"];

/** The assistant's explanation: stored text if the inspection already has one, else streamed now. */
function ExplanationCard({ inspection }: { inspection: InspectionOut }) {
  const stored = storedExplanation(inspection.messages);
  const [text, setText] = useState(stored ?? "");
  const [failed, setFailed] = useState(false);
  const requested = useRef(false);

  function ask() {
    setText("");
    setFailed(false);
    streamChat(inspection.id, { kind: "explain" }, (chunk) => setText((t) => t + chunk)).catch(() =>
      setFailed(true),
    );
  }

  useEffect(() => {
    // The ref keeps React's development double-run from asking the assistant twice.
    if (stored || requested.current) return;
    requested.current = true;
    ask();
  }, [inspection.id, stored]);

  return (
    <Card className="border-l-[6px] border-l-coral">
      <Label>Trợ lý FreshEye</Label>
      {failed && !text ? (
        <div className="mt-2 grid gap-3">
          <p>Trợ lý chưa trả lời được. Kết quả ở trên vẫn dùng được.</p>
          <Button variant="secondary" icon={<RetryIcon />} onClick={ask}>
            Hỏi lại trợ lý
          </Button>
        </div>
      ) : (
        <div className="mt-2" aria-live="polite">
          {text ? (
            <AssistantText text={text} />
          ) : (
            <p className="animate-pulse text-ink-soft">Trợ lý đang viết…</p>
          )}
        </div>
      )}
      <div className="mt-4 border-t border-rule pt-4">
        <p className="text-small font-medium text-ink-soft">Bạn có thể hỏi thêm:</p>
        <ul className="mt-2 grid gap-2">
          {FOLLOW_UPS.map((question) => (
            <li key={question}>
              <Link
                to={`/tro-ly/${inspection.id}`}
                state={{ question }}
                className="flex min-h-12 items-center justify-between gap-2 rounded-control border-[1.5px] border-navy bg-seaglass/60 px-3 font-medium active:opacity-80"
              >
                {question}
                <ChevronIcon className="flex-none" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

/** Result of one inspection: photos with eye boxes, the level of the fish, and the assistant. */
export function ResultPage() {
  const id = Number(useParams().id);
  // Set by the history list so the back button returns there.
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [inspection, setInspection] = useState<InspectionOut | null>(null);
  const [problem, setProblem] = useState<"missing" | "offline" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<ImageOut | null>(null);
  const [busy, setBusy] = useState(false);
  const [editProblem, setEditProblem] = useState<string | null>(null);

  useEffect(() => {
    setProblem(null);
    getInspection(id).then(setInspection, (error) =>
      setProblem(error instanceof ApiError && error.status === 404 ? "missing" : "offline"),
    );
  }, [id, attempt]);

  async function saveBox(box: Box) {
    setBusy(true);
    setEditProblem(null);
    try {
      setInspection(await setBox(id, editing!.seq, box));
      setEditing(null);
    } catch {
      setEditProblem("Chưa lưu được khung mắt. Hãy kiểm tra mạng rồi thử lại.");
    } finally {
      setBusy(false);
    }
  }

  function removePhoto(image: ImageOut) {
    deleteImage(id, image.seq).then(setInspection, () => setProblem("offline"));
  }

  const pending = inspection?.images.some((image) => image.label === null) ?? false;

  return (
    <div className="grid gap-5">
      <header className="grid grid-cols-[44px_1fr_auto] items-center gap-2">
        <Link
          to={from ?? "/"}
          aria-label={from ? "Quay lại lịch sử" : "Về màn chọn loài"}
          className="grid size-11 place-items-center rounded-full border-[1.5px] border-navy"
        >
          <BackIcon />
        </Link>
        <h1 className="text-center font-serif text-title font-bold">Kết quả đánh giá</h1>
        <span className="flex min-w-11 justify-end">
          {inspection && <Tag>{inspection.images.length} ảnh</Tag>}
        </span>
      </header>

      {!inspection && !problem && (
        <StatePanel icon={<Spinner className="size-8" />} title="Đang tải kết quả">
          Bạn chờ một chút nhé.
        </StatePanel>
      )}
      {!inspection && problem === "offline" && (
        <StatePanel
          icon={<OfflineIcon />}
          title="Chưa kết nối được"
          action={
            <Button icon={<RetryIcon />} onClick={() => setAttempt((n) => n + 1)}>
              Thử lại
            </Button>
          }
        >
          FreshEye chưa tải được kết quả. Hãy kiểm tra mạng rồi thử lại.
        </StatePanel>
      )}
      {!inspection && problem === "missing" && (
        <StatePanel
          icon={<AlertIcon />}
          title="Không tìm thấy lượt này"
          action={
            <Link
              to="/"
              className="flex min-h-[52px] items-center justify-center gap-2.5 rounded-control border-[1.5px] border-navy bg-navy px-4 font-semibold text-white active:opacity-80"
            >
              <CameraIcon />
              Về màn chọn loài
            </Link>
          }
        >
          Lượt đánh giá này không còn trong lịch sử.
        </StatePanel>
      )}

      {inspection && inspection.images.length > 0 && (
        <Photos images={inspection.images} onEdit={setEditing} onRemove={removePhoto} />
      )}
      {inspection && inspection.label !== null && (
        <>
          <VerdictCard inspection={inspection} level={inspection.label} />
          {/* The explanation waits until every photo is graded, so it never describes a partial result. */}
          {!pending && (
            <ExplanationCard
              key={inspection.images.map((image) => `${image.seq}:${image.position}`).join()}
              inspection={inspection}
            />
          )}
          <Link
            to="/"
            className="flex min-h-[52px] items-center justify-center gap-2.5 rounded-control border-[1.5px] border-navy bg-navy px-4 font-semibold text-white active:opacity-80"
          >
            <CameraIcon />
            Đánh giá con cá khác
          </Link>
          <AssistantBubble inspectionId={inspection.id} />
        </>
      )}
      {inspection && inspection.images.length === 0 && (
        <StatePanel
          icon={<CameraIcon />}
          title="Chưa có ảnh nào"
          action={
            <Link
              to={`/chup/${inspection.species_id}`}
              state={morePhotos(inspection)}
              className="flex min-h-[52px] items-center justify-center rounded-control border-[1.5px] border-navy bg-navy px-4 font-semibold text-white active:opacity-80"
            >
              Chụp lại
            </Link>
          }
        >
          Hãy chụp lại ảnh cận cảnh mắt của con cá.
        </StatePanel>
      )}

      {editing && (
        <BoxEditor
          src={editing.image_url}
          box={editing.box}
          busy={busy}
          problem={editProblem}
          saveLabel="Lưu và đánh giá lại"
          onSave={saveBox}
          onClose={() => {
            setEditing(null);
            setEditProblem(null);
          }}
        />
      )}
    </div>
  );
}
