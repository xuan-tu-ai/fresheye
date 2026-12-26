// Shapes returned by the FastAPI backend; mirrors backend/app/schemas.py.

/** Ordinal freshness level: 0 = Rất tươi, 1 = Tươi, 2 = Không tươi. */
export type Level = 0 | 1 | 2;

/** Eye box as fractions of the photo: left, top, right, bottom. */
export type Box = [number, number, number, number];

export interface SpeciesOut {
  id: number;
  name_vi: string;
  name_sci: string;
  calibrated_at: string;
  cover_url: string;
}

export interface CalibrationImageOut {
  seq: number;
  label: Level;
  box: Box;
  image_url: string;
}

export interface ImageOut {
  seq: number;
  image_url: string;
  /** Null while no eye has been found in the photo. */
  box: Box | null;
  box_source: "auto" | "manual" | "none";
  label: Level | null;
  /** Place on the freshness scale: below 0 Rất tươi, 0 to 1 Tươi, above 1 Không tươi. */
  position: number | null;
}

export interface MessageOut {
  id: number;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_name: string | null;
  created_at: string;
}

export interface InspectionOut {
  id: number;
  created_at: string;
  species_id: number;
  species_vi: string;
  species_sci: string;
  /** Level of the fish: median of its graded photos; null when none is graded. */
  label: Level | null;
  images: ImageOut[];
  messages: MessageOut[];
}

export interface StatsOut {
  total: number;
  by_label: Record<string, number>;
  by_species: Record<string, number>;
  by_day: Record<string, number>;
  avg_images: number;
}
