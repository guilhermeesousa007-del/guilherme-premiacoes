/* ============================================================
   Painel administrador (acesso só com senha)
   - Demonstração: senha definida em config.js
   - Online: e-mail + senha do Supabase Auth
   ============================================================ */
(function () {
  const CFG = window.SITE_CONFIG;
  const app = document.getElementById("admin-app");
  let campaigns = [], orders = [], winners = [], settings = {};
  let tab = "dashboard";
  let orderFilter = "all", orderSearch = "";

  const brl = (cents) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
  const toLocalInput = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
  function closeModal() { document.getElementById("modal-bg").classList.remove("open"); }
  document.getElementById("modal-bg").addEventListener("click", (e) => { if (e.target.id === "modal-bg") closeModal(); });
  document.getElementById("logo-badge").textContent = CFG.brandShort;
  document.getElementById("brand-name").textContent = CFG.brandName.toUpperCase();

  /* ---------- login ---------- */
  function pageLogin() {
    document.getElementById("logout-btn").classList.add("hidden");
    app.innerHTML = `
      <div class="login-box">
        <div class="logo-badge" style="margin:0 auto 14px;width:56px;height:56px;font-size:1.3rem">${esc(CFG.brandShort)}</div>
        <h2 style="font-weight:900">Área do administrador</h2>
        <p class="muted mb">Acesso restrito. ${Store.mode === "online" ? "Entre com seu e-mail e senha." : "Digite sua senha de administrador."}</p>
        <form id="login-form">
          ${Store.mode === "online" ? `<label class="field" style="text-align:left"><span>E-mail</span>
            <input class="input" id="login-email" type="email" required value="${esc(CFG.adminEmail || "")}" autocomplete="username"></label>` : ""}
          <label class="field" style="text-align:left"><span>Senha</span>
            <input class="input" id="login-password" type="password" required autocomplete="current-password" placeholder="••••••••"></label>
          <button class="btn btn-green btn-block" id="login-btn" style="padding:14px">Entrar no painel</button>
        </form>
        <p class="muted mt" style="font-size:.85rem"><a href="index.html" style="color:var(--green);font-weight:700">← Voltar para o site</a></p>
      </div>`;
    document.getElementById("login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("login-btn");
      btn.disabled = true; btn.textContent = "Entrando…";
      try {
        await Store.adminLogin({
          email: Store.mode === "online" ? document.getElementById("login-email").value.trim() : "",
          password: document.getElementById("login-password").value
        });
        await loadAll();
        render();
      } catch (err) {
        toast(err.message || "Não foi possível entrar.", true);
        btn.disabled = false; btn.textContent = "Entrar no painel";
      }
    });
  }

  async function loadAll() {
    [campaigns, orders, winners, settings] = await Promise.all([
      Store.getCampaigns(true),
      Store.adminOrders(),
      Store.getWinners(),
      Store.getSettings().catch(() => ({}))
    ]);
  }

  /* ---------- telas ---------- */
  function statsHtml() {
    const paid = orders.filter((o) => o.status === "paid");
    const pending = orders.filter((o) => o.status === "pending");
    const revenue = paid.reduce((s, o) => s + o.total_cents, 0);
    const pendingValue = pending.reduce((s, o) => s + o.total_cents, 0);
    const quotasPaid = paid.reduce((s, o) => s + o.numbers.length, 0);
    const buyers = new Set(paid.map((o) => o.phone)).size;
    return `<div class="stats">
      <div class="stat"><small>💰 Arrecadado (pago)</small><b class="green">${brl(revenue)}</b></div>
      <div class="stat"><small>⏳ Aguardando pagamento</small><b class="amber">${brl(pendingValue)}</b><span class="muted">${pending.length} pedido(s)</span></div>
      <div class="stat"><small>🎟️ Cotas pagas</small><b>${quotasPaid.toLocaleString("pt-BR")}</b></div>
      <div class="stat"><small>👥 Compradores</small><b class="gold">${buyers.toLocaleString("pt-BR")}</b></div>
      <div class="stat"><small>⚡ Campanhas ativas</small><b>${campaigns.filter((c) => c.status === "active").length}</b></div>
    </div>`;
  }

  function chartHtml() {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() - i);
      const next = new Date(d); next.setDate(next.getDate() + 1);
      const total = orders
        .filter(o => o.status === "paid" && o.paid_at && new Date(o.paid_at) >= d && new Date(o.paid_at) < next)
        .reduce((sum,o) => sum + o.total_cents, 0);
      days.push({ label: d.toLocaleDateString("pt-BR",{weekday:"short"}).replace(".",""), day: d.getDate(), total });
    }
    const max = Math.max(...days.map(d=>d.total), 1);
    return `<div class="panel mb"><h3>📈 Arrecadação dos últimos 7 dias</h3>
      <div class="chart">${days.map(d => `
        <div class="chart-col">
          <span class="val">${d.total ? brl(d.total) : ""}</span>
          <div class="chart-bar" style="height:${Math.max(3, Math.round(d.total/max*100))}%" title="${brl(d.total)}"></div>
          <small>${d.label}<br>${d.day}</small>
        </div>`).join("")}</div></div>`;
  }

  function dashboardHtml() {
    const recent = orders.slice(0, 8);
    return `${statsHtml()}${chartHtml()}
      <div class="panel">
        <h3 class="mb">🧾 Pedidos recentes</h3>
        ${recent.length ? ordersTable(recent, true) : `<p class="muted">Nenhum pedido ainda. Compartilhe o link da campanha para começar a vender! 🍀</p>`}
      </div>`;
  }

  function statusLabel(s) {
    return { paid: "✅ Pago", pending: "⏳ Pendente", cancelled: "❌ Cancelado" }[s] || s;
  }
  function ordersTable(list, compact) {
    return `<div class="table-wrap"><table>
      <thead><tr><th>Pedido</th><th>Comprador</th><th>Campanha</th><th>Cotas</th><th>Valor</th><th>Status</th>${compact ? "" : "<th>Ações</th>"}</tr></thead>
      <tbody>${list.map((o) => `<tr>
        <td><strong>${esc(o.code)}</strong><br><span class="muted">${fmtDate(o.created_at)}</span><br><span class="muted">código: ${esc(o.access_code)}</span></td>
        <td>${esc(o.buyer_name)}<br><a style="color:var(--green);font-weight:600" target="_blank" rel="noopener"
            href="https://wa.me/${Store.onlyDigits(o.phone).length <= 11 ? "55" + Store.onlyDigits(o.phone) : Store.onlyDigits(o.phone)}">📱 ${esc(o.phone)}</a>
            ${o.email ? `<br><span class="muted">${esc(o.email)}</span>` : ""}</td>
        <td>${esc(o.campaign_title || "")}</td>
        <td><strong>${o.numbers.length}</strong><br><button class="btn btn-ghost btn-sm" data-numbers="${o.id}">Ver números</button></td>
        <td><strong>${brl(o.total_cents)}</strong></td>
        <td><span class="status st-${o.status}">${statusLabel(o.status)}</span>
            ${o.paid_at ? `<br><span class="muted">${fmtDate(o.paid_at)}</span>` : ""}</td>
        ${compact ? "" : `<td><div class="actions">
          ${o.status !== "paid" ? `<button class="btn btn-green btn-sm" data-approve="${o.id}">✔ Confirmar Pix</button>` : ""}
          ${o.status !== "cancelled" ? `<button class="btn btn-danger btn-sm" data-cancel="${o.id}">Cancelar</button>` : ""}
          ${o.status === "cancelled" ? `<button class="btn btn-ghost btn-sm" data-reopen="${o.id}">Reabrir</button>` : ""}
        </div></td>`}
      </tr>`).join("")}</tbody></table></div>`;
  }

  function ordersHtml() {
    let list = orders;
    if (orderFilter !== "all") list = list.filter((o) => o.status === orderFilter);
    if (orderSearch) {
      const q = orderSearch.toLowerCase();
      list = list.filter((o) =>
        [o.code, o.buyer_name, o.phone, o.campaign_title, o.access_code].join(" ").toLowerCase().includes(q));
    }
    return `${statsHtml()}
      <div class="toolbar">
        <input class="input" id="order-search" placeholder="🔎 Buscar por nome, WhatsApp, pedido ou código…" value="${esc(orderSearch)}">
        <select class="input" id="order-filter" style="flex:0 0 190px">
          <option value="all" ${orderFilter === "all" ? "selected" : ""}>Todos os status</option>
          <option value="pending" ${orderFilter === "pending" ? "selected" : ""}>⏳ Pendentes</option>
          <option value="paid" ${orderFilter === "paid" ? "selected" : ""}>✅ Pagos</option>
          <option value="cancelled" ${orderFilter === "cancelled" ? "selected" : ""}>❌ Cancelados</option>
        </select>
        <button class="btn btn-ghost" id="export-csv">⬇ Exportar CSV</button>
      </div>
      ${list.length ? ordersTable(list, false) : `<div class="empty">Nenhum pedido encontrado.</div>`}
      <p class="muted mt" style="font-size:.88rem">💡 Ao receber o comprovante no WhatsApp, clique em <strong>“Confirmar Pix”</strong>: as cotas do comprador passam a valer e aparecem como pagas em “Minhas cotas”. Cancelar libera os números.</p>`;
  }

  function campaignsHtml() {
    return `<div class="toolbar"><button class="btn btn-green" id="new-campaign">➕ Nova campanha</button></div>
      ${campaigns.length ? `<div class="grid">${campaigns.map((c) => {
        const sold = (c.sold_paid || 0) + (c.sold_pending || 0);
        const pct = Math.min(100, Math.round((sold / c.total_quotas) * 100));
        const revenue = orders.filter((o) => o.campaign_id === c.id && o.status === "paid").reduce((s, o) => s + o.total_cents, 0);
        return `<article class="card"><div class="campaign-body">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:start">
            <h3>${esc(c.title)}</h3><span class="status st-${c.status}">${{ active: "Ativa", finished: "Concluída", draft: "Rascunho" }[c.status] || c.status}</span>
          </div>
          <p class="draw">🏆 ${Store.campaignPrizes(c).map((pr,i)=>`${["🥇","🥈","🥉"][i]||"🏅"} ${esc(pr)}`).join(" • ")}<br>${brl(c.price_cents)}/cota • mín. ${c.min_quotas}<br>
          ${c.type === "menor_cota"
            ? `⏰ <strong>MENOR COTA</strong>: ${fmtDate(c.starts_at)} → ${fmtDate(c.ends_at)}<br>🥇 Menor paga até agora: <strong>${c.lowest_paid_number != null ? Store.padNumber(c.lowest_paid_number, c.total_quotas) : "—"}</strong>${c.lowest_holder ? " (" + esc(c.lowest_holder) + ")" : ""}`
            : `🗓️ Sorteio: ${fmtDate(c.draw_date)}`}</p>
          <div class="progress"><div style="width:${pct}%"></div></div>
          <div class="progress-meta"><span>${pct}% • ${(c.sold_paid || 0).toLocaleString("pt-BR")} pagas</span><span>${brl(revenue)}</span></div>
          <div class="actions">
            <button class="btn btn-ghost btn-sm" data-edit-campaign="${c.id}">✏️ Editar</button>
            <button class="btn btn-ghost btn-sm" data-duplicate-campaign="${c.id}">📋 Duplicar</button>
            <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener"
               href="https://wa.me/?text=${encodeURIComponent("🍀 " + c.title + " — prêmio " + c.prize + "! Participa aqui: " + location.origin + location.pathname.replace("admin.html","") + "#/campanha/" + c.id)}">💬 Divulgar</a>
            <button class="btn btn-gold btn-sm" data-draw="${c.id}">${c.type === "menor_cota" ? "🥇 Apurar menor cota" : "🎲 Sortear"}</button>
            <button class="btn btn-danger btn-sm" data-delete-campaign="${c.id}">Excluir</button>
          </div>
        </div></article>`;
      }).join("")}</div>` : `<div class="empty">Nenhuma campanha. Crie a primeira! ⚡</div>`}`;
  }

  function campaignFormHtml(c) {
    c = c || { title: "", prize: "", description: "", image_url: "", price_cents: 50, total_quotas: 10000, min_quotas: 10, draw_date: "", type: "normal", starts_at: "", ends_at: "", status: "active" };
    return `<h3>${c.id ? "✏️ Editar campanha" : "➕ Nova campanha"}</h3>
      <p class="sub">Preencha os dados. A campanha aparece no site conforme o status.</p>
      <form id="campaign-form">
        <label class="field"><span>Título da campanha</span>
          <input class="input" id="cf-title" required value="${esc(c.title)}" placeholder="Ex.: Relâmpago R$ 1.000 no Pix"></label>
        <label class="field"><span>Tipo de sorteio</span>
          <select class="input" id="cf-type">
            <option value="normal" ${c.type !== "menor_cota" ? "selected" : ""}>🎲 Normal (sorteio na data marcada)</option>
            <option value="menor_cota" ${c.type === "menor_cota" ? "selected" : ""}>🥇 Menor Cota (janela de horário — menor número ganha)</option>
          </select></label>
        <div class="field" style="margin-bottom:12px">
          <span style="display:block;font-size:.85rem;font-weight:700;color:var(--muted);margin-bottom:6px">🏆 Prêmios por colocação — só o principal ou vários lugares, você decide</span>
          <div id="cf-prizes"></div>
          <button type="button" class="btn btn-ghost btn-sm" id="cf-add-prize">➕ Adicionar lugar (2º, 3º…)</button>
          <p class="muted" style="font-size:.84rem;margin-top:7px">Na Menor Cota: 1º = menor número, 2º = segundo menor de outro comprador, e assim por diante.</p>
        </div>
        <div class="form-grid">
          <label class="field"><span>Valor da cota (R$)</span>
            <input class="input" id="cf-price" required type="number" step="0.01" min="0.01" value="${(c.price_cents / 100).toFixed(2)}"></label>
          <label class="field"><span>Total de cotas</span>
            <input class="input" id="cf-total" required type="number" min="10" step="1" value="${c.total_quotas}"></label>
          <label class="field"><span>Compra mínima (cotas)</span>
            <input class="input" id="cf-min" required type="number" min="1" step="1" value="${c.min_quotas}"></label>
          <label class="field"><span>Data e hora do sorteio (tipo normal)</span>
            <input class="input" id="cf-date" type="datetime-local" value="${toLocalInput(c.draw_date)}"></label>
        </div>
        <div class="form-grid" id="cf-window">
          <label class="field"><span>🥇 Menor Cota — vendas abrem</span>
            <input class="input" id="cf-starts" type="datetime-local" value="${toLocalInput(c.starts_at)}"></label>
          <label class="field"><span>🥇 Menor Cota — vendas encerram</span>
            <input class="input" id="cf-ends" type="datetime-local" value="${toLocalInput(c.ends_at)}"></label>
        </div>
        <p class="muted mb" style="font-size:.87rem">Exemplo Menor Cota: abre hoje às 12:00, encerra às 14:00. Ao encerrar, ganha o dono do menor número pago (ex.: 0017).</p>
        <label class="field"><span>🐢 Liberação dos números menores</span>
          <select class="input" id="cf-low-release">
            <option value="normal" ${!c.low_release || c.low_release==="normal" ? "selected" : ""}>Normal (recomendado) — baixinhos só perto do fim</option>
            <option value="suave" ${c.low_release==="suave" ? "selected" : ""}>Suave — libera um pouco mais cedo</option>
            <option value="forte" ${c.low_release==="forte" ? "selected" : ""}>Forte — segura os menores até o finalzinho</option>
            <option value="off" ${c.low_release==="off" ? "selected" : ""}>Desligado — qualquer número pode sair a qualquer hora</option>
          </select></label>
        <p class="muted mb" style="font-size:.87rem">Com a liberação gradual, no começo só saem números mais altos e o piso vai descendo com o tempo — assim um número tipo 0017 não sai logo de primeira e a disputa fica aberta até encerrar.</p>
        <label class="field"><span>Status</span>
          <select class="input" id="cf-status">
            <option value="active" ${c.status === "active" ? "selected" : ""}>🟢 Ativa (vendendo)</option>
            <option value="draft" ${c.status === "draft" ? "selected" : ""}>🟡 Rascunho (oculta)</option>
            <option value="finished" ${c.status === "finished" ? "selected" : ""}>⚫ Concluída</option>
          </select></label>
        <label class="field"><span>URL da imagem (opcional)</span>
          <input class="input" id="cf-image" value="${esc(c.image_url || "")}" placeholder="https://… (sem imagem, usamos arte automática)"></label>
        <label class="field"><span>Descrição / regulamento</span>
          <textarea class="input" id="cf-desc" rows="6" placeholder="Regras, como será o sorteio, prazo de pagamento do prêmio…">${esc(c.description || "")}</textarea></label>
        <button class="btn btn-green btn-block" style="padding:14px">Salvar campanha</button>
        <button type="button" class="btn btn-ghost btn-block mt" id="cf-cancel">Cancelar</button>
      </form>`;
  }

  function winnersHtml() {
    return `<div class="panel mb">
        <h3 class="mb">🏆 Publicar ganhador</h3>
        <form id="winner-form">
          <div class="form-grid">
            <label class="field"><span>Nome do ganhador</span><input class="input" id="wf-name" required placeholder="Nome"></label>
            <label class="field"><span>Campanha</span>
              <select class="input" id="wf-campaign">${campaigns.map((c) => `<option>${esc(c.title)}</option>`).join("")}</select></label>
            <label class="field"><span>Número da sorte</span><input class="input" id="wf-number" required placeholder="Ex.: 047578"></label>
            <label class="field"><span>Telefone (será mascarado)</span><input class="input" id="wf-phone" placeholder="(99) 99999-9999"></label>
          </div>
          <button class="btn btn-gold">Publicar ganhador</button>
        </form>
      </div>
      ${winners.length ? `<div class="grid">${winners.map((w) => `
        <article class="card winner-card"><div class="avatar">🏆</div><div style="flex:1">
          <h4>${w.place ? (["🥇","🥈","🥉"][w.place-1] || "🏅") + " " + w.place + "º lugar — " : ""}${esc(w.name)}</h4><p>${esc(w.campaign_title)}${w.prize ? " • " + esc(w.prize) : ""}</p>
          <p>Número: <span class="lucky">${esc(w.lucky_number)}</span> • ${fmtDate(w.draw_date)}</p>
          <button class="btn btn-danger btn-sm mt" data-delete-winner="${w.id}">Excluir</button>
        </div></article>`).join("")}</div>`
        : `<div class="empty">Nenhum ganhador publicado ainda.</div>`}`;
  }

  function settingsHtml() {
    const val = (k) => esc(settings[k] || CFG[k] || "");
    return `<div class="panel" style="max-width:640px">
      <h3 class="mb">⚙️ Configurações do site</h3>
      <form id="settings-form">
        <label class="field"><span>Nome da marca</span><input class="input" id="sf-brand" value="${val("brandName")}"></label>
        <div class="form-grid">
          <label class="field"><span>WhatsApp (DDI+DDD+número)</span><input class="input" id="sf-whats" value="${val("whatsapp")}"></label>
          <label class="field"><span>Instagram (sem @)</span><input class="input" id="sf-insta" value="${val("instagram")}"></label>
          <label class="field"><span>Chave Pix</span><input class="input" id="sf-pixkey" value="${val("pixKey")}"></label>
          <label class="field"><span>Nome do recebedor Pix</span><input class="input" id="sf-pixname" value="${val("pixName")}"></label>
          <label class="field"><span>Cidade do recebedor</span><input class="input" id="sf-pixcity" value="${val("pixCity")}"></label>
          <label class="field"><span>Cidade exibida no site</span><input class="input" id="sf-city" value="${val("city")}"></label>
        </div>
        <button class="btn btn-green">Salvar configurações</button>
      </form>
      <hr style="border-color:var(--line);margin:22px 0">
      <h3 class="mb">🔐 Segurança</h3>
      ${Store.mode === "online"
        ? `<p class="muted">Você está no <strong>modo online</strong>: o login usa e-mail e senha reais (Supabase Auth) e só você acessa este painel. Para trocar a senha, use o painel do Supabase → Authentication → Users.</p>`
        : `<p class="muted">Você está no <strong>modo demonstração</strong>: a senha fica no arquivo <code>config.js</code> e os dados só neste navegador. <strong>Troque a senha temporária</strong> e conecte o Supabase (guia no README) antes de vender de verdade — no GitHub Pages sozinho não existe banco de dados nem senha realmente secreta.</p>
           <div class="actions mt">
             <button class="btn btn-ghost btn-sm" id="backup-export">⬇ Baixar backup (JSON)</button>
             <label class="btn btn-ghost btn-sm" style="cursor:pointer">⬆ Restaurar backup<input type="file" id="backup-import" accept=".json" hidden></label>
           </div>`}
    </div>`;
  }

  function render() {
    document.getElementById("logout-btn").classList.remove("hidden");
    const tabs = [
      ["dashboard", "📊 Resumo"], ["orders", "🧾 Pedidos"], ["campaigns", "⚡ Campanhas"],
      ["winners", "🏆 Ganhadores"], ["settings", "⚙️ Configurações"]
    ];
    app.innerHTML = `
      ${Store.mode === "demo" ? `<div class="demo-banner">⚠️ <strong>Modo demonstração</strong> — dados salvos só neste navegador. Siga o README para conectar o banco gratuito (Supabase) e vender para todo mundo pelo mesmo site.</div>` : ""}
      <div class="tabs">${tabs.map(([id, label]) => `<button class="tab ${tab === id ? "sel" : ""}" data-tab="${id}">${label}</button>`).join("")}</div>
      <div id="tab-content">${
        tab === "dashboard" ? dashboardHtml() :
        tab === "orders" ? ordersHtml() :
        tab === "campaigns" ? campaignsHtml() :
        tab === "winners" ? winnersHtml() : settingsHtml()
      }</div>`;
    bind();
  }

  async function refresh() { await loadAll(); render(); }

  function bind() {
    document.querySelectorAll("[data-tab]").forEach((b) =>
      b.addEventListener("click", () => { tab = b.dataset.tab; render(); }));

    document.querySelectorAll("[data-numbers]").forEach((b) => b.addEventListener("click", () => {
      const o = orders.find((x) => String(x.id) === b.dataset.numbers);
      if (!o) return;
      openModal(`<h3>🎲 Números do pedido ${esc(o.code)}</h3>
        <p class="sub">${esc(o.buyer_name)} • ${esc(o.campaign_title || "")} • ${statusLabel(o.status)}</p>
        <div class="numbers">${[...o.numbers].sort((a, b2) => a - b2).map((n) => `<span class="num ${o.status}">${Store.padNumber(n, o.total_quotas || 10000)}</span>`).join("")}</div>
        <button class="btn btn-ghost btn-block mt" onclick="document.getElementById('modal-bg').classList.remove('open')">Fechar</button>`);
    }));

    const setStatus = async (id, status, msg) => {
      try { await Store.setOrderStatus(id, status); toast(msg); await refresh(); }
      catch (e) { toast(e.message || "Erro ao atualizar.", true); }
    };
    document.querySelectorAll("[data-approve]").forEach((b) =>
      b.addEventListener("click", () => setStatus(b.dataset.approve, "paid", "Pix confirmado! Cotas valendo. ✅")));
    document.querySelectorAll("[data-cancel]").forEach((b) =>
      b.addEventListener("click", () => { if (confirm("Cancelar este pedido e liberar os números?")) setStatus(b.dataset.cancel, "cancelled", "Pedido cancelado."); }));
    document.querySelectorAll("[data-reopen]").forEach((b) =>
      b.addEventListener("click", () => setStatus(b.dataset.reopen, "pending", "Pedido reaberto como pendente.")));

    const search = document.getElementById("order-search");
    if (search) search.addEventListener("input", () => {
      orderSearch = search.value;
      const pos = search.selectionStart;
      render();
      const again = document.getElementById("order-search");
      again.focus(); again.setSelectionRange(pos, pos);
    });
    const filter = document.getElementById("order-filter");
    if (filter) filter.addEventListener("change", () => { orderFilter = filter.value; render(); });
    const exportBtn = document.getElementById("export-csv");
    if (exportBtn) exportBtn.addEventListener("click", () => {
      const rows = [["Pedido", "Data", "Comprador", "WhatsApp", "E-mail", "Campanha", "Qtd cotas", "Valor R$", "Status", "Numeros"]];
      orders.forEach((o) => rows.push([o.code, fmtDate(o.created_at), o.buyer_name, o.phone, o.email || "",
        o.campaign_title || "", o.numbers.length, (o.total_cents / 100).toFixed(2).replace(".", ","), o.status,
        [...o.numbers].sort((a, b) => a - b).map((n) => Store.padNumber(n, o.total_quotas || 10000)).join(" ")]));
      const csv = "\uFEFF" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = "pedidos-rifa.csv";
      a.click();
      URL.revokeObjectURL(a.href);
    });

    const newBtn = document.getElementById("new-campaign");
    if (newBtn) newBtn.addEventListener("click", () => { openModal(campaignFormHtml(null)); bindCampaignForm(null); });
    document.querySelectorAll("[data-edit-campaign]").forEach((b) => b.addEventListener("click", () => {
      const c = campaigns.find((x) => String(x.id) === b.dataset.editCampaign);
      openModal(campaignFormHtml(c));
      bindCampaignForm(c);
    }));
    document.querySelectorAll("[data-duplicate-campaign]").forEach((b) => b.addEventListener("click", async () => {
      const c = campaigns.find((x) => String(x.id) === b.dataset.duplicateCampaign);
      if (!c) return;
      try {
        const copy = { ...c, id: null, title: c.title + " (cópia)", status: "draft" };
        if (copy.type === "menor_cota") {
          const now = Date.now();
          copy.starts_at = new Date(now + 3600e3).toISOString();
          copy.ends_at = new Date(now + 3*3600e3).toISOString();
        }
        await Store.saveCampaign(copy);
        toast("Campanha duplicada como rascunho. Edite o horário e ative! 📋");
        await refresh();
      } catch (e) { toast(e.message || "Erro ao duplicar.", true); }
    }));
    document.querySelectorAll("[data-delete-campaign]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Excluir esta campanha e seus pedidos? Essa ação não tem volta.")) return;
      try { await Store.deleteCampaign(b.dataset.deleteCampaign); toast("Campanha excluída."); await refresh(); }
      catch (e) { toast(e.message || "Erro ao excluir.", true); }
    }));
    document.querySelectorAll("[data-draw]").forEach((b) => b.addEventListener("click", () => drawModal(b.dataset.draw)));

    const winnerForm = document.getElementById("winner-form");
    if (winnerForm) winnerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const phone = Store.onlyDigits(document.getElementById("wf-phone").value);
      try {
        await Store.saveWinner({
          name: document.getElementById("wf-name").value,
          campaign_title: document.getElementById("wf-campaign").value,
          lucky_number: document.getElementById("wf-number").value,
          phone_masked: phone ? `(${phone.slice(-11, -9)}) ****-${phone.slice(-4)}` : ""
        });
        toast("Ganhador publicado! 🏆");
        await refresh();
      } catch (err) { toast(err.message || "Erro ao publicar.", true); }
    });
    document.querySelectorAll("[data-delete-winner]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Excluir este ganhador da página?")) return;
      try { await Store.deleteWinner(b.dataset.deleteWinner); await refresh(); }
      catch (e) { toast(e.message || "Erro.", true); }
    }));

    const settingsForm = document.getElementById("settings-form");
    if (settingsForm) settingsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await Store.saveSettings({
          brandName: document.getElementById("sf-brand").value.trim(),
          whatsapp: Store.onlyDigits(document.getElementById("sf-whats").value),
          instagram: document.getElementById("sf-insta").value.trim().replace("@", ""),
          pixKey: document.getElementById("sf-pixkey").value.trim(),
          pixName: document.getElementById("sf-pixname").value.trim(),
          pixCity: document.getElementById("sf-pixcity").value.trim(),
          city: document.getElementById("sf-city").value.trim()
        });
        toast("Configurações salvas! ✅");
        await refresh();
      } catch (err) { toast(err.message || "Erro ao salvar.", true); }
    });
    const backupExport = document.getElementById("backup-export");
    if (backupExport) backupExport.addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([Store.exportDemo()], { type: "application/json" }));
      a.download = "backup-rifa.json";
      a.click();
      URL.revokeObjectURL(a.href);
    });
    const backupImport = document.getElementById("backup-import");
    if (backupImport) backupImport.addEventListener("change", async () => {
      const file = backupImport.files[0];
      if (!file) return;
      try { Store.importDemo(await file.text()); toast("Backup restaurado!"); await refresh(); }
      catch (e) { toast(e.message || "Arquivo inválido.", true); }
    });
  }

  function bindCampaignForm(existing) {
    const prizesBox = document.getElementById("cf-prizes");
    let prizes = existing ? [...Store.campaignPrizes(existing)] : [""];
    if (!prizes.length) prizes = [""];
    function renderPrizes() {
      prizesBox.innerHTML = prizes.map((prize, i) => `
        <div class="prize-row">
          <span class="place-label">${["🥇","🥈","🥉"][i] || "🏅"} ${i+1}º</span>
          <input class="input cf-prize-input" data-index="${i}" value="${esc(prize)}" placeholder="${i===0 ? "Prêmio principal — ex.: R$ 300,00 no Pix" : `Prêmio do ${i+1}º lugar`}">
          ${prizes.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-remove-prize="${i}">✕</button>` : ""}
        </div>`).join("");
      prizesBox.querySelectorAll(".cf-prize-input").forEach(input =>
        input.addEventListener("input", () => { prizes[Number(input.dataset.index)] = input.value; }));
      prizesBox.querySelectorAll("[data-remove-prize]").forEach(btn =>
        btn.addEventListener("click", () => { prizes.splice(Number(btn.dataset.removePrize), 1); renderPrizes(); }));
    }
    renderPrizes();
    document.getElementById("cf-add-prize").addEventListener("click", () => {
      if (prizes.length >= 20) { toast("Máximo de 20 lugares.", true); return; }
      prizes.push("");
      renderPrizes();
      const inputs = prizesBox.querySelectorAll(".cf-prize-input");
      inputs[inputs.length - 1].focus();
    });
    document.getElementById("cf-cancel").addEventListener("click", closeModal);
    document.getElementById("campaign-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const dateValue = document.getElementById("cf-date").value;
      const type = document.getElementById("cf-type").value;
      const startsValue = document.getElementById("cf-starts").value;
      const endsValue = document.getElementById("cf-ends").value;
      if (!prizes.map(x => x.trim()).filter(Boolean).length) {
        toast("Informe pelo menos o prêmio principal.", true);
        return;
      }
      if (type === "menor_cota" && (!startsValue || !endsValue || new Date(endsValue) <= new Date(startsValue))) {
        toast("Na Menor Cota, informe abertura e encerramento válidos (encerramento depois da abertura).", true);
        return;
      }
      try {
        await Store.saveCampaign({
          id: existing ? existing.id : null,
          title: document.getElementById("cf-title").value,
          prize: prizes.filter(Boolean)[0] || "",
          prizes: prizes.map(x => x.trim()).filter(Boolean),
          price_cents: Math.round(parseFloat(document.getElementById("cf-price").value.replace(",", ".")) * 100),
          total_quotas: document.getElementById("cf-total").value,
          min_quotas: document.getElementById("cf-min").value,
          draw_date: dateValue ? new Date(dateValue).toISOString() : null,
          type,
          low_release: document.getElementById("cf-low-release").value,
          starts_at: startsValue ? new Date(startsValue).toISOString() : null,
          ends_at: endsValue ? new Date(endsValue).toISOString() : null,
          status: document.getElementById("cf-status").value,
          image_url: document.getElementById("cf-image").value.trim(),
          description: document.getElementById("cf-desc").value
        });
        closeModal();
        toast("Campanha salva! ⚡");
        await refresh();
      } catch (err) { toast(err.message || "Erro ao salvar campanha.", true); }
    });
  }

  function showDrawWinner(c, number, order) {
      const box = document.getElementById("draw-result");
      if (!order) {
        box.innerHTML = `<div class="empty">O número <strong>${Store.padNumber(number, c.total_quotas)}</strong> não pertence a nenhuma cota paga. 😕<br>Confira o regulamento (ex.: vale o próximo número vendido).</div>`;
        return;
      }
      box.innerHTML = `<div class="access-code"><div>🏆 GANHADOR</div>
        <b style="letter-spacing:.08em">${esc(order.buyer_name)}</b>
        <div>Número da sorte: <strong>${Store.padNumber(number, c.total_quotas)}</strong></div>
        <div class="muted">WhatsApp: ${esc(order.phone)} • Pedido ${esc(order.code)}</div></div>
        <div class="actions" style="justify-content:center">
          <button class="btn btn-gold btn-sm" id="draw-publish">Publicar na página de ganhadores</button>
          <a class="btn btn-green btn-sm" target="_blank" rel="noopener"
             href="https://wa.me/${Store.onlyDigits(order.phone).length <= 11 ? "55" + Store.onlyDigits(order.phone) : Store.onlyDigits(order.phone)}?text=${encodeURIComponent(`Parabéns, ${order.buyer_name}! 🎉 Você ganhou a campanha "${c.title}" com o número ${Store.padNumber(number, c.total_quotas)}!`)}">Avisar no WhatsApp</a>
        </div>`;
      document.getElementById("draw-publish").addEventListener("click", async () => {
        const phone = Store.onlyDigits(order.phone);
        try {
          await Store.saveWinner({
            name: order.buyer_name,
            campaign_title: c.title,
            lucky_number: Store.padNumber(number, c.total_quotas),
            phone_masked: phone ? `(${phone.slice(-11, -9)}) ****-${phone.slice(-4)}` : "",
            place: 1,
            prize: Store.campaignPrizes(c)[0] || ""
          });
          if (c.type === "menor_cota") {
            await Store.saveCampaign({ ...c, status: "finished" });
          }
          toast("Ganhador publicado! 🏆");
          closeModal();
          tab = "winners";
          await refresh();
        } catch (e) { toast(e.message || "Erro ao publicar.", true); }
      });
  }

  function showDrawWinners(c, winners) {
    const prizes = Store.campaignPrizes(c);
    const box = document.getElementById("draw-result");
    box.innerHTML = `<div class="podium">${winners.map(w => `
      <div class="podium-row ${w.place===1?"first":""}">
        <span class="podium-medal">${["🥇","🥈","🥉"][w.place-1] || "🏅"}</span>
        <div style="flex:1">
          <div class="podium-place">${w.place}º lugar • ${esc(prizes[w.place-1] || "")}</div>
          <div class="podium-prize">${esc(w.order.buyer_name)}</div>
          <div class="muted" style="font-size:.87rem">Número <strong>${Store.padNumber(w.number, c.total_quotas)}</strong> • WhatsApp ${esc(w.order.phone)}</div>
        </div>
        <a class="btn btn-green btn-sm" target="_blank" rel="noopener"
           href="https://wa.me/${Store.onlyDigits(w.order.phone).length <= 11 ? "55" + Store.onlyDigits(w.order.phone) : Store.onlyDigits(w.order.phone)}?text=${encodeURIComponent(`Parabéns, ${w.order.buyer_name}! 🎉 Você ficou em ${w.place}º lugar na campanha "${c.title}" com o número ${Store.padNumber(w.number, c.total_quotas)} e ganhou ${prizes[w.place-1] || ""}!`)}">Avisar</a>
      </div>`).join("")}</div>
      ${winners.length < prizes.length ? `<p class="muted mb">⚠️ Só ${winners.length} comprador(es) com cotas pagas para ${prizes.length} lugares.</p>` : ""}
      <button class="btn btn-gold btn-block" id="draw-publish-all">🏆 Publicar todos os ganhadores</button>`;
    document.getElementById("draw-publish-all").addEventListener("click", async () => {
      try {
        for (const w of winners) {
          const phone = Store.onlyDigits(w.order.phone);
          await Store.saveWinner({
            name: w.order.buyer_name,
            campaign_title: c.title,
            lucky_number: Store.padNumber(w.number, c.total_quotas),
            phone_masked: phone ? `(${phone.slice(-11, -9)}) ****-${phone.slice(-4)}` : "",
            place: w.place,
            prize: prizes[w.place-1] || ""
          });
        }
        await Store.saveCampaign({ ...c, status: "finished" });
        toast("Ganhadores publicados! 🏆");
        closeModal();
        tab = "winners";
        await refresh();
      } catch (e) { toast(e.message || "Erro ao publicar.", true); }
    });
  }

  function drawModal(campaignId) {
    const c = campaigns.find((x) => String(x.id) === String(campaignId));
    if (c.type === "menor_cota") {
      openModal(`<h3>🥇 Apuração Menor Cota — ${esc(c.title)}</h3>
        <p class="sub">Janela: ${fmtDate(c.starts_at)} → ${fmtDate(c.ends_at)}.<br>
        ${Store.campaignPrizes(c).length > 1
          ? `Serão apurados os <strong>${Store.campaignPrizes(c).length} lugares</strong>: 1º = menor número, 2º = segundo menor de outro comprador, e assim por diante.`
          : "Ganha o dono do <strong>menor número entre as cotas pagas</strong>."}
        Confira se todos os Pix recebidos já foram confirmados em Pedidos antes de apurar.</p>
        <button class="btn btn-gold btn-block" id="draw-lowest" style="padding:15px">🥇 Apurar ${Store.campaignPrizes(c).length > 1 ? "todos os lugares" : "menor cota"} agora</button>
        <div id="draw-result" class="mt"></div>
        <button class="btn btn-ghost btn-block mt" onclick="document.getElementById('modal-bg').classList.remove('open')">Fechar</button>`);
      document.getElementById("draw-lowest").addEventListener("click", async () => {
        try {
          const winners = await Store.lowestWinners(c.id, Store.campaignPrizes(c).length);
          showDrawWinners(c, winners);
        } catch (e) { toast(e.message, true); }
      });
      return;
    }
    openModal(`<h3>🎲 Sorteio — ${esc(c.title)}</h3>
      <p class="sub">Use uma das opções abaixo. Só participam cotas <strong>pagas</strong>.</p>
      <label class="field"><span>Opção 1 — número sorteado (ex.: Loteria Federal)</span>
        <input class="input" id="draw-number" inputmode="numeric" placeholder="Digite o número sorteado"></label>
      <button class="btn btn-gold btn-block" id="draw-find">🔎 Encontrar o dono do número</button>
      <hr style="border-color:var(--line);margin:20px 0">
      <p style="font-weight:800" class="mb">Opção 2 — sortear entre as cotas pagas${Store.campaignPrizes(c).length > 1 ? ` (${Store.campaignPrizes(c).length} lugares, compradores diferentes)` : ""}</p>
      <button class="btn btn-green btn-block" id="draw-random">🎲 Sortear agora</button>
      <div id="draw-result" class="mt"></div>
      <button class="btn btn-ghost btn-block mt" onclick="document.getElementById('modal-bg').classList.remove('open')">Fechar</button>`);

    const showWinner = (number, order) => showDrawWinner(c, number, order);
    document.getElementById("draw-find").addEventListener("click", async () => {
      const raw = document.getElementById("draw-number").value.replace(/\D/g, "");
      if (!raw) { toast("Digite o número sorteado.", true); return; }
      const number = parseInt(raw, 10) % c.total_quotas;
      const owner = await Store.findNumberOwner(c.id, number);
      showWinner(number, owner);
    });
    document.getElementById("draw-random").addEventListener("click", async () => {
      try {
        const winners = await Store.drawWinners(c.id, Store.campaignPrizes(c).length);
        showDrawWinners(c, winners);
      } catch (e) { toast(e.message, true); }
    });
  }

  document.getElementById("logout-btn").addEventListener("click", async () => {
    await Store.adminLogout();
    pageLogin();
  });

  (async function init() {
    if (await Store.isAdmin()) {
      try { await loadAll(); render(); return; } catch (e) { /* volta ao login */ }
    }
    pageLogin();
  })();
})();
