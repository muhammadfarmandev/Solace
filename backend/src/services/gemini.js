import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = process.env.GEMINI_API_KEY
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  : null;

const SUMMARY_PROMPT = `You are summarizing a therapy-like conversation. Write a 3-sentence empathetic summary of what the user discussed and how they seemed to be feeling. Be warm and concise.`;

export async function summarizeTranscript(transcriptText) {
  if (!genAI) {
    throw new Error("GEMINI_API_KEY is not set");
  }
  const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
  const result = await model.generateContent(
    `${SUMMARY_PROMPT}\n\nTranscript:\n${transcriptText}`
  );
  const response = result.response;
  if (!response || !response.text) {
    return "Conversation summary unavailable.";
  }
  return response.text().trim();
}
