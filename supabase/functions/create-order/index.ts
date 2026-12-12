import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return respond({ error: "Order service is not configured." }, 500);

  try {
    const rawBody = await request.text();
    if (rawBody.length > 64_000) return respond({ error: "Order request is too large." }, 413);
    const payload = JSON.parse(rawBody);
    if (!Array.isArray(payload?.items) || payload.items.length < 1 || payload.items.length > 50) {
      return respond({ error: "Add between one and fifty products." }, 400);
    }

    let customerId: string | null = null;
    const authorization = request.headers.get("Authorization");
    const accessToken = authorization?.replace(/^Bearer\s+/i, "");
    if (accessToken && accessToken !== anonKey && accessToken !== serviceKey) {
      const authClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await authClient.auth.getUser(accessToken);
      if (error || !data.user) return respond({ error: "Your session expired. Sign in again." }, 401);
      customerId = data.user.id;
    }

    const adminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: order, error: createError } = await adminClient.rpc("create_order", {
      p_payload: payload,
      p_customer_id: customerId,
    });
    if (createError) {
      console.error("create_order failed:", createError.message);
      return respond({ error: createError.message }, 400);
    }

    const { data: items, error: itemsError } = await adminClient
      .from("order_items")
      .select("product_name_ar, quantity, unit_price_mad, selected_material, selected_color")
      .eq("order_id", order.id);
    if (itemsError) {
      console.error("order item lookup failed:", itemsError.message);
      return respond({ error: "The order was created, but its confirmation details could not be loaded." }, 500);
    }

    return respond({ ...order, items }, 201);
  } catch (error) {
    console.error("create-order request failed:", error);
    return respond({ error: "The order could not be processed. Check the submitted fields." }, 400);
  }
});
