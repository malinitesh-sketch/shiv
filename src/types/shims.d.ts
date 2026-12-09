declare module "pdf-parse/lib/pdf-parse.js" {
  export default function pdfParse(
    dataBuffer: Buffer
  ): Promise<{ numpages: number; text: string; info?: unknown }>;
}
