// api/analyze.js — Función serverless (Vercel, runtime Node).
// Usa Groq (gratis, compatible con la API de OpenAI). La key vive SOLO acá.

// ---- Rate limiting simple en memoria (por instancia "caliente").
const WINDOW_MS = 60 * 1000;
const MAX_REQ = 15;
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > MAX_REQ;
}

// Proveedor configurable por variables de entorno (por defecto: Groq).
const BASE_URL = (process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, "");
const MODEL = process.env.LLM_MODEL || "llama-3.3-70b-versatile";

function buildPrompt(jobTitle, jobDesc, cv) {
  return `Analizá el siguiente currículum frente al puesto indicado y devolvé observaciones accionables para que el CV supere los filtros automáticos (ATS) y llegue a un reclutador humano.

PUESTO OBJETIVO: ${jobTitle}

REQUISITOS / DESCRIPCIÓN DEL PUESTO:
${jobDesc || "(No se proporcionó descripción. Inferí los requisitos típicos del puesto objetivo según estándares del mercado.)"}

CURRÍCULUM DEL CANDIDATO (texto extraído):
"""
${cv}
"""

Respondé EXCLUSIVAMENTE con un objeto JSON válido (sin texto antes ni después, sin markdown) con esta estructura exacta:
{
  "puntuacion_ats": <entero 0-100, qué tan probable es que supere el filtro>,
  "veredicto": "<frase breve>",
  "resumen": "<2 a 3 oraciones explicando el diagnóstico general>",
  "palabras_clave": {
    "encontradas": ["<términos relevantes del puesto presentes en el CV>"],
    "faltantes": ["<términos/competencias que el puesto pide y NO aparecen>"]
  },
  "problemas_formato": [
    { "problema": "<problema de formato/parseo para el ATS>", "gravedad": "alta|media|baja", "recomendacion": "<cómo corregirlo>" }
  ],
  "observaciones_secciones": [
    { "seccion": "<ej.: Experiencia, Educación, Habilidades, Encabezado>", "observacion": "<observación concreta>" }
  ],
  "recomendaciones": ["<recomendaciones priorizadas, de mayor a menor impacto>"],
  "resumen_profesional_sugerido": "<un párrafo de perfil/summary optimizado para ATS y para este puesto>"
}
Todo el contenido textual debe estar en español. Sé específico y concreto; evitá consejos genéricos.`;
}

function parseJson(text) {
  if (!text) return null;
  let t = String(text).trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  try { return JSON.parse(t); } catch (_) {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a !== -1 && b !== -1 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (_) {} }
  return null;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") { res.status(405).json({ error: "Método no permitido." }); return; }

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "anon";
  if (rateLimited(ip)) { res.status(429).json({ error: "Demasiadas solicitudes. Esperá un minuto." }); return; }

  const key = process.env.GROQ_API_KEY || process.env.LLM_API_KEY;
  if (!key) { res.status(500).json({ error: "El servidor no tiene configurada la GROQ_API_KEY." }); return; }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (_) { body = {}; } }
  body = body || {};

  // ---- Validación de inputs (no confiar en el cliente)
  const cvText = typeof body.cvText === "string" ? body.cvText : "";
  const jobTitle = typeof body.jobTitle === "string" ? body.jobTitle.trim() : "";
  const jobDesc = typeof body.jobDesc === "string" ? body.jobDesc.trim() : "";

  if (cvText.length < 40) { res.status(400).json({ error: "El texto del CV es insuficiente." }); return; }
  if (cvText.length > 60000) { res.status(400).json({ error: "El CV es demasiado largo." }); return; }
  if (!jobTitle) { res.status(400).json({ error: "Indicá el puesto al que aspirás." }); return; }
  if (jobTitle.length > 200) { res.status(400).json({ error: "El puesto es demasiado largo." }); return; }
  if (jobDesc.length > 8000) { res.status(400).json({ error: "La descripción es demasiado larga." }); return; }

  const payload = {
    model: MODEL,
    temperature: 0.3,
    max_tokens: 2600,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "Sos un especialista en reclutamiento técnico y en sistemas ATS. Respondés siempre con un único objeto JSON válido, en español." },
      { role: "user", content: buildPrompt(jobTitle, jobDesc, cvText.slice(0, 18000)) },
    ],
  };

  try {
    const r = await fetch(BASE_URL + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: JSON.stringify(payload),
    });
    const text = await r.text();

    if (!r.ok) {
      let msg = "Error " + r.status + " del proveedor de IA.";
      try { msg = JSON.parse(text)?.error?.message || msg; } catch (_) {}
      res.status(r.status === 429 ? 429 : 502).json({ error: msg });
      return;
    }

    let data; try { data = JSON.parse(text); } catch (_) { data = {}; }
    const raw = data?.choices?.[0]?.message?.content || "";
    const parsed = parseJson(raw);
    if (!parsed) { res.status(502).json({ error: "La IA devolvió una respuesta no interpretable. Probá de nuevo." }); return; }

    res.status(200).json(parsed);
  } catch (e) {
    res.status(500).json({ error: "No se pudo contactar al proveedor de IA: " + (e.message || e) });
  }
};
