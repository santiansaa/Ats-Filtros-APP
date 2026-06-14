# Filtro ATS — Analizador de CV con IA (Groq)

Página web que analiza un currículum (PDF, DOCX o TXT) contra los requisitos de un puesto
y genera recomendaciones para superar los filtros automáticos (ATS). La API key vive en el
backend (`/api/analyze`) y **nunca** llega al navegador.

Usa **Groq** como motor (gratis, sin tarjeta, compatible con la API de OpenAI).

## Estructura
```
filtro-ats/
├── api/analyze.js      # Función serverless: guarda la key y llama a la IA
├── public/index.html   # Interfaz (extrae el texto del CV en el navegador)
├── package.json
├── .env.example
└── .gitignore
```

## Variables de entorno

| Nombre          | Obligatoria | Valor                                                   |
|-----------------|-------------|---------------------------------------------------------|
| `GROQ_API_KEY`  | Sí          | Tu clave de Groq (empieza con `gsk_`)                   |
| `LLM_MODEL`     | No          | Modelo a usar (default `llama-3.3-70b-versatile`)       |
| `LLM_BASE_URL`  | No          | Endpoint compatible OpenAI (default Groq)               |

## 1. Conseguir la API key (gratis, 1 minuto)
1. Entrá a https://console.groq.com e iniciá sesión con Google/GitHub/email (sin tarjeta).
2. Sección **API Keys** → **Create API Key** → copiala (empieza con `gsk_`).

## 2. Desplegar / actualizar en Vercel
1. Vercel → tu proyecto → **Settings** → **Environment Variables**.
2. Agregá `GROQ_API_KEY` con la clave `gsk_...`. (Si tenías `GEMINI_API_KEY`, podés borrarla.)
3. **Deployments** → último deploy → menú **⋯** → **Redeploy** (obligatorio para que tome la variable).
4. Probá el análisis.

## Probar en local
```bash
npm i -g vercel
vercel dev   # frontend + /api en http://localhost:3000  (necesita GROQ_API_KEY)
```

## Cambiar de proveedor (opcional)
El backend habla el formato de OpenAI. Para usar otro proveedor gratuito (p. ej. OpenRouter),
cambiá `LLM_BASE_URL`, `LLM_MODEL` y la key en las variables de entorno. Sin tocar el código.

## Seguridad
- La key está en variable de entorno del servidor; no se versiona (`.env` está en `.gitignore`).
- El endpoint valida inputs y aplica rate limit básico (15 req/min por IP). Para tráfico real, usá Upstash/Redis.
- Nunca pegues la key en el código ni en chats. Si se expone, regenerala en la consola de Groq.
