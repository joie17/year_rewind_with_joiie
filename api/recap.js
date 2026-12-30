import { list, put } from "@vercel/blob";

function sanitizeSlug(raw) {
  return String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  const configured = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const passcodeRequired = Boolean((process.env.UPLOAD_PASSCODE || "").trim());

  if (req.method === "GET" && req.query && req.query.check === "1") {
    return res.status(200).json({ configured, passcodeRequired });
  }

  if (!configured) {
    return res.status(503).json({
      error: "Vercel Blob is not connected yet. In Vercel Dashboard go to Storage → Create Database → Blob, then redeploy."
    });
  }

  if (req.method === "GET") {
    const slug = sanitizeSlug(req.query && req.query.slug);
    if (!slug) {
      return res.status(400).json({ error: "Missing slug" });
    }
    try {
      const pathname = `recaps/${slug}.json`;
      const { blobs } = await list({ prefix: pathname, limit: 5 });
      const exact = blobs.find((b) => b.pathname === pathname) || blobs[0];
      if (!exact) {
        return res.status(404).json({ error: "No cloud recap found for this slug" });
      }
      const r = await fetch(exact.url, { cache: "no-store" });
      if (!r.ok) {
        return res.status(502).json({ error: "Failed to read cloud recap" });
      }
      const manifest = await r.json();
      return res.status(200).json(manifest);
    } catch (err) {
      return res.status(500).json({ error: err && err.message ? err.message : "Failed to load recap" });
    }
  }

  if (req.method === "POST") {
    const requiredPass = (process.env.UPLOAD_PASSCODE || "").trim();
    if (requiredPass) {
      const got = String(req.headers["x-upload-passcode"] || "").trim();
      if (got !== requiredPass) {
        return res.status(401).json({ error: "Invalid upload passcode." });
      }
    }

    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      const slug = sanitizeSlug(body && body.slug);
      if (!slug) {
        return res.status(400).json({ error: "Missing or invalid slug" });
      }
      if (!body || !body.data || !Array.isArray(body.data.trips)) {
        return res.status(400).json({ error: "Invalid recap payload" });
      }

      const manifest = {
        version: 1,
        slug,
        updatedAt: new Date().toISOString(),
        data: body.data,
        media: body.media && typeof body.media === "object" ? body.media : {},
        adj: body.adj && typeof body.adj === "object" ? body.adj : {},
        snd: body.snd && typeof body.snd === "object" ? body.snd : {}
      };

      const blob = await put(`recaps/${slug}.json`, JSON.stringify(manifest), {
        access: "public",
        contentType: "application/json",
        addRandomSuffix: false,
        allowOverwrite: true
      });

      return res.status(200).json({ ok: true, slug, url: blob.url, updatedAt: manifest.updatedAt });
    } catch (err) {
      return res.status(500).json({ error: err && err.message ? err.message : "Failed to save recap" });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}
