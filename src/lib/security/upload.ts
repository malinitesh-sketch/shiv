export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "text/x-python",
  "text/x-java-source",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".pdf",
  ".txt",
  ".md",
  ".csv",
  ".json",
  ".py",
  ".java",
  ".ts",
  ".tsx",
  ".js",
  ".cpp",
  ".c",
]);

export function sanitizeFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "upload";
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

export function validateUpload(file: { name: string; type: string; size: number }): {
  valid: boolean;
  error?: string;
  kind: "image" | "pdf" | "code" | "text";
} {
  if (file.size <= 0) {
    return { valid: false, error: "Uploaded file is empty.", kind: "text" };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: "File exceeds 10 MB limit.", kind: "text" };
  }

  const ext = getExtension(file.name);
  const mime = (file.type || "").toLowerCase();

  if (!ALLOWED_MIME_TYPES.has(mime) && !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Unsupported file type (${mime || ext || "unknown"}). Allowed: PNG, JPEG, WEBP, PDF, TXT, MD, JSON, or source code.`,
      kind: "text",
    };
  }

  if (mime.startsWith("image/") || [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) {
    return { valid: true, kind: "image" };
  }
  if (mime === "application/pdf" || ext === ".pdf") {
    return { valid: true, kind: "pdf" };
  }
  if ([".py", ".java", ".ts", ".tsx", ".js", ".cpp", ".c", ".json"].includes(ext)) {
    return { valid: true, kind: "code" };
  }
  return { valid: true, kind: "text" };
}
