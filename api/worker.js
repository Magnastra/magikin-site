const MAX_FILE_SIZE = 8 * 1024 * 1024;
const GENERATOR_ENABLED = false; // Ative para true somente depois de adicionar créditos à API.
const MAX_PREVIEWS_PER_MONTH = 3;

function corsHeaders(origin, allowedOrigin) {
  return {
    "Access-Control-Allow-Origin": origin === allowedOrigin ? origin : allowedOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

function json(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function validImage(file) {
  return file && ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size > 0 && file.size <= MAX_FILE_SIZE;
}

function buildPrompt(composition, size, baseName) {
  const subjects = {
    individual: "uma única pessoa",
    casal: "duas pessoas como um casal, lado a lado",
    "casal-pet": "duas pessoas como um casal e seu animal de estimação",
    familia: "uma família com até quatro pessoas, mantendo cada integrante reconhecível",
    "familia-pet": "uma família com até quatro pessoas e seu animal de estimação"
  }[composition] || "a pessoa ou grupo da fotografia";

  return [
    "Edite a fotografia enviada e transforme " + subjects + " em uma figura colecionável 3D estilo chibi, com cabeça proporcionalmente grande, corpo pequeno, formas suaves e acabamento de boneco físico de alta qualidade, semelhante a um brinquedo 3D estilizado de produção artesanal.",
    "PRESERVE a identidade visual reconhecível das pessoas e do animal: formato geral do rosto, cabelo, tom de pele, óculos, barba, roupa, cores principais, acessórios e características marcantes visíveis. Não invente pessoas extras. Não remova integrantes.",
    "IMPORTANTE PARA IMPRESSÃO 3D: use áreas de cor bem definidas, chapadas e separadas, com uma paleta simples e econômica. Evite misturar muitas cores na mesma peça, degradês, transições suaves de cor, estampas minúsculas, texturas complexas, manchas multicoloridas e detalhes excessivamente finos. Agrupe tons semelhantes em uma única cor sempre que isso não prejudicar o reconhecimento da pessoa. Preserve as cores predominantes da roupa e dos acessórios, mas simplifique padrões e pequenos detalhes. O resultado deve ser visualmente limpo e viável para produzir com poucas trocas de filamento.",
    "Crie UMA ÚNICA PRANCHA DE REFERÊNCIA horizontal, com exatamente três painéis verticais de mesma largura, alinhados lado a lado, mostrando o MESMO boneco/grupo, com escala, pose-base, roupa, materiais, cores e proporções consistentes.",
    "PAINEL ESQUERDO: vista frontal ortográfica, personagem olhando para frente.",
    "PAINEL CENTRAL: vista lateral ortográfica de perfil exato de 90 graus, mostrando claramente a profundidade do rosto e do corpo.",
    "PAINEL DIREITO: vista traseira ortográfica de 180 graus, mostrando cabelo, parte de trás da roupa e acessórios posteriores.",
    "As três vistas devem ter fundo branco ou cinza muito claro uniforme, iluminação de estúdio suave, personagem inteiro visível da cabeça aos pés, sem cortes, sem perspectiva dramática, sem objetos extras e sem sombras fortes.",
    "Divida visualmente os três painéis com separações discretas. Não escreva títulos, letras, números, marcas d'água ou textos na imagem. Não coloque vistas adicionais.",
    "A imagem é uma referência artística para um profissional modelar o boneco posteriormente; não represente malha, wireframe ou arquivo CAD.",
    "Tamanho pretendido para fabricação: " + size + " cm.",
    baseName ? "Nome solicitado para a base (não escrever na imagem): " + baseName + "." : ""
  ].filter(Boolean).join("\n");
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "https://magikink.com.br,https://www.magikink.com.br,http://localhost:5500,http://127.0.0.1:5500")
      .split(",").map(x => x.trim()).filter(Boolean);
    const matchedOrigin = allowed.includes(origin) ? origin : allowed[0];

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(matchedOrigin, matchedOrigin) });
    }
    if (request.method !== "POST") {
      return json({ message: "Método não permitido." }, 405, corsHeaders(matchedOrigin, matchedOrigin));
    }
    if (origin && !allowed.includes(origin)) {
      return json({ message: "Origem não autorizada." }, 403);
    }
    if (!GENERATOR_ENABLED) {
      return json({ message: "O gerador Chibi está temporariamente fechado enquanto a Magik Ink prepara os créditos de geração. Em breve estará disponível novamente." }, 503, corsHeaders(matchedOrigin, matchedOrigin));
    }
    if (!env.OPENAI_API_KEY) {
      return json({ message: "A chave do serviço de geração ainda não foi configurada." }, 503, corsHeaders(matchedOrigin, matchedOrigin));
    }
    if (!env.PREVIEW_LIMITS) {
      return json({ message: "O controle de prévias ainda não foi configurado no servidor." }, 503, corsHeaders(matchedOrigin, matchedOrigin));
    }

    let form;
    try {
      form = await request.formData();
    } catch {
      return json({ message: "Não foi possível ler o formulário enviado." }, 400, corsHeaders(matchedOrigin, matchedOrigin));
    }

    const photo = form.get("photo");
    const composition = String(form.get("composition") || "individual");
    const size = String(form.get("size") || "15");
    const baseName = String(form.get("baseName") || "").slice(0, 30).replace(/[<>]/g, "");
    if (!(photo instanceof File) || !validImage(photo)) {
      return json({ message: "Envie uma imagem JPG, PNG ou WEBP de até 8 MB." }, 400, corsHeaders(matchedOrigin, matchedOrigin));
    }
    if (!["individual", "casal", "casal-pet", "familia", "familia-pet"].includes(composition) || !["8", "12", "15", "20"].includes(size)) {
      return json({ message: "As opções de personalização são inválidas." }, 400, corsHeaders(matchedOrigin, matchedOrigin));
    }

    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown-client";
    const monthParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit"
    }).formatToParts(new Date());
    const currentMonth = monthParts.find(p => p.type === "year").value + "-" + monthParts.find(p => p.type === "month").value;
    const key = "preview:" + currentMonth + ":" + await sha256(clientIp);
    let used = 0;
    try {
      used = Number.parseInt((await env.PREVIEW_LIMITS.get(key)) || "0", 10) || 0;
    } catch {
      used = 0;
    }
    if (used >= MAX_PREVIEWS_PER_MONTH) {
      return json({
        message: "Este endereço já utilizou as 3 gerações disponíveis neste mês. O limite será renovado no próximo mês.",
        remaining: 0
      }, 429, corsHeaders(matchedOrigin, matchedOrigin));
    }

    const apiForm = new FormData();
    apiForm.append("model", env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst");
    apiForm.append("prompt", buildPrompt(composition, size, baseName));
    apiForm.append("size", "1536x1024");
    apiForm.append("quality", env.OPENAI_IMAGE_QUALITY || "high");
    apiForm.append("output_format", "png");
    apiForm.append("image", photo, photo.name || "referencia.png");

    let upstream;
    try {
      upstream = await fetch("https://api.openai.com/v1/images/edits", {
        method: "POST",
        headers: { "Authorization": "Bearer " + env.OPENAI_API_KEY },
        body: apiForm
      });
    } catch {
      return json({ message: "Não foi possível conectar ao serviço de geração. Tente novamente." }, 502, corsHeaders(matchedOrigin, matchedOrigin));
    }

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const providerCode = payload?.error?.code || "";
      const providerType = payload?.error?.type || "";
      const providerMessage = payload?.error?.message || "O serviço de geração recusou a solicitação.";
      if (providerCode === "insufficient_quota" || providerCode === "billing_hard_limit_reached" || providerType === "insufficient_quota") {
        return json({ message: "A conta da API de geração está sem créditos ou atingiu o limite de cobrança. É necessário adicionar crédito ou ajustar o limite de uso na plataforma da OpenAI. Nenhuma prévia foi descontada." }, 503, corsHeaders(matchedOrigin, matchedOrigin));
      }
      if (upstream.status === 429) {
        return json({ message: "O serviço de geração está temporariamente no limite de uso. Aguarde um pouco e tente novamente. Nenhuma prévia foi descontada." }, 503, corsHeaders(matchedOrigin, matchedOrigin));
      }
      return json({ message: providerMessage.slice(0, 260) }, 502, corsHeaders(matchedOrigin, matchedOrigin));
    }
    const image = payload?.data?.[0]?.b64_json;
    if (!image) {
      return json({ message: "O serviço não retornou uma imagem. Tente novamente." }, 502, corsHeaders(matchedOrigin, matchedOrigin));
    }

    // A foto não é gravada no KV. Somente o hash do IP e o contador mensal ficam registrados.
    used += 1;
    await env.PREVIEW_LIMITS.put(key, String(used), { expirationTtl: 60 * 60 * 24 * 40 });
    return json({ image, mimeType: "image/png", remaining: MAX_PREVIEWS_PER_MONTH - used }, 200, corsHeaders(matchedOrigin, matchedOrigin));
  }
};