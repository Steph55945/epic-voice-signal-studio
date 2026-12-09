import { useEffect, useRef, useState } from "react";
import sampleOriginal from "@/assets/sample-original.jpg";
import { DEFAULT_TRANSFORMATION_SETTINGS, prepareTransformation, transformationTransition, validateFaceDimensions, validateFaceFile, type FaceAsset, type DetectedFace, type TransformationPhase, type TransformationSettings } from "@/lib/face-transformation";

const SAMPLE_FACE: FaceAsset = { id: "sample-portrait", name: "Studio portrait", url: sampleOriginal, width: 1280, height: 720, sample: true };
export const SAMPLE_DETECTION: DetectedFace = { id: "sample-target", thumbnailUrl: sampleOriginal, label: "Face 01", sample: true };

export function useFaceWorkspace(options: { onSettingsChange?: (settings: TransformationSettings) => void } = {}) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [faces, setFaces] = useState<FaceAsset[]>([SAMPLE_FACE]);
  const [selectedId, setSelectedId] = useState<string | null>(SAMPLE_FACE.id);
  const [target, setTarget] = useState<DetectedFace | undefined>();
  const [settings, setSettings] = useState<TransformationSettings>({ ...DEFAULT_TRANSFORMATION_SETTINGS });
  const [phase, setPhase] = useState<TransformationPhase>("idle");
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

  function invalidate() { setPhase("idle"); setError(null); }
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
          added.push({ id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ""), url, width: image.naturalWidth, height: image.naturalHeight, sample: false });
        } catch (cause) {
          URL.revokeObjectURL(url); urls.current.delete(url);
          failures.push(`${file.name}: ${cause instanceof Error && cause.message.includes("image") ? cause.message : "This file could not be read as an image."}`);
        }
      }
      if (!mounted.current) return;
      if (added.length) {
        setFaces((current) => [...current, ...added]); setSelectedId(added[0]?.id ?? null); setPhase("idle");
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
  function control(action: "start" | "pause" | "stop" | "reset") {
    if (action === "start") {
      const invalid = prepareTransformation(selected, target);
      if (invalid) { setError(invalid); return; }
    }
    setError(null); setPhase((current) => transformationTransition(current, action));
    if (action === "reset") { setSettings({ ...DEFAULT_TRANSFORMATION_SETTINGS }); setSelectedId(null); setTarget(undefined); }
  }
  return { faces, selected, target, settings, phase, error, uploading, uploadMessage, upload, remove, rename, select, selectTarget, updateSettings, control };
}
export type FaceWorkspaceState = ReturnType<typeof useFaceWorkspace>;