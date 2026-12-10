// Authenticated browser upload to the existing private bucket. Never send preview URLs to the GPU.
import { supabase } from "@/integrations/supabase/client";
import { validateFaceFile } from "./face-transformation";
import { GPU_INPUT_BUCKET, faceUploadPath } from "./job-media";

export async function uploadFaceImage(file: File, faceId: string): Promise<string> {
  const invalid = validateFaceFile(file);
  if (invalid) throw new Error(invalid);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Sign in before uploading a face image.");
  const path = faceUploadPath(user.id, faceId, file.type);
  if (!path) throw new Error("Choose a JPG, PNG or WebP face image.");
  const { data, error } = await supabase.storage.from(GPU_INPUT_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error || !data?.path) throw new Error("The face image couldn't be uploaded to private storage. Check your connection and try again.");
  return data.path;
}
