/* ============================================================
   Camada de dados
   - MODO DEMONSTRAÇÃO: dados no localStorage do navegador.
   - MODO ONLINE: Supabase (banco real, compartilhado entre todos).
   A interface (app.js / admin.js) usa só as funções abaixo.
   ============================================================ */
(function () {
  const CFG = window.SITE_CONFIG;
  const online = Boolean(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
  const sb = online ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey) : null;
  const DB_KEY = "gp_db_v1";
  const SESSION_KEY = "gp_admin_session";

  /* ---------- utilidades ---------- */
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const onlyDigits = (s) => String(s || "").replace(/\D/g, "");
  // Normaliza telefone BR: remove o 55 inicial se a pessoa digitar com DDI
  const normalizePhone = (s) => {
    const d = onlyDigits(s);
    return d.length > 11 && d.startsWith("55") ? d.slice(2) : d;
  };
  function accessCode() {
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let out = "";
    const buf = new Uint32Array(6);
    crypto.getRandomValues(buf);
    buf.forEach((n) => (out += chars[n % chars.length]));
    return out;
  }
  function padNumber(n, total) {
    const len = Math.max(4, String(total - 1).length);
    return String(n).padStart(len, "0");
  }
  async function sha256(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /* ---------- banco local (demonstração) ---------- */
  function seed() {
    const now = Date.now();
    return {
      campaigns: [
        {
          id: "camp-exemplo-1",
          title: "Relâmpago R$ 1.000 no Pix",
          prize: "R$ 1.000,00 no Pix",
          description:
            "Exemplo de campanha — edite ou exclua no painel administrador.\n\n" +
            "🎯 Sorteio pela Loteria Federal na data marcada.\n" +
            "💸 Prêmio pago via Pix em até 24h após o sorteio.\n" +
            "🍀 Quanto mais cotas, mais chances de ganhar!",
          image_url: "",
          price_cents: 50,
          total_quotas: 10000,
          min_quotas: 10,
          draw_date: new Date(now + 7 * 864e5).toISOString(),
          type: "normal",
          starts_at: null,
          ends_at: null,
          status: "active",
          created_at: new Date(now).toISOString()
        },
        {
          id: "camp-exemplo-2",
          title: "Pix de R$ 500 toda semana",
          prize: "R$ 500,00 no Pix",
          description:
            "Segunda campanha de exemplo, com cota ainda menor para começar.\n\n" +
            "Edite título, prêmio, valor da cota e data no painel administrador.",
          image_url: "",
          price_cents: 25,
          total_quotas: 5000,
          min_quotas: 20,
          draw_date: new Date(now + 14 * 864e5).toISOString(),
          type: "normal",
          starts_at: null,
          ends_at: null,
          status: "active",
          created_at: new Date(now).toISOString()
        }
        ,
        {
          id: "camp-menor-cota",
          title: "Menor Cota Relâmpago R$ 300",
          prize: "R$ 300,00 no Pix",
          prizes: ["R$ 300,00 no Pix", "R$ 100,00 no Pix", "R$ 50,00 no Pix"],
          description:
            "🏆 SORTEIO DE MENOR COTA\n\n" +
            "⏰ Vendas abertas só dentro do horário da campanha (ex.: das 12h às 14h).\n" +
            "🎲 Seus números são gerados aleatoriamente na compra.\n" +
            "🥇 Quando fechar, ganha quem tiver o MENOR número entre as cotas pagas. Exemplo: se a menor cota vendida foi a 0017, o dono dela leva o prêmio!\n" +
            "💸 Prêmio pago via Pix logo após a apuração.\n\n" +
            "Exemplo de campanha — edite horário, prêmio e valores no painel administrador.",
          image_url: "",
          price_cents: 50,
          total_quotas: 10000,
          min_quotas: 10,
          draw_date: new Date(now + 2 * 3600e3).toISOString(),
          type: "menor_cota",
          low_release: "normal",
          starts_at: new Date(now - 5 * 60e3).toISOString(),
          ends_at: new Date(now + 2 * 3600e3).toISOString(),
          status: "active",
          created_at: new Date(now).toISOString()
        }
      ],
      orders: [],
      winners: [],
      settings: {}
    };
  }
  function loadDb() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignora */ }
    const db = seed();
    saveDb(db);
    return db;
  }
  function saveDb(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }

  function expireOldOrders(db) {
    const now = Date.now();
    let changed = false;
    db.orders.forEach((o) => {
      if (o.status === "pending" && o.expires_at && new Date(o.expires_at).getTime() < now) {
        o.status = "cancelled";
        o.cancel_reason = "Prazo de pagamento expirado";
        changed = true;
      }
    });
    if (changed) saveDb(db);
  }
  function withStats(db, campaign) {
    const orders = db.orders.filter((o) => o.campaign_id === campaign.id);
    const paid = orders.filter((o) => o.status === "paid");
    const pending = orders.filter((o) => o.status === "pending");
    let lowest = null, lowestHolder = null;
    paid.forEach((o) => o.numbers.forEach((n) => {
      if (lowest === null || n < lowest) { lowest = n; lowestHolder = o.buyer_name; }
    }));
    return {
      ...campaign,
      sold_paid: paid.reduce((s, o) => s + o.numbers.length, 0),
      sold_pending: pending.reduce((s, o) => s + o.numbers.length, 0),
      buyers_paid: new Set(paid.map((o) => o.phone)).size,
      lowest_paid_number: lowest,
      lowest_holder: lowestHolder
    };
  }
  function takenNumbers(db, campaignId) {
    const taken = new Set();
    db.orders
      .filter((o) => o.campaign_id === campaignId && (o.status === "paid" || o.status === "pending"))
      .forEach((o) => o.numbers.forEach((n) => taken.add(n)));
    return taken;
  }
  /* Liberação gradual dos números menores (Menor Cota):
     no começo da janela só saem números mais altos; o piso vai
     descendo com o tempo e os números bem baixinhos (tipo 0017)
     só são liberados perto do encerramento. */
  function lowNumberFloor(campaign, nowMs) {
    if (!campaign || campaign.type !== "menor_cota") return 0;
    const mode = campaign.low_release || "normal";
    if (mode === "off" || !campaign.starts_at || !campaign.ends_at) return 0;
    const start = new Date(campaign.starts_at).getTime();
    const end = new Date(campaign.ends_at).getTime();
    if (end <= start) return 0;
    const progress = Math.min(1, Math.max(0, ((nowMs || Date.now()) - start) / (end - start)));
    const presets = {
      suave: { start: 0.10, curve: 1.5 },
      normal: { start: 0.25, curve: 2 },
      forte: { start: 0.50, curve: 2.5 }
    };
    const preset = presets[mode] || presets.normal;
    return Math.floor(campaign.total_quotas * preset.start * Math.pow(1 - progress, preset.curve));
  }

  function drawRandomNumbers(total, qty, taken, floor) {
    if (qty > total - taken.size) throw new Error("Não há cotas suficientes disponíveis nesta campanha.");
    let min = Math.max(0, Math.min(floor || 0, total - 1));
    // Se não houver números livres suficientes acima do piso, relaxa o piso.
    const freeAbove = (limit) => {
      let takenAbove = 0;
      taken.forEach((n) => { if (n >= limit) takenAbove++; });
      return (total - limit) - takenAbove;
    };
    while (min > 0 && freeAbove(min) < qty) min = Math.floor(min / 2);
    const chosen = new Set();
    const span = total - min;
    const buf = new Uint32Array(Math.max(qty * 2, 32));
    while (chosen.size < qty) {
      crypto.getRandomValues(buf);
      for (const n of buf) {
        const candidate = min + (n % span);
        if (!taken.has(candidate) && !chosen.has(candidate)) {
          chosen.add(candidate);
          if (chosen.size === qty) break;
        }
      }
    }
    return [...chosen].sort((a, b) => a - b);
  }

  /* ---------- API pública ---------- */
  const Store = {
    mode: online ? "online" : "demo",
    padNumber,
    onlyDigits,

    /* Lista de prêmios por colocação (1º, 2º, 3º...) */
    lowNumberFloor(campaign) { return lowNumberFloor(campaign); },
    campaignPrizes(c) {
      if (c && Array.isArray(c.prizes) && c.prizes.filter(Boolean).length) return c.prizes.filter(Boolean);
      return c && c.prize ? [c.prize] : [];
    },

    /* Estado da campanha: draft | scheduled (ainda não abriu) |
       open (vendendo) | closed (janela encerrada) | finished */
    campaignState(c) {
      if (!c || c.status === "draft") return "draft";
      if (c.status === "finished") return "finished";
      const now = Date.now();
      if (c.type === "menor_cota") {
        if (c.starts_at && now < new Date(c.starts_at).getTime()) return "scheduled";
        if (c.ends_at && now > new Date(c.ends_at).getTime()) return "closed";
      }
      return "open";
    },

    async getSettings() {
      if (online) {
        const { data } = await sb.from("settings").select("key,value");
        const out = {};
        (data || []).forEach((r) => (out[r.key] = r.value));
        return out;
      }
      return loadDb().settings || {};
    },
    async saveSettings(settings) {
      if (online) {
        const rows = Object.entries(settings).map(([key, value]) => ({ key, value }));
        const { error } = await sb.from("settings").upsert(rows);
        if (error) throw error;
        return;
      }
      const db = loadDb();
      db.settings = { ...db.settings, ...settings };
      saveDb(db);
    },

    async getCampaigns(includeDrafts = false) {
      if (online) {
        let q = sb.from("campaign_stats").select("*").order("created_at", { ascending: false });
        if (!includeDrafts) q = q.neq("status", "draft");
        const { data, error } = await q;
        if (error) throw error;
        return data;
      }
      const db = loadDb();
      expireOldOrders(db);
      return db.campaigns
        .filter((c) => includeDrafts || c.status !== "draft")
        .map((c) => withStats(db, c))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    },

    async getWinners() {
      if (online) {
        const { data, error } = await sb.from("winners").select("*").order("draw_date", { ascending: false }).limit(24);
        if (error) throw error;
        return data;
      }
      return loadDb().winners.sort((a, b) => new Date(b.draw_date) - new Date(a.draw_date));
    },

    async ranking(campaignId) {
      if (online) {
        const { data, error } = await sb.rpc("campaign_ranking", { p_campaign_id: campaignId });
        if (error) throw error;
        return data || [];
      }
      const db = loadDb();
      const byPhone = {};
      db.orders
        .filter((o) => o.campaign_id === campaignId && o.status === "paid")
        .forEach((o) => {
          byPhone[o.phone] = byPhone[o.phone] || { name: o.buyer_name, quotas: 0 };
          byPhone[o.phone].quotas += o.numbers.length;
        });
      return Object.values(byPhone).sort((a, b) => b.quotas - a.quotas).slice(0, 10);
    },

    /* Menores números pagos (ranking ao vivo da Menor Cota) */
    async lowestNumbers(campaignId, limit = 10) {
      if (online) {
        const { data, error } = await sb.rpc("lowest_quotas", { p_campaign_id: campaignId, p_limit: limit });
        if (error) throw error;
        return data || [];
      }
      const db = loadDb();
      const entries = [];
      db.orders
        .filter((o) => o.campaign_id === campaignId && o.status === "paid")
        .forEach((o) => o.numbers.forEach((n) => entries.push({ number: n, name: o.buyer_name })));
      return entries.sort((a, b) => a.number - b.number).slice(0, limit);
    },

    async createOrder({ campaign, qty, name, phone, email }) {
      phone = normalizePhone(phone);
      if (online) {
        const { data, error } = await sb.rpc("create_order", {
          p_campaign_id: campaign.id,
          p_qty: qty,
          p_buyer_name: name,
          p_phone: phone,
          p_email: email || null
        });
        if (error) throw new Error(error.message);
        return data;
      }
      const db = loadDb();
      expireOldOrders(db);
      const fresh = db.campaigns.find((c) => c.id === campaign.id);
      if (!fresh || fresh.status !== "active") throw new Error("Esta campanha não está aceitando compras.");
      const state = Store.campaignState(fresh);
      if (state === "scheduled") throw new Error("As vendas ainda não abriram. Aguarde o horário de início!");
      if (state === "closed") throw new Error("O horário de vendas já encerrou.");
      if (qty < fresh.min_quotas) throw new Error(`A compra mínima é de ${fresh.min_quotas} cotas.`);
      const numbers = drawRandomNumbers(fresh.total_quotas, qty, takenNumbers(db, fresh.id), lowNumberFloor(fresh));
      const order = {
        id: uid(),
        code: "GP" + Date.now().toString(36).toUpperCase(),
        access_code: accessCode(),
        campaign_id: fresh.id,
        campaign_title: fresh.title,
        buyer_name: name,
        phone,
        email: email || "",
        numbers,
        qty,
        total_cents: qty * fresh.price_cents,
        status: "pending",
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + CFG.reservationMinutes * 60000).toISOString(),
        paid_at: null
      };
      db.orders.unshift(order);
      saveDb(db);
      return order;
    },

    /* Baixa automática: pede a cobrança Pix dinâmica ao servidor */
    async createPixCharge(order) {
      if (!online) throw new Error("Baixa automática requer o modo online (Supabase).");
      const { data, error } = await sb.functions.invoke("create-pix-charge", {
        body: { order_code: order.code }
      });
      if (error) throw new Error(error.message || "Erro ao gerar cobrança Pix.");
      if (data && data.error) throw new Error(data.error);
      return data; // { status, qr_code, charge_id }
    },
    async orderStatus(phone, accessCode, orderCode) {
      const orders = await Store.myOrders(phone, accessCode);
      const found = orders.find((o) => o.code === orderCode);
      return found ? found.status : null;
    },

    async myOrders(phone, code) {
      phone = normalizePhone(phone);
      code = String(code || "").trim().toUpperCase();
      if (online) {
        const { data, error } = await sb.rpc("my_orders", { p_phone: phone, p_access_code: code });
        if (error) throw new Error(error.message);
        return data || [];
      }
      const db = loadDb();
      expireOldOrders(db);
      return db.orders.filter((o) => o.phone === phone && o.access_code === code);
    },

    /* ---------- administrador ---------- */
    async adminLogin({ email, password }) {
      if (online) {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw new Error("E-mail ou senha incorretos.");
        if (CFG.adminEmail && data.user.email !== CFG.adminEmail) {
          await sb.auth.signOut();
          throw new Error("Este usuário não é o administrador.");
        }
        return true;
      }
      const hash = await sha256(password);
      if (hash !== CFG.adminPasswordHash) throw new Error("Senha incorreta.");
      sessionStorage.setItem(SESSION_KEY, "1");
      return true;
    },
    async adminLogout() {
      if (online) await sb.auth.signOut();
      sessionStorage.removeItem(SESSION_KEY);
    },
    async isAdmin() {
      if (online) {
        const { data } = await sb.auth.getSession();
        return Boolean(data.session);
      }
      return sessionStorage.getItem(SESSION_KEY) === "1";
    },

    async adminOrders() {
      if (online) {
        const { data, error } = await sb
          .from("orders")
          .select("*, campaigns(title,total_quotas)")
          .order("created_at", { ascending: false })
          .limit(1000);
        if (error) throw error;
        return data.map((o) => ({
          ...o,
          campaign_title: o.campaigns ? o.campaigns.title : "",
          total_quotas: o.campaigns ? o.campaigns.total_quotas : 10000
        }));
      }
      const db = loadDb();
      expireOldOrders(db);
      return db.orders.map((o) => {
        const c = db.campaigns.find((x) => x.id === o.campaign_id);
        return { ...o, total_quotas: c ? c.total_quotas : 10000 };
      });
    },

    async setOrderStatus(orderId, status) {
      if (online) {
        const patch = { status, paid_at: status === "paid" ? new Date().toISOString() : null };
        const { error } = await sb.from("orders").update(patch).eq("id", orderId);
        if (error) throw error;
        return;
      }
      const db = loadDb();
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) throw new Error("Pedido não encontrado.");
      order.status = status;
      order.paid_at = status === "paid" ? new Date().toISOString() : null;
      saveDb(db);
    },

    async saveCampaign(campaign) {
      const prizes = (Array.isArray(campaign.prizes) ? campaign.prizes : [campaign.prize])
        .map((x) => String(x || "").trim()).filter(Boolean).slice(0, 20);
      const clean = {
        title: campaign.title.trim(),
        prize: prizes[0] || campaign.prize.trim(),
        prizes,
        description: campaign.description || "",
        image_url: campaign.image_url || "",
        price_cents: Math.round(Number(campaign.price_cents)),
        total_quotas: Math.round(Number(campaign.total_quotas)),
        min_quotas: Math.round(Number(campaign.min_quotas || 1)),
        draw_date: campaign.type === "menor_cota" ? (campaign.ends_at || campaign.draw_date || null) : (campaign.draw_date || null),
        type: campaign.type === "menor_cota" ? "menor_cota" : "normal",
        low_release: campaign.type === "menor_cota"
          ? (["off","suave","normal","forte"].includes(campaign.low_release) ? campaign.low_release : "normal")
          : "off",
        starts_at: campaign.type === "menor_cota" ? (campaign.starts_at || null) : null,
        ends_at: campaign.type === "menor_cota" ? (campaign.ends_at || null) : null,
        status: campaign.status
      };
      if (online) {
        if (campaign.id && !String(campaign.id).startsWith("camp-")) {
          const { error } = await sb.from("campaigns").update(clean).eq("id", campaign.id);
          if (error) throw error;
        } else {
          const { error } = await sb.from("campaigns").insert(clean);
          if (error) throw error;
        }
        return;
      }
      const db = loadDb();
      if (campaign.id && db.campaigns.some((c) => c.id === campaign.id)) {
        const idx = db.campaigns.findIndex((c) => c.id === campaign.id);
        db.campaigns[idx] = { ...db.campaigns[idx], ...clean };
      } else {
        db.campaigns.unshift({ id: uid(), created_at: new Date().toISOString(), ...clean });
      }
      saveDb(db);
    },

    async deleteCampaign(id) {
      if (online) {
        const { error } = await sb.from("campaigns").delete().eq("id", id);
        if (error) throw error;
        return;
      }
      const db = loadDb();
      db.campaigns = db.campaigns.filter((c) => c.id !== id);
      db.orders = db.orders.filter((o) => o.campaign_id !== id);
      saveDb(db);
    },

    async saveWinner(winner) {
      const clean = {
        name: winner.name.trim(),
        campaign_title: winner.campaign_title.trim(),
        lucky_number: String(winner.lucky_number).trim(),
        phone_masked: winner.phone_masked || "",
        place: winner.place || null,
        prize: winner.prize || "",
        draw_date: winner.draw_date || new Date().toISOString()
      };
      if (online) {
        const { error } = await sb.from("winners").insert(clean);
        if (error) throw error;
        return;
      }
      const db = loadDb();
      db.winners.unshift({ id: uid(), ...clean });
      saveDb(db);
    },

    async deleteWinner(id) {
      if (online) {
        const { error } = await sb.from("winners").delete().eq("id", id);
        if (error) throw error;
        return;
      }
      const db = loadDb();
      db.winners = db.winners.filter((w) => w.id !== id);
      saveDb(db);
    },

    /* Sorteio: encontra o dono de um número (ex.: resultado da Loteria Federal)
       ou sorteia um número entre as cotas pagas. */
    async findNumberOwner(campaignId, number) {
      const orders = await Store.adminOrders();
      return orders.find(
        (o) => o.campaign_id === campaignId && o.status === "paid" && o.numbers.includes(Number(number))
      ) || null;
    },
    /* Apuração da Menor Cota: menor número entre as cotas pagas */
    async lowestWinner(campaignId) {
      const orders = await Store.adminOrders();
      const paid = orders.filter((o) => o.campaign_id === campaignId && o.status === "paid");
      let best = null;
      paid.forEach((o) => o.numbers.forEach((n) => {
        if (!best || n < best.number) best = { number: n, order: o };
      }));
      if (!best) throw new Error("Ainda não há cotas pagas nesta campanha.");
      return best;
    },
    /* Apuração completa da Menor Cota: 1º = menor número, 2º = segundo
       menor de outro comprador, e assim por diante. */
    async lowestWinners(campaignId, places) {
      const orders = await Store.adminOrders();
      const paid = orders.filter((o) => o.campaign_id === campaignId && o.status === "paid");
      const entries = [];
      paid.forEach((o) => o.numbers.forEach((n) => entries.push({ number: n, order: o })));
      entries.sort((a, b) => a.number - b.number);
      const winners = [];
      const usedPhones = new Set();
      for (const entry of entries) {
        if (usedPhones.has(entry.order.phone)) continue;
        usedPhones.add(entry.order.phone);
        winners.push({ place: winners.length + 1, number: entry.number, order: entry.order });
        if (winners.length >= places) break;
      }
      if (!winners.length) throw new Error("Ainda não há cotas pagas nesta campanha.");
      return winners;
    },
    /* Sorteio normal com vários lugares (compradores diferentes) */
    async drawWinners(campaignId, places) {
      const orders = await Store.adminOrders();
      const paid = orders.filter((o) => o.campaign_id === campaignId && o.status === "paid");
      const pool = paid.flatMap((o) => o.numbers.map((n) => ({ number: n, order: o })));
      if (!pool.length) throw new Error("Ainda não há cotas pagas nesta campanha.");
      const winners = [];
      const usedPhones = new Set();
      const buf = new Uint32Array(1);
      let guard = 0;
      while (winners.length < places && guard++ < pool.length * 20) {
        crypto.getRandomValues(buf);
        const pick = pool[buf[0] % pool.length];
        if (usedPhones.has(pick.order.phone)) continue;
        usedPhones.add(pick.order.phone);
        winners.push({ place: winners.length + 1, number: pick.number, order: pick.order });
      }
      return winners;
    },
    async drawWinner(campaignId) {
      const orders = await Store.adminOrders();
      const paid = orders.filter((o) => o.campaign_id === campaignId && o.status === "paid");
      const pool = paid.flatMap((o) => o.numbers.map((n) => ({ number: n, order: o })));
      if (!pool.length) throw new Error("Ainda não há cotas pagas nesta campanha.");
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return pool[buf[0] % pool.length];
    },

    /* Backup/restauração do modo demonstração */
    exportDemo() { return localStorage.getItem(DB_KEY) || "{}"; },
    importDemo(json) {
      const parsed = JSON.parse(json);
      if (!parsed.campaigns || !parsed.orders) throw new Error("Arquivo de backup inválido.");
      saveDb(parsed);
    }
  };

  window.Store = Store;
})();
