import type { Box } from "../api/types";

/** A whole photo with its eye box drawn on top; both scale together. */
export function PhotoWithBox({
  src,
  box,
  alt,
  thin = false,
}: {
  src: string;
  box: Box | null;
  alt: string;
  /** For thumbnails, where the full line would hide the eye. */
  thin?: boolean;
}) {
  return (
    <span className="relative block">
      <img src={src} alt={alt} className="block w-full" />
      {box && (
        <span
          aria-hidden="true"
          className={`absolute rounded-sm border-coral ${
            thin ? "border-[1.5px]" : "border-[3px] shadow-[0_0_0_1.5px_#fff]"
          }`}
          style={{
            left: `${box[0] * 100}%`,
            top: `${box[1] * 100}%`,
            width: `${(box[2] - box[0]) * 100}%`,
            height: `${(box[3] - box[1]) * 100}%`,
          }}
        />
      )}
    </span>
  );
}
