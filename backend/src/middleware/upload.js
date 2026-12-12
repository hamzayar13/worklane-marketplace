import multer from "multer";
import path from "node:path";
import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import ApiError from "../utils/ApiError.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../uploads");
fs.mkdirSync(dir, { recursive: true });

const IMAGE_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const DOC_TYPES = {
  ...IMAGE_TYPES,
  "application/pdf": ".pdf",
  "application/zip": ".zip",
  "application/x-zip-compressed": ".zip",
  "text/plain": ".txt",
};

const storage = multer.diskStorage({
  destination: dir,
  // Random name + extension chosen by us from the checked mime type (never the user's filename).
  filename: (_req, file, cb) => {
    const ext = DOC_TYPES[file.mimetype];
    cb(null, `${crypto.randomBytes(16).toString("hex")}${ext}`);
  },
});

const make = (allowed, label) =>
  multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 6 },
    fileFilter: (_req, file, cb) =>
      allowed[file.mimetype]
        ? cb(null, true)
        : cb(new ApiError(400, `Only ${label} files are allowed`)),
  });

export const imageUpload = make(IMAGE_TYPES, "JPG, PNG or WebP image");
export const attachmentUpload = make(DOC_TYPES, "image, PDF, ZIP or text");

export const publicPath = (file) => `/uploads/${file.filename}`;

// ---- cleanup helpers: never leave orphaned files when a request fails ----
export function deleteUploadedFile(publicUrl) {
  if (!publicUrl || !publicUrl.startsWith("/uploads/")) return;
  fs.unlink(path.join(dir, path.basename(publicUrl)), () => {}); // best effort
}

// Put at the END of any router that uses multer: if anything after the upload fails
// (validation, 404, 409...), the file that was just saved is removed.
// eslint-disable-next-line no-unused-vars
export function uploadErrorCleanup(err, req, _res, next) {
  const files = req.files ? [].concat(req.files) : req.file ? [req.file] : [];
  for (const f of files) deleteUploadedFile(publicPath(f));
  next(err);
}
