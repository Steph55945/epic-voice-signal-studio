import { useEffect, useRef, useState } from "react";
import { uploadFaceImage } from "@/lib/face-storage";
import { DEFAULT_TRANSFORMATION_SETTINGS, validateFaceDimensions, validateFaceFile, type FaceAsset, type DetectedFace, type TransformationSettings } from "@/lib/face-transformation";

export function useFaceWorkspace(options: { onSettingsChange?: (settings: TransformationSettings) => void } = {}) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [faces, setFaces] = useState<FaceAsset[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [target, setTarget] = useState<DetectedFace | undefined>();
  const [settings, setSettings] = useState<TransformationSettings>({ ...DEFAULT_TRANSFORMATION_SETTINGS });
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const urls = useRef(new Set<string>());
  const mounted = useRef(true);
  const uploadingRef = useRef(false);
  const selected = faces.find((face) => face.id === selectedId);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; urls.current.forEach((url) => URL.revokeObjectURL(url)); urls.current.clear(); };
  }, []);

  function invalidate() { setError(null); }
  async function upload(files: File[]) {
    if (uploadingRef.current || !files.length) return;
    uploadingRef.current = true;
    setUploading(true); setError(null); setUploadMessage("");
    const added: FaceAsset[] = [];
    const failures: string[] = [];
    try {
      for (const file of files) {
        const invalid = validateFaceFile(file);
        if (invalid) { failures.push(`${file.name}: ${invalid}`); continue; }
        const url = URL.createObjectURL(file);
        urls.current.add(url);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const dimensionsError = validateFaceDimensions(image.naturalWidth, image.naturalHeight);
          if (dimensionsError) throw new Error(dimensionsError);
          if (!mounted.current) { URL.revokeObjectURL(url); urls.current.delete(url); continue; }
          const id = crypto.randomUUID();
          const storagePath = await uploadFaceImage(file, id);
          if (!mounted.current) { URL.revokeObjectURL(url); urls.current.delete(url); continue; }
          added.push({ id, storagePath, name: file.name.replace(/\.[^.]+$/, ""), url, width: image.naturalWidth, height: image.naturalHeight, sample: false });
        } catch (cause) {
          URL.revokeObjectURL(url); urls.current.delete(url);
          failures.push(`${file.name}: ${cause instanceof Error ? cause.message : "This file could not be read as an image."}`);
        }
      }
      if (!mounted.current) return;
      if (added.length) {
        setFaces((current) => [...current, ...added]); setSelectedId(added[0]?.id ?? null);
        setUploadMessage(`${added.length} image${added.length === 1 ? "" : "s"} added. ${added[0]?.name ?? "The new image"} is the active target face.`);
      }
      setError(failures.length ? failures.join(" ") : null);
    } finally {
      uploadingRef.current = false;
      if (mounted.current) setUploading(false);
    }
  }
  function remove(id: string) {
    const face = faces.find((item) => item.id === id);
    if (face && !face.sample) { URL.revokeObjectURL(face.url); urls.current.delete(face.url); }
    setFaces((current) => current.filter((item) => item.id !== id));
    if (selectedId === id) { setSelectedId(null); invalidate(); }
  }
  function rename(id: string, name: string) { setFaces((current) => current.map((face) => face.id === id ? { ...face, name: name.trim() || "Untitled face" } : face)); }
  function select(id: string) { setSelectedId(id); invalidate(); }
  function selectTarget(face: DetectedFace | undefined) { setTarget(face); invalidate(); }
  function updateSettings(patch: Partial<TransformationSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    invalidate();
    optionsRef.current.onSettingsChange?.(next);
  }
  function reset() {
    setSettings({ ...DEFAULT_TRANSFORMATION_SETTINGS });
    setError(null);
    optionsRef.current.onSettingsChange?.({ ...DEFAULT_TRANSFORMATION_SETTINGS });
  }
  return { faces, selected, target, settings, error, uploading, uploadMessage, upload, remove, rename, select, selectTarget, updateSettings, reset };
}
export type FaceWorkspaceState = ReturnType<typeof useFaceWorkspace>;