import { NextRequest, NextResponse } from "next/server";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { aiProviderManager } from "@/lib/ai/manager";
import { DropZoneItemModel, UserSettingsModel } from "@/lib/db/models";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { sanitizeFilename, validateUpload } from "@/lib/security/upload";
import { applyDropZoneItem } from "@/lib/ai/applyDrop";

async function extractPdfText(buffer: Buffer): Promise<string> {
  try {
    // Use internal entrypoint to avoid pdf-parse's debug test-file read
    const pdfParseModule = await import("pdf-parse/lib/pdf-parse.js");
    const pdfParse = (pdfParseModule.default || pdfParseModule) as (
      buf: Buffer
    ) => Promise<{ text: string }>;
    const parsed = await pdfParse(buffer);
    return (parsed.text || "").trim();
  } catch {
    return "";
  }
}

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ items: [], offlineMode: true });
  }

  const items = await DropZoneItemModel.find().sort({ createdAt: -1 }).limit(30);
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`dropzone:${auth.device.deviceId}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit reached. Try again shortly." }, { status: 429 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    let inputType: "text" | "image" | "pdf" | "link" | "code" = "text";
    let rawContent = "";
    let fileMeta:
      | { name: string; mimeType: string; size: number; previewDataUrl?: string }
      | undefined;
    let autoApply = true;

    let inlineFile: { mimeType: string; base64Data: string } | undefined;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const noteText = String(form.get("text") || "");
      autoApply = form.get("autoApply") !== "false";
      const file = form.get("file");

      if (file && file instanceof File) {
        const validation = validateUpload({ name: file.name, type: file.type, size: file.size });
        if (!validation.valid) {
          return NextResponse.json({ error: validation.error }, { status: 400 });
        }

        const safeName = sanitizeFilename(file.name);
        const bytes = Buffer.from(await file.arrayBuffer());
        inputType = validation.kind;

        if (validation.kind === "image") {
          const base64Data = bytes.toString("base64");
          const mimeType = file.type || "image/png";
          const preview =
            bytes.length <= 1_500_000
              ? `data:${mimeType};base64,${base64Data}`
              : undefined;
          fileMeta = { name: safeName, mimeType, size: file.size, previewDataUrl: preview };
          inlineFile = { mimeType, base64Data };
          rawContent = noteText || `Uploaded screenshot/image: ${safeName}`;
        } else if (validation.kind === "pdf") {
          const mimeType = file.type || "application/pdf";
          fileMeta = { name: safeName, mimeType, size: file.size };
          const pdfText = await extractPdfText(bytes);
          rawContent = [noteText, pdfText].filter(Boolean).join("\n\n").slice(0, 40_000);
          if (bytes.length <= 4_000_000 && (!pdfText || pdfText.length < 150)) {
            inlineFile = { mimeType, base64Data: bytes.toString("base64") };
          }
          if (!rawContent) {
            rawContent = `Uploaded PDF (${safeName}) — scanned/image PDF ready for multimodal analysis.`;
          }
        } else {
          fileMeta = { name: safeName, mimeType: file.type, size: file.size };
          const fileText = bytes.toString("utf8").slice(0, 30_000);
          rawContent = [noteText, fileText].filter(Boolean).join("\n\n");
        }
      } else {
        rawContent = noteText;
        if (/^https?:\/\//i.test(rawContent.trim())) inputType = "link";
      }
    } else {
      const body = (await req.json()) as {
        inputType?: "text" | "image" | "pdf" | "link" | "code";
        rawContent?: string;
        autoApply?: boolean;
      };
      rawContent = (body.rawContent || "").trim();
      autoApply = body.autoApply !== false;
      inputType =
        body.inputType ||
        (/^https?:\/\//i.test(rawContent)
          ? "link"
          : /[{};]|def\s+\w+|class\s+\w+|public\s+static/.test(rawContent)
            ? "code"
            : "text");
    }

    if (!rawContent.trim() && !fileMeta) {
      return NextResponse.json({ error: "Provide text, link, code, or a supported file." }, { status: 400 });
    }

    const settings = auth.databaseAvailable ? await UserSettingsModel.findOne({ key: "owner" }) : null;
    const { analysis, layerUsed, modelUsed } = await aiProviderManager.analyzeDropZone({
      inputType,
      rawContent,
      fileName: fileMeta?.name,
      inlineFile,
      preference: settings?.preferredAiProvider || "auto",
    });

    if (!auth.databaseAvailable) {
      return NextResponse.json(
        {
          offlineMode: true,
          item: {
            _id: `local_drop_${Date.now().toString(36)}`,
            inputType,
            rawContent: rawContent.slice(0, 40_000),
            fileMeta,
            classification: analysis.classification,
            confidence: analysis.confidence,
            summary: `${analysis.summary} [${layerUsed}:${modelUsed}]`,
            extractedData: analysis.extractedData,
            missingInfo: analysis.missingInfo,
            status: "needs_review",
          },
          appliedResult: null,
        },
        { status: 201 }
      );
    }

    const item = await DropZoneItemModel.create({
      inputType,
      rawContent: rawContent.slice(0, 40_000),
      fileMeta,
      classification: analysis.classification,
      confidence: analysis.confidence,
      summary: `${analysis.summary} [${layerUsed}:${modelUsed}]`,
      extractedData: analysis.extractedData,
      missingInfo: analysis.missingInfo,
      status: "needs_review",
    });

    let appliedResult: { applied: boolean; message: string } | null = null;
    if (autoApply && !analysis.needsReview && analysis.confidence >= 0.8) {
      appliedResult = await applyDropZoneItem(String(item._id));
    }

    const fresh = await DropZoneItemModel.findById(item._id);
    return NextResponse.json({ item: fresh, appliedResult }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process Drop Zone item" },
      { status: 400 }
    );
  }
}
