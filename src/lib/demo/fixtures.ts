import {
  forgeTamperedReceipt,
  generateAiGeneratedReceipt,
  generateAuthenticReceipt,
  generateDoctoredNewsCard,
  type GeneratedSampleFile,
} from "./forgeReceipt";

export type DemoCaseId =
  | "tampered-gcash"
  | "authentic-gcash"
  | "ai-gcash"
  | "doctored-news";

const cache = new Map<DemoCaseId, GeneratedSampleFile>();

export async function loadDemoCase(
  id: DemoCaseId
): Promise<GeneratedSampleFile> {
  const existing = cache.get(id);
  if (existing) return existing;

  let sample: GeneratedSampleFile;
  if (id === "tampered-gcash") {
    sample = await forgeTamperedReceipt({
      forgedAmount: 15000,
      originalAmount: 1500,
      style: "jpeg-splice",
    });
    sample = {
      ...sample,
      id: "tampered-gcash",
      fileName: "gcash-receipt-15000.jpg",
    };
  } else if (id === "authentic-gcash") {
    sample = await generateAuthenticReceipt();
  } else if (id === "ai-gcash") {
    sample = await generateAiGeneratedReceipt();
  } else {
    sample = await generateDoctoredNewsCard();
  }

  cache.set(id, sample);
  return sample;
}
