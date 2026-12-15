// ============================================================
// Webhook do Mercado Pago: recebe o aviso de pagamento, confere
// direto na API do Mercado Pago e DÁ BAIXA AUTOMÁTICA no pedido
// (status = paid), confirmando as cotas do comprador na hora.
//
// Secrets necessários (Supabase > Edge Functions > Secrets):
//   MP_ACCESS_TOKEN    -> Access Token de produção do Mercado Pago
//   MP_WEBHOOK_SECRET  -> (opcional, recomendado) chave secreta do
//                         webhook no painel do Mercado Pago
// IMPORTANTE: publique esta função com "Verify JWT" DESLIGADO,
// porque quem chama é o Mercado Pago, não um usuário logado.
// ============================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

async function verifySignature(req: Request, dataId: string): Promise<boolean> {
  const secret = Deno.env.get("MP_WEBHOOK_SECRET");
  if (!secret) return true; // sem segredo configurado, confia na conferência via API
  const signature = req.headers.get("x-signature") || "";
  const requestId = req.headers.get("x-request-id") || "";
  const parts = Object.fromEntries(
    signature.split(",").map((p) => p.trim().split("=").map((x) => x.trim())),
  );
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${dataId};request-id:${requestId};ts:${parts.ts};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === parts.v1;
}

Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const type = body.type || url.searchParams.get("type");
    const dataId = String(body.data?.id || url.searchParams.get("data.id") || "");
    if (type !== "payment" || !dataId) {
      return Response.json({ ok: true, ignored: true });
    }
    if (!(await verifySignature(req, dataId))) {
      return Response.json({ ok: false, error: "assinatura inválida" }, { status: 401 });
    }

    const mpToken = Deno.env.get("MP_ACCESS_TOKEN");
    if (!mpToken) throw new Error("MP_ACCESS_TOKEN não configurado");

    // Nunca confia só no aviso: confere o pagamento na API oficial.
    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
      headers: { Authorization: `Bearer ${mpToken}` },
    });
    const payment = await mpRes.json();
    if (!mpRes.ok) throw new Error("Não consegui conferir o pagamento no Mercado Pago");

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const orderCode = payment.external_reference;
    if (!orderCode) return Response.json({ ok: true, ignored: true });

    const { data: order } = await supabase
      .from("orders")
      .select("id, status, total_cents")
      .eq("code", orderCode)
      .single();
    if (!order) return Response.json({ ok: true, ignored: true });

    if (payment.status === "approved") {
      const paidCents = Math.round(Number(payment.transaction_amount) * 100);
      if (paidCents < order.total_cents) {
        return Response.json({ ok: false, error: "valor pago menor que o pedido" });
      }
      if (order.status !== "paid") {
        await supabase
          .from("orders")
          .update({
            status: "paid",
            paid_at: new Date().toISOString(),
            gateway_provider: "mercadopago",
            gateway_charge_id: String(payment.id),
            gateway_status: payment.status,
          })
          .eq("id", order.id);
      }
    } else {
      await supabase
        .from("orders")
        .update({ gateway_status: payment.status })
        .eq("id", order.id);
    }

    return Response.json({ ok: true, status: payment.status });
  } catch (err) {
    // Retorna 200 mesmo em erro interno para o Mercado Pago não
    // ficar reenviando sem parar; o erro fica nos logs da função.
    console.error(err);
    return Response.json({ ok: false });
  }
});
