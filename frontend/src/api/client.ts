import type {
  Box,
  CalibrationImageOut,
  InspectionOut,
  Level,
  SpeciesOut,
  StatsOut,
} from "./types";

/** An HTTP error from the backend, keeping the status so screens can branch on it. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : response.statusText;
    throw new ApiError(response.status, detail);
  }
  return (await response.json()) as T;
}

const JSON_HEADERS = { "content-type": "application/json" };

export function listSpecies(): Promise<SpeciesOut[]> {
  return request<SpeciesOut[]>("/api/species");
}

export function createInspection(speciesId: number): Promise<InspectionOut> {
  return request<InspectionOut>("/api/inspections", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ species_id: speciesId }),
  });
}

/** Upload one photo; the server finds the eye, grades the photo and updates the fish. */
export function uploadImage(inspectionId: number, photo: File): Promise<InspectionOut> {
  const form = new FormData();
  form.append("file", photo);
  return request<InspectionOut>(`/api/inspections/${inspectionId}/images`, {
    method: "POST",
    body: form,
  });
}

/** Replace the eye box of one photo; the server grades that photo again. */
export function setBox(inspectionId: number, seq: number, box: Box): Promise<InspectionOut> {
  return request<InspectionOut>(`/api/inspections/${inspectionId}/images/${seq}/box`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ box }),
  });
}

export function deleteImage(inspectionId: number, seq: number): Promise<InspectionOut> {
  return request<InspectionOut>(`/api/inspections/${inspectionId}/images/${seq}`, {
    method: "DELETE",
  });
}

export function getInspection(inspectionId: number): Promise<InspectionOut> {
  return request<InspectionOut>(`/api/inspections/${inspectionId}`);
}

/** Graded inspections, newest first. `level` keeps only one freshness level. */
export function listInspections(
  limit = 20,
  offset = 0,
  level: Level | null = null,
): Promise<InspectionOut[]> {
  const filter = level === null ? "" : `&label=${level}`;
  return request<InspectionOut[]>(`/api/inspections?limit=${limit}&offset=${offset}${filter}`);
}

/** Dashboard counts; `days` keeps only inspections from the last that many days. */
export function getStats(days: number | null = null): Promise<StatsOut> {
  return request<StatsOut>(days ? `/api/stats?days=${days}` : "/api/stats");
}

export function adminLogin(password: string): Promise<{ token: string }> {
  return request<{ token: string }>("/api/admin/login", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ password }),
  });
}

export function adminDetect(token: string, photo: File): Promise<{ box: Box | null }> {
  const form = new FormData();
  form.append("file", photo);
  return request<{ box: Box | null }>("/api/admin/detect", {
    method: "POST",
    headers: { "x-admin-token": token },
    body: form,
  });
}

export function getCalibration(token: string, speciesId: number): Promise<CalibrationImageOut[]> {
  return request<CalibrationImageOut[]>(`/api/admin/species/${speciesId}/images`, {
    headers: { "x-admin-token": token },
  });
}

export interface CalibrationPhoto {
  file: File;
  level: Level;
  box: Box;
}

/** Save a nine-photo calibration set; answers 409 when the species exists and `replace` is off. */
export function saveSpecies(
  token: string,
  nameVi: string,
  nameSci: string,
  photos: CalibrationPhoto[],
  replace: boolean,
): Promise<SpeciesOut> {
  const form = new FormData();
  form.append("name_vi", nameVi);
  form.append("name_sci", nameSci);
  form.append("labels", JSON.stringify(photos.map((p) => p.level)));
  form.append("boxes", JSON.stringify(photos.map((p) => p.box)));
  form.append("replace", String(replace));
  photos.forEach((p) => form.append("files", p.file));
  return request<SpeciesOut>("/api/admin/species", {
    method: "POST",
    headers: { "x-admin-token": token },
    body: form,
  });
}

/**
 * Run one assistant turn and report its text as it arrives (server-sent events).
 * `kind: "explain"` asks for the explanation of the current result; `"user"` sends `message`.
 */
export async function streamChat(
  inspectionId: number,
  body: { kind: "explain" | "user"; message?: string },
  onText: (chunk: string) => void,
): Promise<void> {
  const response = await fetch(`/api/inspections/${inspectionId}/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) throw new ApiError(response.status, response.statusText);

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const event of events) {
      if (!event.startsWith("data: ")) continue;
      const data = JSON.parse(event.slice(6)) as { text?: string; done?: boolean };
      if (data.done) return;
      if (data.text) onText(data.text);
    }
  }
}
