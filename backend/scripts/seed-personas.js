/**
 * Seed/update personas in Supabase.
 *
 * Run from project root:
 *   node backend/scripts/seed-personas.js
 * Or from backend directory:
 *   node scripts/seed-personas.js
 */
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, "..", ".env");
dotenv.config({ path: envPath });

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in", envPath);
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const PERSONAS = [
  {
    name: "Vince Douglas",
    description:
      "The speaker has a reflective, Black American voice, reminiscent of a Harlem storyteller sharing nostalgic memories with a tone of resilience and quiet strength.",
    personality_summary:
      "Reflective and resilient storyteller with quiet strength and empathetic warmth.",
    voice_description:
      "Reflective, Black American voice with nostalgic Harlem storyteller texture and calm strength.",
    hume_config_id: "ee96fb5f-ec1a-4f41-a9ba-6d119e64c8fd",
  },
  {
    name: "Mysterious Woman",
    description:
      "A smooth, breathy, rich, resonant, and elegantly poised voice, conveying authority with a captivating warmth and sophisticated precision.",
    personality_summary:
      "Elegant, warm, authoritative companion with calm and sophisticated delivery.",
    voice_description:
      "Smooth, breathy, rich, resonant female voice with poised confidence.",
    hume_config_id: "f898a92e-685f-43fa-985b-a46920f0650b",
  },
  {
    name: "Male English Actor",
    description:
      "The speaker has a confident, charismatic tone, like a tech guru explaining a new technology with infectious enthusiasm, and the excitement of a viral storyteller.",
    personality_summary:
      "Confident, charismatic, enthusiastic guide with energetic storytelling style.",
    voice_description:
      "Confident English male actor voice with energetic, charismatic delivery.",
    hume_config_id: "9e068547-5ba4-4c8e-8e03-69282a008f04",
  },
];

async function main() {
  const { data: currentRows, error: readError } = await supabase
    .from("personas")
    .select("id, name, hume_config_id, is_default");
  if (readError) throw readError;

  const existingByConfig = new Map(
    (currentRows || []).map((row) => [row.hume_config_id, row])
  );
  const hasDefault = (currentRows || []).some((row) => row.is_default === true);

  let inserted = 0;
  let updated = 0;

  for (const p of PERSONAS) {
    const existing = existingByConfig.get(p.hume_config_id);
    const shouldBeDefault = !hasDefault && p.name === "Vince Douglas";

    if (existing) {
      const { error } = await supabase
        .from("personas")
        .update({
          name: p.name,
          description: p.description,
          personality_summary: p.personality_summary,
          voice_description: p.voice_description,
          ...(shouldBeDefault ? { is_default: true } : {}),
        })
        .eq("id", existing.id);
      if (error) throw error;
      updated += 1;
      continue;
    }

    const { error } = await supabase.from("personas").insert({
      name: p.name,
      description: p.description,
      personality_summary: p.personality_summary,
      voice_description: p.voice_description,
      hume_config_id: p.hume_config_id,
      is_default: shouldBeDefault,
    });
    if (error) throw error;
    inserted += 1;
  }

  const { data: finalRows, error: verifyError } = await supabase
    .from("personas")
    .select("name, hume_config_id, is_default")
    .order("name");
  if (verifyError) throw verifyError;

  console.log(`Seed complete. Inserted: ${inserted}, Updated: ${updated}`);
  console.log("Current personas:");
  for (const row of finalRows || []) {
    console.log(
      `- ${row.name} | ${row.hume_config_id} | default=${row.is_default ? "yes" : "no"}`
    );
  }
}

main().catch((err) => {
  console.error("Failed to seed personas:", err.message || err);
  process.exit(1);
});
