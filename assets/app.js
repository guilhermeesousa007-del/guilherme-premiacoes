/* ============================================================
   Site público: campanhas, compra de cotas, Pix e minhas cotas
   ============================================================ */
(function () {
  const CFG = window.SITE_CONFIG;
  let SETTINGS = {};
  let campaignsCache = [];
  const app = document.getElementById("app");

  const cfg = (key) => SETTINGS[key] || CFG[key];
  const brl = (cents) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "a definir";
  const firstName = (name) => esc(String(name || "").trim().split(/\s+/).slice(0, 2).join(" "));
  const fmtTime = (iso) => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  const fmtDayTime = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  function countdownText(targetIso) {
    const left = new Date(targetIso).getTime() - Date.now();
    if (left <= 0) return "00:00:00";
    const h = Math.floor(left / 3600e3), m = Math.floor((left % 3600e3) / 60e3), sec = Math.floor((left % 60e3) / 1000);
    return [h, m, sec].map((n) => String(n).padStart(2, "0")).join(":");
  }
  const maskPhone = (phone) => {
    const d = Store.onlyDigits(phone);
    return d.length >= 4 ? `(${d.slice(-11, -9) || d.slice(0, 2)}) ****-${d.slice(-4)}` : "";
  };

  function toast(msg, isError) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.className = "show" + (isError ? " err" : "");
    clearTimeout(el._t);
    el._t = setTimeout(() => (el.className = ""), 3600);
  }
  function openModal(html) {
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modal-bg").classList.add("open");
  }
  function closeModal() {
    document.getElementById("modal-bg").classList.remove("open");
    if (window._pixTimer) clearInterval(window._pixTimer);
    if (window._pixPoll) clearInterval(window._pixPoll);
  }
  document.getElementById("modal-bg").addEventListener("click", (e) => {
    if (e.target.id === "modal-bg") closeModal();
  });

  /* ---------- Pix copia e cola (padrão BR Code / EMV) ---------- */
  function pixPayload(amountCents, txid) {
    const field = (id, value) => id + String(value.length).padStart(2, "0") + value;
    const clean = (s, max) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, "").trim().slice(0, max).toUpperCase();
    const merchantAccount = field("00", "BR.GOV.BCB.PIX") + field("01", String(cfg("pixKey")).trim());
    let payload =
      field("00", "01") +
      field("26", merchantAccount) +
      field("52", "0000") +
      field("53", "986") +
      field("54", (amountCents / 100).toFixed(2)) +
      field("58", "BR") +
      field("59", clean(cfg("pixName"), 25)) +
      field("60", clean(cfg("pixCity"), 15)) +
      field("62", field("05", String(txid || "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***")) +
      "6304";
    // CRC16-CCITT
    let crc = 0xffff;
    for (let i = 0; i < payload.length; i++) {
      crc ^= payload.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return payload + crc.toString(16).toUpperCase().padStart(4, "0");
  }

  /* ---------- componentes ---------- */
  function campaignMedia(c) {
    if (c.image_url) return `<img src="${esc(c.image_url)}" alt="${esc(c.title)}" loading="lazy">`;
    return `<div class="prize-art"><div><div class="sub">PRÊMIO</div><div class="big">${esc(c.prize)}</div><div class="sub">NO PIX 💸</div></div></div>`;
  }
  function statusBadge(c) {
    const state = Store.campaignState(c);
    const menor = c.type === "menor_cota" ? "🏆 MENOR COTA • " : "";
    if (state === "open") return `<span class="badge badge-live">● ${menor}PARTICIPE AGORA</span>`;
    if (state === "scheduled") return `<span class="badge badge-soon">⏰ ${menor}ABRE ${fmtDayTime(c.starts_at)}</span>`;
    if (state === "closed") return `<span class="badge badge-done">🏁 ${menor}ENCERRADO</span>`;
    if (state === "finished") return `<span class="badge badge-done">CONCLUÍDO</span>`;
    return `<span class="badge badge-soon">EM BREVE</span>`;
  }
  function progress(c) {
    const sold = (c.sold_paid || 0) + (c.sold_pending || 0);
    const pct = Math.min(100, Math.round((sold / c.total_quotas) * 100));
    return { sold, pct };
  }
  const medal = (place) => ["🥇","🥈","🥉"][place-1] || "🏅";
  function podiumHtml(c) {
    const prizes = Store.campaignPrizes(c);
    if (prizes.length < 2) return "";
    return `<div class="podium">${prizes.map((prize,i) => `
      <div class="podium-row ${i===0?"first":""}">
        <span class="podium-medal">${medal(i+1)}</span>
        <div><div class="podium-place">${i+1}º lugar${c.type==="menor_cota" ? (i===0?" • menor cota":` • ${i+1}ª menor cota`) : ""}</div>
        <div class="podium-prize">${esc(prize)}</div></div>
      </div>`).join("")}</div>`;
  }
  function shareLinks(c) {
    const url = location.origin + location.pathname + "#/campanha/" + c.id;
    const text = encodeURIComponent(`🍀 ${c.title} — prêmio ${c.prize}! Cota só ${brl(c.price_cents)}. Participa aqui: ${url}`);
    return { url, whats: `https://wa.me/?text=${text}`, telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${text}` };
  }
  function campaignCard(c) {
    const { pct } = progress(c);
    const remaining = c.total_quotas - (c.sold_paid || 0) - (c.sold_pending || 0);
    const state = Store.campaignState(c);
    const share = shareLinks(c);
    return `
    <article class="card campaign-card fade-in">
      <a href="#/campanha/${c.id}">
        <div class="campaign-media">${campaignMedia(c)}${statusBadge(c)}
          <span class="badge-price">${brl(c.price_cents)} / cota</span></div>
      </a>
      <div class="campaign-body">
        <h3>${esc(c.title)}${Store.campaignPrizes(c).length > 1 ? ` <span class="hot-chip" style="background:rgba(245,197,24,.15);border-color:rgba(245,197,24,.5);color:var(--gold)">🏆 ${Store.campaignPrizes(c).length} prêmios</span>` : ""}</h3>
        ${c.type === "menor_cota"
          ? `<p class="draw">⏰ Das <strong>${fmtTime(c.starts_at)}</strong> às <strong>${fmtTime(c.ends_at)}</strong> (${fmtDayTime(c.ends_at)}) • ganha o <strong>menor número</strong> 🏆
             ${c.lowest_paid_number != null ? `<br>🥇 Menor cota até agora: <span class="lucky">${Store.padNumber(c.lowest_paid_number, c.total_quotas)}</span> ${c.lowest_holder ? "de " + firstName(c.lowest_holder) : ""}` : `<br>🥇 Nenhuma cota paga ainda — a menor pode ser sua!`}</p>`
          : `<p class="draw">🗓️ Sorteio: ${fmtDate(c.draw_date)}</p>`}
        <div class="progress"><div style="width:${pct}%"></div></div>
        <div class="progress-meta"><span>${pct}% vendido${pct >= 80 && state === "open" ? '<span class="hot-chip">🔥 quase acabando</span>' : ""}</span><span>${remaining.toLocaleString("pt-BR")} cotas restantes</span></div>
        ${c.type === "menor_cota" && state === "open" ? `<div class="countdown-chip">⏳ Encerra em <span data-countdown="${c.ends_at}">${countdownText(c.ends_at)}</span></div>` : ""}
        ${c.type === "menor_cota" && state === "scheduled" ? `<div class="countdown-chip">⏰ Abre em <span data-countdown="${c.starts_at}">${countdownText(c.starts_at)}</span></div>` : ""}
        ${state === "open"
          ? `<a class="btn btn-green btn-block" href="#/campanha/${c.id}">🎟️ Quero participar</a>`
          : `<a class="btn btn-ghost btn-block" href="#/campanha/${c.id}">${state === "scheduled" ? "⏰ Ver horário e regras" : "Ver detalhes"}</a>`}
        <div class="share-row">
          <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${share.whats}">💬 WhatsApp</a>
          <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${share.telegram}">✈️ Telegram</a>
          <button class="btn btn-ghost btn-sm" data-copy-link="${esc(share.url)}">🔗 Copiar link</button>
        </div>
      </div>
    </article>`;
  }
  function winnerCard(w) {
    const initials = String(w.name || "?").trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
    return `
    <article class="card winner-card">
      <div class="avatar">${w.place ? medal(w.place) : esc(initials)}</div>
      <div>
        <h4>${w.place ? medal(w.place) + " " + w.place + "º lugar — " : ""}${firstName(w.name)} 🏆</h4>
        <p>${esc(w.campaign_title)}${w.prize ? ` • <strong style="color:var(--gold)">${esc(w.prize)}</strong>` : ""}</p>
        <p>Número da sorte: <span class="lucky">${esc(w.lucky_number)}</span></p>
        <p>${fmtDate(w.draw_date)}${w.phone_masked ? " • " + esc(w.phone_masked) : ""}</p>
      </div>
    </article>`;
  }
  function demoBanner() {
    if (Store.mode !== "demo") return "";
    return `<div class="demo-banner">⚠️ <strong>Modo demonstração:</strong> os dados ficam salvos apenas neste navegador. Para vender de verdade (todos os compradores no mesmo sistema), conecte o banco gratuito seguindo o guia do projeto (README).</div>`;
  }

  /* ---------- páginas ---------- */
  let homeFilter = "all";
  let homeSearch = "";
  async function pageHome() {
    app.innerHTML = `<div class="hero">
      <div class="live-pill"><span class="live-dot"></span> SORTEIOS AO VIVO • BALSAS - MA</div>
      <h1>Sua sorte pode estar a<br><span class="hl">uma cota de distância</span> 🍀</h1>
      <p>${esc(cfg("tagline"))}. Escolha quantas cotas quiser, os números são gerados aleatoriamente na hora e você paga via Pix.</p>
      <div class="hero-stats" id="hero-stats">
        <div class="hero-stat"><b>—</b><span>campanhas ativas</span></div>
        <div class="hero-stat"><b>—</b><span>cotas já pagas</span></div>
        <div class="hero-stat"><b>—</b><span>participantes</span></div>
        <div class="hero-stat"><b>⚡ Pix</b><span>pagamento instantâneo</span></div>
      </div>
      <div class="trust"><span>⚡ Pix aprovado rápido</span><span>🎲 Números aleatórios</span><span>🏆 Ganhadores publicados</span><span>📱 Consulte suas cotas</span></div></div>
      ${demoBanner()}
      <div id="live-now"></div>
      <section><h2 class="sec-title">⚡ Campanhas</h2>
        <div class="filters" id="filters">
          ${[["all","Todas"],["open","🟢 Abertas"],["menor_cota","🥇 Menor Cota"],["normal","🎲 Normais"],["closed","🏁 Encerradas"]].map(([id,label]) =>
            `<button class="filter-chip ${homeFilter===id?"sel":""}" data-filter="${id}">${label}</button>`).join("")}
          <input class="input search-box" id="home-search" placeholder="🔎 Buscar campanha…" value="${esc(homeSearch)}">
        </div>
        <div id="campaigns"><p class="muted">Carregando campanhas…</p></div></section>
      <section id="ganhadores"><h2 class="sec-title">🎉 Ganhadores</h2><div id="winners"><p class="muted">Carregando…</p></div></section>
      <section id="como-funciona"><h2 class="sec-title">❓ Como funciona</h2>
        <div class="steps">
          <div class="step"><div class="n">1</div><h4>Escolha a campanha</h4><p>Veja o prêmio, o valor da cota e o horário. Na Menor Cota, ganha o menor número!</p></div>
          <div class="step"><div class="n">2</div><h4>Escolha as cotas</h4><p>Selecione a quantidade e os números da sorte são gerados aleatoriamente para você.</p></div>
          <div class="step"><div class="n">3</div><h4>Pague no Pix</h4><p>Escaneie o QR Code ou use o Pix copia e cola. Envie o comprovante no WhatsApp.</p></div>
          <div class="step"><div class="n">4</div><h4>Concorra!</h4><p>Após a confirmação, suas cotas ficam valendo. Consulte em “Minhas cotas”.</p></div>
        </div>
        <div class="mt">
          <details><summary>🥇 Como funciona a Menor Cota?</summary><p>É um sorteio relâmpago com horário pra abrir e encerrar (ex.: 12h às 14h). Você compra cotas e recebe números aleatórios. Quando encerra, ganha o dono do <strong>menor número</strong> entre as cotas pagas — se a menor foi a 0017, o dono dela leva o prêmio. O ranking das menores cotas fica ao vivo na página da campanha.</p></details>
          <details><summary>Como sei que minhas cotas foram confirmadas?</summary><p>Depois de enviar o comprovante, o pagamento é conferido e suas cotas mudam para “Pago” na área <a href="#/minhas-cotas" style="color:var(--green);font-weight:700">Minhas cotas</a>. Guarde o código de acesso que aparece na compra.</p></details>
          <details><summary>Posso escolher meus números?</summary><p>Os números são gerados aleatoriamente pelo sistema no momento da compra, garantindo que ninguém repita o mesmo número.</p></details>
          <details><summary>Como o ganhador é definido?</summary><p>Conforme o regulamento de cada campanha: na Menor Cota, pelo menor número pago; nas normais, geralmente pelo resultado da Loteria Federal. O ganhador é publicado aqui no site.</p></details>
          <details><summary>Qual o prazo para pagar?</summary><p>Você tem ${CFG.reservationMinutes} minutos para concluir o Pix. Depois disso, os números são liberados para outros participantes.</p></details>
        </div>
      </section>`;

    function renderCampaigns() {
      const box = document.getElementById("campaigns");
      if (!box) return;
      let list = [...campaignsCache].sort((a,b) =>
        (Store.campaignState(a)==="open"?0:1) - (Store.campaignState(b)==="open"?0:1));
      if (homeFilter === "open") list = list.filter(c => Store.campaignState(c) === "open");
      if (homeFilter === "menor_cota") list = list.filter(c => c.type === "menor_cota");
      if (homeFilter === "normal") list = list.filter(c => c.type !== "menor_cota");
      if (homeFilter === "closed") list = list.filter(c => ["closed","finished"].includes(Store.campaignState(c)));
      if (homeSearch) {
        const q = homeSearch.toLowerCase();
        list = list.filter(c => (c.title + " " + c.prize).toLowerCase().includes(q));
      }
      box.innerHTML = list.length
        ? `<div class="grid">${list.map(campaignCard).join("")}</div>`
        : `<div class="empty">Nenhuma campanha encontrada aqui. 🍀</div>`;
      bindCopyLinks();
      startCardCountdowns();
    }
    document.querySelectorAll("[data-filter]").forEach(b => b.addEventListener("click", () => {
      homeFilter = b.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach(x => x.classList.toggle("sel", x === b));
      renderCampaigns();
    }));
    const searchInput = document.getElementById("home-search");
    searchInput.addEventListener("input", () => { homeSearch = searchInput.value; renderCampaigns(); });

    try {
      campaignsCache = await Store.getCampaigns();
      const open = campaignsCache.filter(c => Store.campaignState(c) === "open");
      const stats = document.getElementById("hero-stats");
      if (stats) stats.innerHTML = `
        <div class="hero-stat"><b>${open.length}</b><span>campanhas ativas</span></div>
        <div class="hero-stat"><b>${campaignsCache.reduce((s,c)=>s+(c.sold_paid||0),0).toLocaleString("pt-BR")}</b><span>cotas já pagas</span></div>
        <div class="hero-stat"><b>${campaignsCache.reduce((s,c)=>s+(c.buyers_paid||0),0).toLocaleString("pt-BR")}</b><span>participantes</span></div>
        <div class="hero-stat"><b>⚡ Pix</b><span>pagamento instantâneo</span></div>`;
      const live = open.find(c => c.type === "menor_cota");
      const liveBox = document.getElementById("live-now");
      if (live && liveBox) {
        liveBox.innerHTML = `<div class="live-banner fade-in">
          <h3><span class="live-dot" style="display:inline-block"></span> AO VIVO AGORA — ${esc(live.title)}</h3>
          <p class="muted mt">🏆 Prêmio <strong style="color:var(--gold)">${esc(live.prize)}</strong> • cota ${brl(live.price_cents)} •
          encerra às <strong>${fmtTime(live.ends_at)}</strong> (<span data-countdown="${live.ends_at}">${countdownText(live.ends_at)}</span>)
          ${live.lowest_paid_number != null ? `• 🥇 menor cota até agora: <span class="lucky">${Store.padNumber(live.lowest_paid_number, live.total_quotas)}</span>` : "• 🥇 ainda sem cotas pagas — a menor pode ser sua!"}</p>
          <a class="btn btn-green mt" href="#/campanha/${live.id}">🎟️ Participar agora</a>
        </div>`;
      }
      renderCampaigns();
    } catch (e) {
      document.getElementById("campaigns").innerHTML = `<div class="empty">Erro ao carregar as campanhas. Tente recarregar a página.</div>`;
    }
    try {
      const winners = await Store.getWinners();
      document.getElementById("winners").innerHTML = winners.length
        ? `<div class="grid">${winners.slice(0, 6).map(winnerCard).join("")}</div>`
        : `<div class="empty">Os próximos ganhadores aparecerão aqui. Pode ser você! 🏆</div>`;
    } catch (e) { document.getElementById("winners").innerHTML = ""; }
    if (location.hash === "#/ganhadores") document.getElementById("ganhadores")?.scrollIntoView();
    if (location.hash === "#/como-funciona") document.getElementById("como-funciona")?.scrollIntoView();
  }

  async function pageCampaign(id) {
    app.innerHTML = `<p class="muted" style="padding:30px 0">Carregando campanha…</p>`;
    let c;
    try {
      campaignsCache = await Store.getCampaigns();
      c = campaignsCache.find((x) => String(x.id) === String(id));
    } catch (e) { /* abaixo */ }
    if (!c) { app.innerHTML = `<div class="empty mt">Campanha não encontrada. <a href="#/" style="color:var(--green);font-weight:700">Voltar</a></div>`; return; }

    const { pct, sold } = progress(c);
    const remaining = c.total_quotas - sold;
    const state = Store.campaignState(c);
    const isMenor = c.type === "menor_cota";
    const packs = [10, 25, 50, 100, 250, 500, 1000].filter((p) => p >= c.min_quotas).slice(0, 4);
    if (!packs.includes(c.min_quotas)) packs.unshift(c.min_quotas);
    let qty = Math.max(c.min_quotas, packs[0] || c.min_quotas);

    app.innerHTML = `
      <a class="back-link" href="#/">← Voltar para as campanhas</a>
      ${demoBanner()}
      <div class="detail">
        <div>
          <div class="campaign-media">${campaignMedia(c)}${statusBadge(c)}</div>
          <div class="panel mt">
            <h3 class="mb">📋 Sobre a campanha</h3>
            <p class="desc">${esc(c.description || "Sem descrição.")}</p>
            <p class="desc mt">${isMenor
              ? `⏰ <strong>Vendas:</strong> das ${fmtTime(c.starts_at)} às ${fmtTime(c.ends_at)} (${fmtDayTime(c.starts_at)} → ${fmtDayTime(c.ends_at)})<br>🏆 <strong>Regra:</strong> ganha o dono do <strong>menor número</strong> entre as cotas pagas ao encerrar.<br>`
              : `🗓️ <strong>Data do sorteio:</strong> ${fmtDate(c.draw_date)}<br>`}
            🎟️ <strong>Total de cotas:</strong> ${c.total_quotas.toLocaleString("pt-BR")} (números de ${Store.padNumber(0, c.total_quotas)} a ${Store.padNumber(c.total_quotas - 1, c.total_quotas)})</p>
          </div>
          <div class="panel mt"><h3 class="mb">${isMenor ? "🥇 Menores cotas até agora" : "🏆 Maiores compradores"}</h3><div id="ranking"><p class="muted">Carregando…</p></div></div>
        </div>
        <div class="panel">
          <h2>${esc(c.title)}</h2>
          <div class="price-line"><span class="price">${brl(c.price_cents)}</span><span>por cota • mínimo ${c.min_quotas} cotas</span></div>
          ${podiumHtml(c)}
          <div class="progress mt"><div style="width:${pct}%"></div></div>
          <div class="progress-meta"><span>${pct}% vendido</span><span>${remaining.toLocaleString("pt-BR")} restantes</span></div>
          ${isMenor ? `<div class="access-code" style="margin-top:14px">
              <div style="font-weight:800">🏆 SORTEIO DE MENOR COTA</div>
              <div style="font-size:.92rem">Das <strong>${fmtTime(c.starts_at)}</strong> às <strong>${fmtTime(c.ends_at)}</strong> — ${Store.campaignPrizes(c).length > 1 ? `os <strong>${Store.campaignPrizes(c).length} menores números</strong> (de compradores diferentes) levam os prêmios do pódio` : "ganha o <strong>menor número</strong> pago"}.
              ${(!c.low_release || c.low_release !== "off") ? `<br>🐢 Os números menores são <strong>liberados aos poucos</strong> até o encerramento — os bem baixinhos só saem perto do fim.` : ""}
              ${c.lowest_paid_number != null ? `<br>🥇 Menor até agora: <strong style="color:var(--gold)">${Store.padNumber(c.lowest_paid_number, c.total_quotas)}</strong>${c.lowest_holder ? " de " + firstName(c.lowest_holder) : ""} — compre e tente pegar um número menor!` : ""}</div>
              ${state === "open" ? `<div class="timer" id="campaign-countdown">${countdownText(c.ends_at)}</div><div style="font-size:.84rem;color:var(--muted)">para encerrar as vendas</div>` : ""}
              ${state === "scheduled" ? `<div class="timer" id="campaign-countdown">${countdownText(c.starts_at)}</div><div style="font-size:.84rem;color:var(--muted)">para abrir as vendas</div>` : ""}
            </div>` : ""}
          ${state !== "open"
            ? `<div class="empty">${state === "scheduled" ? `⏰ As vendas abrem às <strong>${fmtTime(c.starts_at)}</strong> (${fmtDayTime(c.starts_at)}). Volte no horário!`
                : state === "closed" ? `🏁 Vendas encerradas às ${fmtTime(c.ends_at)}.${c.lowest_paid_number != null ? `<br>🥇 Menor cota paga: <strong>${Store.padNumber(c.lowest_paid_number, c.total_quotas)}</strong>${c.lowest_holder ? " de " + firstName(c.lowest_holder) : ""}` : ""}<br>A apuração oficial será publicada nos ganhadores.`
                : "Esta campanha já foi concluída. 🏁"}</div>
               <a class="btn btn-ghost btn-block mt" href="#/">Ver outras campanhas</a>`
            : `
          <p style="font-weight:800;margin-top:8px">🎲 Escolha a quantidade de cotas</p>
          <p class="muted" style="font-size:.88rem">Os números são gerados aleatoriamente após a reserva.</p>
          <div class="qty-packs" id="packs">
            ${packs.map((p) => `<button type="button" class="pack" data-qty="${p}"><b>+${p}</b><small>${brl(p * c.price_cents)}</small></button>`).join("")}
          </div>
          <div class="qty-row">
            <button type="button" class="qty-btn" id="qty-minus">−</button>
            <input class="qty-input" id="qty" type="number" inputmode="numeric" min="${c.min_quotas}" max="${remaining}" value="${qty}">
            <button type="button" class="qty-btn" id="qty-plus">+</button>
          </div>
          <div class="total-row"><span>Total a pagar</span><span class="total" id="total">${brl(qty * c.price_cents)}</span></div>
          <button class="btn btn-green btn-block" id="buy-btn" style="font-size:1.08rem;padding:16px">🎟️ Reservar minhas cotas</button>
          <div class="share-row">
            <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${shareLinks(c).whats}">💬 Compartilhar</a>
            <button class="btn btn-ghost btn-sm" data-copy-link="${esc(shareLinks(c).url)}">🔗 Copiar link</button>
          </div>
          <p class="muted center mt" style="font-size:.84rem">🔒 Pagamento via Pix • Reserva válida por ${CFG.reservationMinutes} minutos</p>`}
        </div>
      </div>`;

    if (isMenor) {
      Store.lowestNumbers(c.id, 10).then((rows) => {
        const el = document.getElementById("ranking");
        if (!el) return;
        el.innerHTML = rows.length
          ? rows.map((r, i) => `<div class="rank-row"><span>${["🥇", "🥈", "🥉"][i] || (i + 1) + "º"} ${firstName(r.name)}</span><span class="lucky">${Store.padNumber(r.number, c.total_quotas)}</span></div>`).join("")
          : `<p class="muted">Nenhuma cota paga ainda. A menor cota pode ser sua! 🍀</p>`;
      }).catch(() => { const el = document.getElementById("ranking"); if (el) el.innerHTML = `<p class="muted">—</p>`; });
    } else {
      Store.ranking(c.id).then((rows) => {
        const el = document.getElementById("ranking");
        if (!el) return;
        el.innerHTML = rows.length
          ? rows.map((r, i) => `<div class="rank-row"><span>${["🥇", "🥈", "🥉"][i] || (i + 1) + "º"} ${firstName(r.name)}</span><strong>${Number(r.quotas).toLocaleString("pt-BR")} cotas</strong></div>`).join("")
          : `<p class="muted">Seja o primeiro a participar! 🍀</p>`;
      }).catch(() => { const el = document.getElementById("ranking"); if (el) el.innerHTML = `<p class="muted">—</p>`; });
    }

    // contagem regressiva da janela (abre/encerra sozinho na tela)
    if (isMenor && (state === "open" || state === "scheduled")) {
      const target = state === "open" ? c.ends_at : c.starts_at;
      window._campaignTimer = setInterval(() => {
        const el = document.getElementById("campaign-countdown");
        if (!el) { clearInterval(window._campaignTimer); return; }
        el.textContent = countdownText(target);
        if (new Date(target).getTime() <= Date.now()) {
          clearInterval(window._campaignTimer);
          pageCampaign(c.id);
        }
      }, 1000);
    }

    bindCopyLinks();
    if (state !== "open") return;
    const qtyInput = document.getElementById("qty");
    const totalEl = document.getElementById("total");
    function syncQty() {
      qty = Math.max(c.min_quotas, Math.min(remaining, Math.floor(Number(qtyInput.value) || c.min_quotas)));
      qtyInput.value = qty;
      totalEl.textContent = brl(qty * c.price_cents);
      document.querySelectorAll(".pack").forEach((b) => b.classList.toggle("sel", Number(b.dataset.qty) === qty));
    }
    document.querySelectorAll(".pack").forEach((b) => b.addEventListener("click", () => { qtyInput.value = b.dataset.qty; syncQty(); }));
    document.getElementById("qty-minus").addEventListener("click", () => { qtyInput.value = qty - 1; syncQty(); });
    document.getElementById("qty-plus").addEventListener("click", () => { qtyInput.value = qty + 1; syncQty(); });
    qtyInput.addEventListener("change", syncQty);
    syncQty();
    document.getElementById("buy-btn").addEventListener("click", () => checkoutModal(c, qty));
  }

  function checkoutModal(c, qty) {
    const saved = JSON.parse(localStorage.getItem("gp_buyer") || "{}");
    openModal(`
      <h3>🎟️ Finalizar reserva</h3>
      <p class="sub">${esc(c.title)}<br><strong>${qty.toLocaleString("pt-BR")} cotas</strong> • Total <strong style="color:var(--green)">${brl(qty * c.price_cents)}</strong></p>
      <form id="checkout-form">
        <label class="field"><span>Seu nome completo</span>
          <input class="input" id="buyer-name" required minlength="3" placeholder="Ex.: Maria da Silva" value="${esc(saved.name || "")}"></label>
        <label class="field"><span>WhatsApp (com DDD)</span>
          <input class="input" id="buyer-phone" required inputmode="tel" placeholder="(99) 99999-9999" value="${esc(saved.phone || "")}"></label>
        <label class="field"><span>E-mail (opcional)</span>
          <input class="input" id="buyer-email" type="email" placeholder="voce@email.com" value="${esc(saved.email || "")}"></label>
        <label style="display:flex;gap:9px;font-size:.88rem;color:var(--muted);margin-bottom:14px">
          <input type="checkbox" required style="margin-top:3px"> Declaro que tenho mais de ${CFG.minAge} anos e concordo com o regulamento da campanha.
        </label>
        <button class="btn btn-green btn-block" id="checkout-btn" style="padding:15px">Reservar e gerar Pix →</button>
        <button type="button" class="btn btn-ghost btn-block mt" onclick="document.getElementById('modal-bg').classList.remove('open')">Voltar</button>
      </form>`);
    document.getElementById("checkout-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("buyer-name").value.trim();
      const phone = Store.onlyDigits(document.getElementById("buyer-phone").value);
      const email = document.getElementById("buyer-email").value.trim();
      if (phone.length < 10 || phone.length > 13) { toast("Confira o WhatsApp com DDD.", true); return; }
      const btn = document.getElementById("checkout-btn");
      btn.disabled = true; btn.textContent = "Gerando seus números… 🎲";
      try {
        const order = await Store.createOrder({ campaign: c, qty, name, phone, email });
        localStorage.setItem("gp_buyer", JSON.stringify({ name, phone, email }));
        let charge = null;
        if (CFG.paymentMode === "mercadopago" && Store.mode === "online") {
          btn.textContent = "Gerando cobrança Pix… ⚡";
          try { charge = await Store.createPixCharge(order); }
          catch (e) { toast("Cobrança automática indisponível, usando Pix manual.", true); }
        }
        pixModal(c, order, charge);
      } catch (err) {
        toast(err.message || "Erro ao reservar. Tente novamente.", true);
        btn.disabled = false; btn.textContent = "Reservar e gerar Pix →";
      }
    });
  }

  function pixModal(c, order, charge) {
    const automatic = Boolean(charge && charge.qr_code);
    const payload = automatic ? charge.qr_code : pixPayload(order.total_cents, order.code);
    const numbers = [...order.numbers].sort((a, b) => a - b);
    const whatsText = encodeURIComponent(
      `Olá! Acabei de reservar ${order.qty} cotas da campanha "${c.title}".\nPedido: ${order.code}\nNome: ${order.buyer_name}\nValor: ${brl(order.total_cents)}\nSegue o comprovante do Pix 👇`
    );
    openModal(`
      <h3>✅ Cotas reservadas!</h3>
      <p class="sub">Pedido <strong>${esc(order.code)}</strong> • Pague o Pix abaixo para confirmar suas cotas.
      ${automatic ? "<br>⚡ <strong>Baixa automática:</strong> assim que o Pix cair, suas cotas são confirmadas sozinhas aqui na tela." : ""}</p>
      <div id="pix-status"></div>
      <div class="timer" id="pix-timer">--:--</div>
      <p class="muted center" style="font-size:.85rem">tempo restante para pagar</p>
      <div class="qr-box" id="qr"></div>
      <p class="center" style="font-size:1.3rem;font-weight:900;color:var(--green)">${brl(order.total_cents)}</p>
      <p class="muted center mb" style="font-size:.86rem">${automatic ? "Pagamento processado pelo Mercado Pago" : `Recebedor: ${esc(cfg("pixName"))} • Chave: ${esc(cfg("pixKey"))}`}</p>
      <div class="pix-code" id="pix-code">${esc(payload)}</div>
      <button class="btn btn-gold btn-block mt" id="copy-pix">📋 Copiar Pix copia e cola</button>
      <a class="btn btn-green btn-block mt" target="_blank" rel="noopener"
         href="https://wa.me/${Store.onlyDigits(cfg("whatsapp"))}?text=${whatsText}">💬 Enviar comprovante no WhatsApp</a>
      <div class="access-code">
        <div style="font-size:.85rem;font-weight:700">🔑 Seu código de acesso (guarde!)</div>
        <b>${esc(order.access_code)}</b>
        <div style="font-size:.84rem;color:var(--muted)">Use com seu WhatsApp em “Minhas cotas” para conferir suas cotas pagas.</div>
      </div>
      ${c.type === "menor_cota" ? `<div class="access-code"><div style="font-weight:800">🥇 Sua menor cota</div><b>${Store.padNumber(numbers[0], c.total_quotas)}</b><div style="font-size:.86rem;color:var(--muted)">É ela que vale na apuração — quanto menor, melhor! Pague o Pix para ela contar.</div></div>` : ""}
      <p style="font-weight:800">🎲 Seus números da sorte (${numbers.length})</p>
      <div class="numbers">${numbers.slice(0, 120).map((n) => `<span class="num pending">${Store.padNumber(n, c.total_quotas)}</span>`).join("")}
      ${numbers.length > 120 ? `<span class="num">+${numbers.length - 120}…</span>` : ""}</div>
      <p class="muted" style="font-size:.86rem">Os números ficam valendo após a confirmação do pagamento. Guarde o código acima.</p>
      <button class="btn btn-ghost btn-block mt" id="pix-done">Concluir</button>`);
    try {
      if (window.QRCode) new QRCode(document.getElementById("qr"), { text: payload, width: 210, height: 210, correctLevel: QRCode.CorrectLevel.M });
      else document.getElementById("qr").innerHTML = `<p style="color:#111;padding:20px">Use o Pix copia e cola abaixo.</p>`;
    } catch (e) { document.getElementById("qr").innerHTML = `<p style="color:#111;padding:20px">Use o Pix copia e cola abaixo.</p>`; }
    document.getElementById("copy-pix").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(payload); toast("Pix copiado! Cole no app do seu banco. ✅"); }
      catch (e) { toast("Copie o código manualmente.", true); }
    });
    document.getElementById("pix-done").addEventListener("click", () => { closeModal(); location.hash = "#/minhas-cotas"; });
    const expires = order.expires_at ? new Date(order.expires_at).getTime() : Date.now() + CFG.reservationMinutes * 60000;
    const tick = () => {
      const left = Math.max(0, expires - Date.now());
      const m = String(Math.floor(left / 60000)).padStart(2, "0");
      const s = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");
      const el = document.getElementById("pix-timer");
      if (el) el.textContent = `${m}:${s}`;
      if (left <= 0 && window._pixTimer) clearInterval(window._pixTimer);
    };
    tick();
    window._pixTimer = setInterval(tick, 1000);
    if (automatic) {
      const statusBox = document.getElementById("pix-status");
      if (statusBox) statusBox.innerHTML = `<p class="center muted" style="font-size:.9rem">⏳ Aguardando pagamento… a confirmação é automática.</p>`;
      window._pixPoll = setInterval(async () => {
        try {
          const status = await Store.orderStatus(order.phone, order.access_code, order.code);
          if (status === "paid") {
            clearInterval(window._pixPoll);
            if (window._pixTimer) clearInterval(window._pixTimer);
            const box = document.getElementById("pix-status");
            if (box) box.innerHTML = `<div class="access-code" style="border-color:var(--green);background:rgba(34,197,94,.14)">
              <div style="font-size:1.15rem;font-weight:900;color:#4ade80">✅ Pagamento confirmado!</div>
              <div style="font-size:.9rem">Suas cotas já estão valendo. Boa sorte! 🍀</div></div>`;
            document.querySelectorAll("#modal .num.pending").forEach(n => { n.classList.remove("pending"); n.classList.add("paid"); });
            const timerEl = document.getElementById("pix-timer");
            if (timerEl) timerEl.textContent = "PAGO ✅";
            toast("Pagamento confirmado automaticamente! ✅");
          }
        } catch (e) { /* tenta de novo no próximo ciclo */ }
      }, 5000);
    }
  }

  async function pageMyQuotas() {
    const saved = JSON.parse(localStorage.getItem("gp_buyer") || "{}");
    app.innerHTML = `
      <a class="back-link" href="#/">← Voltar</a>
      <h2 class="sec-title">🎟️ Minhas cotas</h2>
      ${demoBanner()}
      <div class="panel" style="max-width:560px">
        <p class="muted mb">Informe o WhatsApp usado na compra e o <strong>código de acesso</strong> que apareceu ao reservar suas cotas.</p>
        <form id="my-form">
          <label class="field"><span>WhatsApp (com DDD)</span>
            <input class="input" id="my-phone" required inputmode="tel" placeholder="(99) 99999-9999" value="${esc(saved.phone || "")}"></label>
          <label class="field"><span>Código de acesso</span>
            <input class="input" id="my-code" required placeholder="Ex.: K7X2P9" style="text-transform:uppercase;letter-spacing:.15em"></label>
          <button class="btn btn-green btn-block" id="my-btn" style="padding:14px">Consultar minhas cotas</button>
        </form>
        <p class="muted mt" style="font-size:.87rem">Perdeu o código? <a target="_blank" rel="noopener" style="color:var(--green);font-weight:700"
          href="https://wa.me/${Store.onlyDigits(cfg("whatsapp"))}?text=${encodeURIComponent("Olá! Perdi meu código de acesso das cotas. Pode me ajudar?")}">Fale no WhatsApp</a>.</p>
      </div>
      <div id="my-results" class="mt"></div>`;
    document.getElementById("my-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("my-btn");
      btn.disabled = true; btn.textContent = "Consultando…";
      try {
        const orders = await Store.myOrders(
          document.getElementById("my-phone").value,
          document.getElementById("my-code").value
        );
        const box = document.getElementById("my-results");
        if (!orders.length) {
          box.innerHTML = `<div class="empty">Nenhuma compra encontrada com esses dados. Confira o WhatsApp e o código de acesso.</div>`;
        } else {
          const campaigns = await Store.getCampaigns(true).catch(() => []);
          const totalPaid = orders.filter((o) => o.status === "paid").reduce((s, o) => s + o.numbers.length, 0);
          box.innerHTML = `
            <div class="stats">
              <div class="stat"><small>Compras</small><b>${orders.length}</b></div>
              <div class="stat"><small>Cotas confirmadas (pagas)</small><b class="green">${totalPaid.toLocaleString("pt-BR")}</b></div>
              <div class="stat"><small>Campanhas participando</small><b class="gold">${new Set(orders.map((o) => o.campaign_id)).size}</b></div>
            </div>` + orders.map((o) => {
              const camp = campaigns.find((x) => String(x.id) === String(o.campaign_id));
              const total = camp ? camp.total_quotas : (o.total_quotas || 10000);
              const statusLabel = { paid: "✅ Pago — cotas valendo", pending: "⏳ Aguardando pagamento", cancelled: "❌ Cancelado/expirado" }[o.status] || o.status;
              return `<article class="order-card">
                <div class="order-head">
                  <div><strong>${esc(o.campaign_title || (camp && camp.title) || "Campanha")}</strong>
                  <div class="muted" style="font-size:.86rem">Pedido ${esc(o.code)} • ${fmtDate(o.created_at)}</div></div>
                  <span class="status st-${o.status}">${statusLabel}</span>
                </div>
                <p class="mt"><strong>${o.numbers.length.toLocaleString("pt-BR")} cotas</strong> • ${brl(o.total_cents)}
                ${camp && camp.type === "menor_cota" ? ` • 🥇 sua menor cota: <span class="lucky">${Store.padNumber(Math.min(...o.numbers), total)}</span>` : ""}</p>
                <div class="numbers">${[...o.numbers].sort((a, b) => a - b).slice(0, 200).map((n) => `<span class="num ${o.status}">${Store.padNumber(n, total)}</span>`).join("")}
                ${o.numbers.length > 200 ? `<span class="num">+${o.numbers.length - 200}…</span>` : ""}</div>
                ${o.status === "pending" ? `<p class="muted" style="font-size:.88rem">Já pagou? Envie o comprovante no <a target="_blank" rel="noopener" style="color:var(--green);font-weight:700" href="https://wa.me/${Store.onlyDigits(cfg("whatsapp"))}?text=${encodeURIComponent("Olá! Paguei o pedido " + o.code + ". Segue o comprovante 👇")}">WhatsApp</a> para confirmarmos.</p>` : ""}
              </article>`;
            }).join("");
        }
      } catch (err) {
        toast(err.message || "Erro na consulta.", true);
      } finally {
        btn.disabled = false; btn.textContent = "Consultar minhas cotas";
      }
    });
  }

  function bindCopyLinks() {
    document.querySelectorAll("[data-copy-link]").forEach(b => b.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(b.dataset.copyLink); toast("Link copiado! Compartilha com a galera 🔗"); }
      catch (e) { toast("Não consegui copiar. Copia da barra de endereço.", true); }
    }));
  }
  function startCardCountdowns() {
    if (window._cardTimer) clearInterval(window._cardTimer);
    const els = document.querySelectorAll("[data-countdown]");
    if (!els.length) return;
    window._cardTimer = setInterval(() => {
      let alive = false;
      document.querySelectorAll("[data-countdown]").forEach(el => {
        alive = true;
        el.textContent = countdownText(el.dataset.countdown);
      });
      if (!alive) clearInterval(window._cardTimer);
    }, 1000);
  }

  /* ---------- roteador ---------- */
  async function route() {
    closeModal();
    if (window._campaignTimer) clearInterval(window._campaignTimer);
    if (window._cardTimer) clearInterval(window._cardTimer);
    window.scrollTo({ top: 0 });
    const hash = location.hash || "#/";
    const campaignMatch = hash.match(/^#\/campanha\/(.+)$/);
    if (campaignMatch) return pageCampaign(decodeURIComponent(campaignMatch[1]));
    if (hash === "#/minhas-cotas") return pageMyQuotas();
    return pageHome();
  }

  (async function init() {
    try { SETTINGS = await Store.getSettings(); } catch (e) { SETTINGS = {}; }
    document.getElementById("brand-name").textContent = cfg("brandName");
    document.getElementById("brand-city").textContent = String(cfg("city")).toUpperCase();
    document.getElementById("logo-badge").textContent = cfg("brandShort");
    document.getElementById("footer-brand").textContent = cfg("brandName");
    document.getElementById("footer-city").textContent = cfg("city");
    document.title = `${cfg("brandName")} — Sorteios e Rifas Online`;
    const whats = `https://wa.me/${Store.onlyDigits(cfg("whatsapp"))}?text=${encodeURIComponent("Olá! Quero saber mais sobre os sorteios 🍀")}`;
    document.getElementById("footer-whats").href = whats;
    document.getElementById("whats-float").href = whats;
    document.getElementById("footer-insta").href = `https://instagram.com/${cfg("instagram")}`;
    window.addEventListener("hashchange", route);
    route();
  })();
})();
