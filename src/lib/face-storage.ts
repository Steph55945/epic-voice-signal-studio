// Browser: copies the selected face image into the private "gpu-inputs" bucket for a live session.
// Storage rules only allow writing into the signed-in user's own folder; the GPU only ever receives a
// short-lived signed link that the server creates (startStreamSession).
import { supabase } from "@/integrations/supabase/client";
import { validateFaceFile, type FaceAsset } from "./face-transformation";
import { GPU_INPUT_BUCKET, faceUploadPath } from "./job-media";

const uploaded = new Map<string, string>();

export async function uploadFaceForStream(face: FaceAsset, userId: string): Promise<string> {
  const key = `${userId}:${face.id}`;
  const cached = uploaded.get(key);
  if (cached) return cached;

  const blob = await fetch(face.url).then((res) => {
    if (!res.ok) throw new Error("The face image could not be read. Upload it again.");
    return res.blob();
  });
  const invalid = validateFaceFile({ type: blob.type, size: blob.size });
  if (invalid) throw new Error(invalid);
  const path = faceUploadPath(userId, face.id, blob.type);
  if (!path) throw new Error("This face image can't be used. Choose a JPG, PNG or WebP image.");

  const { error } = await supabase.storage.from(GPU_INPUT_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
  // The same face was already uploaded earlier in this browser session or a previous one.
  if (error && !/exists|duplicate/i.test(error.message)) throw new Error("The face image couldn't be uploaded. Check your connection and try again.");
  uploaded.set(key, path);
  return path;
}
