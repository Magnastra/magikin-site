(function () {
  const cfg = window.MAGIK_AUDIO || {};
  const audio = document.getElementById("audioEl");
  const playBtn = document.getElementById("playBtn");
  const playLabel = document.getElementById("playLabel");
  const playIcon = document.getElementById("playIcon");
  const loopBtn = document.getElementById("loopBtn");
  const downloadBtn = document.getElementById("downloadBtn");
  const seekBar = document.getElementById("seekBar");
  const curTimeEl = document.getElementById("curTime");
  const durTimeEl = document.getElementById("durTime");
  const statusEl = document.getElementById("statusNote");
  const canvas = document.getElementById("waveCanvas");
  const ctx = canvas ? canvas.getContext("2d") : null;

  if (!audio || !playBtn) return;

  const src = cfg.file || "audio.mp3";
  audio.src = src;
  audio.preload = "metadata";
  if (downloadBtn) {
    downloadBtn.href = src;
    downloadBtn.setAttribute("download", cfg.downloadName || "memoria-magik-ink.mp3");
  }

  let loopOn = Boolean(cfg.loop);
  audio.loop = loopOn;
  updateLoopUI();

  let audioCtx = null;
  let analyser = null;
  let freqData = null;
  let webAudioReady = false;
  let isSeeking = false;

  const BAR_COUNT = 44;
  const idleShape = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    const t = i / (BAR_COUNT - 1);
    const env = Math.sin(t * Math.PI);
    const beat = 0.45 + 0.55 * Math.abs(Math.sin(t * Math.PI * 5.2 + 0.4));
    idleShape.push(0.14 + env * beat * 0.72);
  }
  const currentHeights = idleShape.slice();

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function updateLoopUI() {
    if (!loopBtn) return;
    loopBtn.classList.toggle("active", loopOn);
    loopBtn.setAttribute("aria-pressed", String(loopOn));
    loopBtn.title = loopOn ? "Repetição ativada" : "Ativar repetição";
  }

  function setPlayUI(playing) {
    if (playLabel) {
      playLabel.textContent = playing ? "Pausar Áudio" : "Ouvir Áudio";
    }
    if (playIcon) {
      playIcon.innerHTML = playing
        ? '<rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect>'
        : '<polygon points="7,4 20,12 7,20"></polygon>';
    }
    if (statusEl) {
      statusEl.textContent = playing
        ? (loopOn ? "Tocando em repetição contínua" : "Tocando sua memória em 3D")
        : "Toque no botão acima para ouvir";
    }
  }

  function initWebAudio() {
    if (webAudioReady) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      const source = audioCtx.createMediaElementSource(audio);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      analyser.connect(audioCtx.destination);
      freqData = new Uint8Array(analyser.frequencyBinCount);
      webAudioReady = true;
    } catch (e) {
      webAudioReady = false;
    }
  }

  function resizeCanvas() {
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  function drawWave(now) {
    if (!canvas || !ctx) return;
    const w = canvas.getBoundingClientRect().width;
    const h = canvas.getBoundingClientRect().height;
    ctx.clearRect(0, 0, w, h);

    const playing = !audio.paused && !audio.ended;
    const progress = audio.duration ? audio.currentTime / audio.duration : 0;

    if (playing && webAudioReady && analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
    }

    const padX = 16;
    const usableW = Math.max(10, w - padX * 2);
    const step = usableW / BAR_COUNT;
    const barW = Math.max(2.5, step * 0.56);
    const midY = h / 2;
    const maxBarH = h * 0.78;

    for (let i = 0; i < BAR_COUNT; i++) {
      let target = idleShape[i] * 0.52;

      if (playing) {
        if (webAudioReady && freqData) {
          const bin = Math.min(freqData.length - 1, Math.floor((i / BAR_COUNT) * (freqData.length * 0.75)));
          const amp = freqData[bin] / 255;
          const pulse = 0.14 + Math.pow(amp, 0.85) * 0.86;
          const env = 0.45 + 0.55 * Math.sin((i / (BAR_COUNT - 1)) * Math.PI);
          target = Math.min(1, pulse * env + 0.08);
        } else {
          const t = now * 0.006;
          target = 0.2 + idleShape[i] * (0.45 + 0.55 * Math.abs(Math.sin(t + i * 0.42)));
        }
      } else {
        const breathe = 0.94 + 0.06 * Math.sin(now * 0.002 + i * 0.25);
        target = idleShape[i] * 0.58 * breathe;
      }

      currentHeights[i] += (target - currentHeights[i]) * 0.24;
      const barH = Math.max(5, currentHeights[i] * maxBarH);
      const x = padX + i * step + (step - barW) / 2;
      const y = midY - barH / 2;
      const ratio = i / (BAR_COUNT - 1);

      const passed = ratio <= progress;
      const grad = ctx.createLinearGradient(0, y, 0, y + barH);
      if (passed || playing) {
        grad.addColorStop(0, "#f2d692");
        grad.addColorStop(0.5, "#c9a45c");
        grad.addColorStop(1, "#9a7635");
      } else {
        grad.addColorStop(0, "rgba(227, 193, 122, 0.55)");
        grad.addColorStop(1, "rgba(201, 164, 92, 0.26)");
      }

      ctx.fillStyle = grad;
      const radius = barW / 2;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(x, y, barW, barH, radius);
      } else {
        ctx.rect(x, y, barW, barH);
      }
      ctx.fill();
    }

    requestAnimationFrame(drawWave);
  }
  requestAnimationFrame(drawWave);

  playBtn.addEventListener("click", async () => {
    if (audio.paused) {
      initWebAudio();
      if (audioCtx && audioCtx.state === "suspended") {
        try { await audioCtx.resume(); } catch (_) {}
      }
      try {
        await audio.play();
      } catch (err) {
        if (statusEl) statusEl.textContent = "Toque novamente para liberar o som no navegador.";
      }
    } else {
      audio.pause();
    }
  });

  if (loopBtn) {
    loopBtn.addEventListener("click", () => {
      loopOn = !loopOn;
      audio.loop = loopOn;
      updateLoopUI();
      if (!audio.paused) setPlayUI(true);
    });
  }

  audio.addEventListener("loadedmetadata", () => {
    if (durTimeEl) durTimeEl.textContent = formatTime(audio.duration);
  });

  audio.addEventListener("timeupdate", () => {
    if (curTimeEl) curTimeEl.textContent = formatTime(audio.currentTime);
    if (!isSeeking && seekBar && audio.duration) {
      seekBar.value = String((audio.currentTime / audio.duration) * 100);
    }
  });

  audio.addEventListener("play", () => setPlayUI(true));
  audio.addEventListener("pause", () => setPlayUI(false));
  audio.addEventListener("ended", () => {
    if (!audio.loop) setPlayUI(false);
  });

  if (seekBar) {
    seekBar.addEventListener("input", () => {
      isSeeking = true;
      if (audio.duration) {
        const t = (Number(seekBar.value) / 100) * audio.duration;
        if (curTimeEl) curTimeEl.textContent = formatTime(t);
      }
    });
    seekBar.addEventListener("change", () => {
      if (audio.duration) {
        audio.currentTime = (Number(seekBar.value) / 100) * audio.duration;
      }
      isSeeking = false;
    });
  }

  setPlayUI(false);
})();
