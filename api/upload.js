import { handleUpload } from "@vercel/blob/client";

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/3gpp",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/wav",
  "audio/ogg",
  "audio/aac",
  "audio/webm",
  "audio/x-m4a",
  "application/json"
];

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({
      error: "Vercel Blob is not connected yet. In Vercel Dashboard go to Storage → Create Database → Blob, then redeploy."
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    const jsonResponse = await handleUpload({
      body,
      request: req,
      token: process.env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (_pathname, clientPayload) => {
        const requiredPass = (process.env.UPLOAD_PASSCODE || "").trim();
        if (requiredPass) {
          let payload = {};
          try {
            payload = clientPayload ? JSON.parse(clientPayload) : {};
          } catch {
            payload = {};
          }
          if (payload.passcode !== requiredPass) {
            throw new Error("Invalid upload passcode.");
          }
        }

        return {
          allowedContentTypes: ALLOWED_TYPES,
          addRandomSuffix: true,
          maximumSizeInBytes: 50 * 1024 * 1024, // 50 MB max per file
          tokenPayload: JSON.stringify({ uploadedAt: Date.now() })
        };
      },
      onUploadCompleted: async () => {
        // Manifest is saved explicitly via POST /api/recap once uploads finish.
      }
    });

    return res.status(200).json(jsonResponse);
  } catch (err) {
    const msg = err && err.message ? err.message : "Upload failed";
    const status = msg.toLowerCase().includes("passcode") ? 401 : 400;
    return res.status(status).json({ error: msg });
  }
}
