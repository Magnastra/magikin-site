(() => {
  "use strict";

  // Endpoint do Worker Cloudflare da Magik Ink.
  const API_URL = "https://solitary-hill-ff4e.evertongoncalvespereira123.workers.dev/";

  const WHATSAPP = "5511968739986";
  const PRICE_OPTIONS = {
    individual: { "8": 54.90, "12": 79.90, "15": 104.90, "20": 154.90 },
    casal: { "15": 184.90 },
    "casal-pet": { "15": 214.90 },
    familia: { "15": 264.90 },
    "familia-pet": { "15": 294.90 }
  };
  const COMPOSITION_LABELS = {
    individual: "Individual", casal: "Casal", "casal-pet": "Casal + pet",
    familia: "Família", "familia-pet": "Família + pet"
  };

  const $ = id => document.getElementById(id);
  const form = $("chibi-form");
  const photoInput = $("photo-input");
  const uploadZone = $("upload-zone");
  const composition = $("composition");
  const size = $("size");
  const generateButton = $("generate-button");
  const state = { file: null, sheetUrl: null, crops: {}, sheetBlob: null, remaining: null };

  function money(value) {
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function updateSizeOptions() {
    const isIndividual = composition.value === "individual";
    const previous = size.value;
    const values = isIndividual ? ["8", "12", "15", "20"] : ["15"];
    size.innerHTML = values.map(v => '<option value="' + v + '">' + v + ' cm</option>').join("");
    size.disabled = !isIndividual;
    size.value = values.includes(previous) ? previous : "15";
    $("size-help").textContent = isIndividual
      ? "Escolha o tamanho pretendido para a futura fabricação."
      : "Para esta composição, o tamanho de referência disponível é 15 cm.";
  }

  function clearErrors() {
    $("photo-error").textContent = "";
    $("form-error").textContent = "";
  }

  function setPhoto(file) {
    clearErrors();
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      $("photo-error").textContent = "Envie uma imagem JPG, PNG ou WEBP.";
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      $("photo-error").textContent = "A imagem ultrapassa o limite de 8 MB.";
      return;
    }
    state.file = file;
    $("source-preview").src = URL.createObjectURL(file);
    $("source-preview").hidden = false;
    $("upload-title").textContent = file.name;
    $("upload-hint").textContent = "Foto selecionada · " + (file.size / 1024 / 1024).toFixed(1).replace(".", ",") + " MB";
    $("remove-photo").hidden = false;
    uploadZone.classList.add("has-photo");
  }

  function clearPhoto() {
    state.file = null;
    photoInput.value = "";
    $("source-preview").removeAttribute("src");
    $("source-preview").hidden = true;
    $("upload-title").textContent = "Escolha ou arraste uma foto";
    $("upload-hint").textContent = "JPG, PNG ou WEBP · até 8 MB";
    $("remove-photo").hidden = true;
    uploadZone.classList.remove("has-photo");
  }

  function showView(viewId, src) {
    $(viewId).src = src;
  }

  function cropTriptych(blob) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const objectUrl = URL.createObjectURL(blob);
      image.onload = async () => {
        try {
          const width = image.naturalWidth;
          const height = image.naturalHeight;
          const panelWidth = Math.floor(width / 3);
          const names = ["front", "side", "back"];
          const urls = {};
          const blobs = {};
          for (let i = 0; i < 3; i++) {
            const canvas = document.createElement("canvas");
            canvas.width = panelWidth;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(image, i * panelWidth, 0, panelWidth, height, 0, 0, panelWidth, height);
            const cropBlob = await new Promise(r => canvas.toBlob(r, "image/png"));
            if (!cropBlob) throw new Error("Não foi possível separar as três vistas.");
            blobs[names[i]] = cropBlob;
            urls[names[i]] = URL.createObjectURL(cropBlob);
          }
          URL.revokeObjectURL(objectUrl);
          resolve({ urls, blobs });
        } catch (error) {
          URL.revokeObjectURL(objectUrl);
          reject(error);
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("A imagem gerada não pôde ser lida."));
      };
      image.src = objectUrl;
    });
  }

  function setLoading(loading) {
    $("empty-state").hidden = loading || Boolean($("result-content").hidden === false);
    $("loading-state").hidden = !loading;
    generateButton.disabled = loading;
    generateButton.querySelector("span:first-child").textContent = loading ? "Gerando..." : "Gerar minhas 3 vistas";
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function generate(event) {
    event.preventDefault();
    clearErrors();
    if (!state.file) {
      $("photo-error").textContent = "Selecione uma foto antes de continuar.";
      return;
    }
    if (!$("consent").checked) {
      $("form-error").textContent = "É necessário confirmar a autorização para processar a foto.";
      return;
    }
    if (!API_URL || API_URL.includes("CONFIGURAR_URL")) {
      $("form-error").textContent = "A ferramenta está quase pronta. Falta configurar o endereço seguro do serviço de geração.";
      return;
    }

    $("result-content").hidden = true;
    $("empty-state").hidden = true;
    setLoading(true);

    const data = new FormData();
    data.append("photo", state.file, state.file.name);
    data.append("composition", composition.value);
    data.append("size", size.value);
    data.append("baseName", $("base-name").value.trim());

    try {
      const response = await fetch(API_URL, { method: "POST", body: data });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 429) {
          throw new Error(result.message || "Você já utilizou as 3 gerações disponíveis neste mês para este endereço IP.");
        }
        throw new Error(result.message || "Não foi possível gerar a imagem. Tente novamente em instantes.");
      }
      if (!result.image) throw new Error("O serviço respondeu sem uma imagem. Tente novamente.");
      const binary = atob(result.image);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const sheetBlob = new Blob([bytes], { type: result.mimeType || "image/png" });
      const crops = await cropTriptych(sheetBlob);

      Object.values(state.crops).forEach(url => URL.revokeObjectURL(url));
      if (state.sheetUrl) URL.revokeObjectURL(state.sheetUrl);
      state.sheetUrl = URL.createObjectURL(sheetBlob);
      state.sheetBlob = sheetBlob;
      state.crops = crops.urls;
      showView("view-front", crops.urls.front);
      showView("view-side", crops.urls.side);
      showView("view-back", crops.urls.back);

      const price = PRICE_OPTIONS[composition.value][size.value];
      const message = [
        "Olá! Fiz uma prévia no gerador da Magik Ink.",
        "Composição: " + COMPOSITION_LABELS[composition.value],
        "Tamanho: " + size.value + " cm",
        $("base-name").value.trim() ? "Nome na base: " + $("base-name").value.trim() : "",
        "Valor de referência no site: " + money(price),
        "Gostaria de conversar sobre a fabricação do meu boneco."
      ].filter(Boolean).join("\n");
      $("whatsapp-link").href = "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent(message);

      $("result-content").hidden = false;
      $("empty-state").hidden = true;
      state.remaining = result.remaining;
      setLoading(false);
      $("loading-state").hidden = true;
    } catch (error) {
      setLoading(false);
      $("empty-state").hidden = false;
      $("form-error").textContent = error.message || "Ocorreu um erro inesperado.";
    }
  }

  composition.addEventListener("change", updateSizeOptions);
  photoInput.addEventListener("change", e => setPhoto(e.target.files[0]));
  $("remove-photo").addEventListener("click", clearPhoto);
  uploadZone.addEventListener("dragover", e => { e.preventDefault(); uploadZone.classList.add("dragover"); });
  uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("dragover"));
  uploadZone.addEventListener("drop", e => {
    e.preventDefault();
    uploadZone.classList.remove("dragover");
    const file = e.dataTransfer.files[0];
    if (file) setPhoto(file);
  });
  // A geração só pode começar pelo clique explícito no botão; selecionar uma foto nunca envia o formulário.
  generateButton.type = "button";
  generateButton.addEventListener("click", generate);

  document.querySelectorAll("[data-download]").forEach(button => {
    button.addEventListener("click", () => {
      const name = button.dataset.download;
      const labels = { front: "frente", side: "lateral", back: "costas" };
      const blob = state.crops[name] ? fetch(state.crops[name]).then(r => r.blob()) : null;
      if (blob) blob.then(file => downloadBlob(file, "magik-ink-" + labels[name] + ".png"));
    });
  });

  $("download-sheet").addEventListener("click", () => {
    if (state.sheetBlob) downloadBlob(state.sheetBlob, "magik-ink-prancha-chibi.png");
  });

  $("new-generation").addEventListener("click", () => {
    $("result-content").hidden = true;
    $("empty-state").hidden = false;
    clearErrors();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  updateSizeOptions();
})();