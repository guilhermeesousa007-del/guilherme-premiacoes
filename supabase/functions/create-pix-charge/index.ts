// ============================================================
// Cria a cobrança Pix dinâmica no Mercado Pago para um pedido.
// O comprador paga esse QR Code e o webhook (pix-webhook) dá
// baixa automática, confirmando as cotas sem intervenção manual.
//
// Secrets necessários (Supabase > Edge Functions > Secrets):
//   MP_ACCESS_TOKEN  -> Access Token de produção do Mercado Pago
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm do ambiente.
// ============================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { order_code } = await req.json();
    if (!order_code) throw new Error("order_code é obrigatório");

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const mpToken = Deno.env.get("MP_ACCESS_TOKEN");
    if (!mpToken) throw new Error("MP_ACCESS_TOKEN não configurado nos Secrets");

    const { data: order, error } = await supabase
      .from("orders")
      .select("*, campaigns(title)")
      .eq("code", order_code)
      .single();
    if (error || !order) throw new Error("Pedido não encontrado");
    if (order.status === "paid") {
      return Response.json({ status: "paid" }, { headers: cors });
    }
    if (order.status !== "pending") throw new Error("Pedido não está pendente");

    // Se já existe cobrança criada, devolve a mesma (evita duplicar)
    if (order.gateway_charge_id && order.gateway_qr_code) {
      return Response.json(
        { status: "pending", qr_code: order.gateway_qr_code, charge_id: order.gateway_charge_id },
        { headers: cors },
      );
    }

    const webhookUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/pix-webhook`;
    const mpRes = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${mpToken}`,
        "X-Idempotency-Key": order.id,
      },
      body: JSON.stringify({
        transaction_amount: order.total_cents / 100,
        description: `${order.campaigns?.title || "Sorteio"} - pedido ${order.code}`,
        payment_method_id: "pix",
        external_reference: order.code,
        notification_url: webhookUrl,
        date_of_expiration: order.expires_at,
        payer: {
          email: order.email || `comprador${order.phone}@guilhermepremiacoes.com.br`,
          first_name: String(order.buyer_name || "Comprador").split(" ")[0],
        },
      }),
    });
    const payment = await mpRes.json();
    if (!mpRes.ok) {
      throw new Error(`Mercado Pago recusou a cobrança: ${JSON.stringify(payment).slice(0, 300)}`);
    }

    const qrCode = payment.point_of_interaction?.transaction_data?.qr_code;
    if (!qrCode) throw new Error("Mercado Pago não retornou o QR Code Pix");

    await supabase
      .from("orders")
      .update({
        gateway_provider: "mercadopago",
        gateway_charge_id: String(payment.id),
        gateway_qr_code: qrCode,
        gateway_status: payment.status,
      })
      .eq("id", order.id);

    return Response.json(
      { status: payment.status, qr_code: qrCode, charge_id: String(payment.id) },
      { headers: cors },
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400, headers: cors },
    );
  }
});
