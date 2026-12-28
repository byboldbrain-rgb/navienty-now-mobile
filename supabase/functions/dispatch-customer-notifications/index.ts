import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.112.0";

import {importPKCS8, SignJWT} from "npm:jose@6.1.3";
type OutboxRow = {
  resource_id?: string;
  resource_type?: string;
  id: string;
  user_id: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  attempt_count: number;
  channel_id?: string | null;
  notification_category?: string | null;
  campaign_id?: string | null;
};

type PushSubscription = {
  id: string;
  expo_push_token: string;
  platform: string;
  app_version: string | null;
};

type ExpoTicket = {
  status?: string;
  id?: string;
  message?: string;
  details?: { error?: string; [key: string]: unknown };
};

type ExpoReceipt = {
  status?: string;
  message?: string;
  details?: { error?: string; [key: string]: unknown };
};

const EXPO_SEND_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const BATCH_SIZE = 25;
const RECEIPT_BATCH_SIZE = 500;
const CRON_SECRET_SHA256 = "97ad0d1ea75621fcc720e7eb39dfe77ad7515aa9695e90ba4e02042854cb29c9";

function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) throw new Error("Missing Supabase Edge Function environment configuration.");
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function expoHeaders() {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return headers;
}

async function sha256Hex(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function isAuthorizedCronRequest(req: Request) {
  const supplied = req.headers.get("x-navienty-cron-secret")?.trim();
  if (!supplied) return false;
  return (await sha256Hex(supplied)) === CRON_SECRET_SHA256;
}

function resolveChannel(row: OutboxRow) {
  const channel = row.channel_id?.trim();
  if (channel === "orders" || channel === "offers" || channel === "account" || channel === "general") return channel;
  const type = typeof row.data?.type === "string" ? row.data.type : "";
  if (type === "order_status" || type === "service_booking_status") return "orders";
  if (type.includes("offer") || type.includes("promo")) return "offers";
  if (type.includes("account") || type.includes("payment") || type.includes("wallet")) return "account";
  return "general";
}

function resolveCategory(row: OutboxRow) {
  const category = row.notification_category?.trim();
  if (["orders", "service", "offers", "account", "general"].includes(category ?? "")) return category as string;
  const type = typeof row.data?.type === "string" ? row.data.type : "";
  if (type === "order_status") return "orders";
  if (type === "service_booking_status") return "service";
  if (type.includes("offer") || type.includes("promo")) return "offers";
  if (type.includes("account") || type.includes("payment") || type.includes("wallet")) return "account";
  return "general";
}

async function completeOutbox(supabase: ReturnType<typeof getAdminClient>, outboxId: string, success: boolean, disposition?: string, errorMessage?: string) {
  const { error } = await supabase.schema("now").rpc("complete_customer_notification_v2", {
    p_outbox_id: outboxId,
    p_success: success,
    p_error: errorMessage ?? null,
    p_disposition: disposition ?? null,
  });
  if (error) throw error;
}

async function deferOutbox(supabase: ReturnType<typeof getAdminClient>, outboxId: string, nextAttemptAt: string) {
  const { error } = await supabase.schema("now").rpc("defer_customer_notification", {
    p_outbox_id: outboxId,
    p_next_attempt_at: nextAttemptAt,
    p_reason: "deferred_quiet_hours",
  });
  if (error) throw error;
}

async function recordEvent(
  supabase: ReturnType<typeof getAdminClient>,
  row: Pick<OutboxRow, "id" | "user_id" | "campaign_id">,
  eventType: string,
  options: {
    ticketId?: string | null;
    subscriptionId?: string | null;
    channelId?: string;
    category?: string;
    metadata?: Record<string, unknown>;
    dedupeKey?: string;
  } = {},
) {
  const { error } = await supabase.schema("now").from("customer_notification_events").insert({
    outbox_id: row.id,
    ticket_id: options.ticketId ?? null,
    push_subscription_id: options.subscriptionId ?? null,
    user_id: row.user_id,
    event_type: eventType,
    source: "server",
    channel_id: options.channelId ?? "general",
    notification_category: options.category ?? "general",
    campaign_id: row.campaign_id ?? null,
    metadata: options.metadata ?? {},
    dedupe_key: options.dedupeKey ?? null,
  });
  if (error && error.code !== "23505") console.error("Unable to record notification event", eventType, row.id, error);
}

async function getDeliveryPolicy(supabase: ReturnType<typeof getAdminClient>, row: OutboxRow, category: string) {
  const { data, error } = await supabase.schema("now").rpc("get_customer_notification_delivery_policy", {
    p_user_id: row.user_id,
    p_category: category,
  });
  if (error) throw error;
  const policy = Array.isArray(data) ? data[0] : data;
  return {
    enabled: policy?.enabled !== false,
    deferUntil: typeof policy?.defer_until === "string" ? policy.defer_until : null,
  };
}

async function disableSubscription(supabase: ReturnType<typeof getAdminClient>, subscriptionId: string) {
  const { error } = await supabase.schema("now").from("customer_push_subscriptions").update({
    is_active: false,
    updated_at: new Date().toISOString(),
  }).eq("id", subscriptionId);
  if (error) throw error;
}

async function dispatchOutboxRow(supabase: ReturnType<typeof getAdminClient>, row: OutboxRow) {
  const channelId = resolveChannel(row);
  const category = resolveCategory(row);
  const policy = await getDeliveryPolicy(supabase, row, category);

  if (!policy.enabled) {
    await completeOutbox(supabase, row.id, true, "skipped_preference");
    await recordEvent(supabase, row, "skipped_preference", {
      channelId,
      category,
      dedupeKey: `outbox:${row.id}:skipped_preference`,
    });
    return { sent: 0, disabled: 0, retry: false, deferred: false };
  }

  if (policy.deferUntil) {
    await deferOutbox(supabase, row.id, policy.deferUntil);
    await recordEvent(supabase, row, "deferred_quiet_hours", {
      channelId,
      category,
      metadata: { deferUntil: policy.deferUntil },
      dedupeKey: `outbox:${row.id}:deferred_quiet_hours:${policy.deferUntil}`,
    });
    return { sent: 0, disabled: 0, retry: false, deferred: true };
  }

  const { data: subscriptions, error: subscriptionsError } = await supabase.schema("now")
    .from("customer_push_subscriptions")
    .select("id, expo_push_token, app_version, platform")
    .eq("user_id", row.user_id)
    .eq("is_active", true);

  if (subscriptionsError) {
    await completeOutbox(supabase, row.id, false, "failed", `push_subscription_lookup_failed: ${subscriptionsError.message}`);
    return { sent: 0, disabled: 0, retry: true, deferred: false };
  }

  const order = row.resource_type === "order";
  const ended = ["delivered","cancelled"].includes(String(row.data?.status));
  if (order) {
    const check = await supabase.schema("now").rpc("check_order_push",{p_id:row.id,p_attempt:row.attempt_count});
    if (check.error) throw check.error;
    if (!check.data) return { sent:0, disabled:0, retry:false, deferred:false };
    EdgeRuntime.waitUntil(updateActivity(supabase,row,ended).catch(()=>console.warn("Activity failed",row.id)));
  }
  const activeSubscriptions = (subscriptions ?? []) as PushSubscription[];
  if (activeSubscriptions.length === 0) {
    if (order && row.attempt_count<3) {
      await completeOutbox(supabase,row.id,false,"failed","waiting_for_device");
      return {sent:0,disabled:0,retry:true,deferred:false};
    }
    await completeOutbox(supabase, row.id, true, "skipped_no_subscription");
    await recordEvent(supabase, row, "skipped_no_subscription", {
      channelId,
      category,
      dedupeKey: `outbox:${row.id}:skipped_no_subscription`,
    });
    return { sent: 0, disabled: 0, retry: false, deferred: false };
  }

  const { data: priorTickets, error: priorTicketsError } = await supabase.schema("now")
    .from("customer_notification_tickets")
    .select("push_subscription_id")
    .eq("outbox_id", row.id);

  if (priorTicketsError) {
    await completeOutbox(supabase, row.id, false, "failed", `ticket_lookup_failed: ${priorTicketsError.message}`);
    return { sent: 0, disabled: 0, retry: true, deferred: false };
  }

  const alreadyTicketed = new Set((priorTickets ?? []).map((ticket) => ticket.push_subscription_id as string));
  const targets = activeSubscriptions.filter((subscription) => !alreadyTicketed.has(subscription.id));

  if (targets.length === 0) {
    await completeOutbox(supabase, row.id, true, "no_new_targets");
    return { sent: 0, disabled: 0, retry: false, deferred: false };
  }

  const notificationData = {
    ...(row.data ?? {}),
    notificationOutboxId: row.id,
    notificationCategory: category,
    notificationChannel: channelId,
    ...(row.campaign_id ? { campaignId: row.campaign_id } : {}),
  };

  let image: string | undefined;
  if (row.data?.source === "browse_recovery" && category === "offers" && typeof row.data.browseImage === "string") {
    try {
      const url = new URL(row.data.browseImage);
      if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
          ["api.supermacs.ie","asmaakelhamd.com","bazookaegy.com","buffalonlineorderingprod.s3-accelerate.amazonaws.com","buffalonlineorderingprod.s3.eu-west-1.amazonaws.com","cdn.shopify.com","el-marakby.b-cdn.net","foodics-console-production.s3.eu-west-1.amazonaws.com","images.deliveryhero.io","images.getrecipekit.com","img.ananinja.com","kosharyzaman.menufaster.com","s3-eu-west-1.amazonaws.com","salsaaa.com","scenenow.com","snapcalorie-webflow-website.s3.us-east-2.amazonaws.com","static.zyda.com","talabat.dhmedia.io","thordzscvetvuqofbbei.supabase.co"].includes(url.hostname)) image = url.href;
    } catch { /* Text is still useful if a catalog URL is malformed. */ }
  }
  const messages = targets.map((subscription) => ({
    to: subscription.expo_push_token,
    sound: order && subscription.app_version === "1.0.3" ? "navienty.wav" : "default",
    ...(order ? {tag:"order-"+row.resource_id,collapseId:"order-"+row.resource_id,
      threadId:"order-"+row.resource_id,ttl:ended?3600:180} : {}),
    priority: "high",
    channelId,
    title: row.title,
    body: row.body,
    ...(image ? { richContent: { image }, mutableContent: true } : {}),
    data: notificationData,
  }));

  let response: Response;
  try {
    response = await fetch(EXPO_SEND_URL, {
      signal: AbortSignal.timeout(10000),
      method: "POST",
      headers: expoHeaders(),
      body: JSON.stringify(messages),
    });
  } catch (error) {
    const message = `expo_network_error: ${error instanceof Error ? error.message : String(error)}`;
    await completeOutbox(supabase, row.id, false, "failed", message);
    await recordEvent(supabase, row, "send_failed", {
      channelId,
      category,
      metadata: { error: message },
      dedupeKey: `outbox:${row.id}:send_failed:${row.attempt_count}`,
    });
    return { sent: 0, disabled: 0, retry: true, deferred: false };
  }

  const rawBody = await response.text();
  if (!response.ok) {
    const message = `expo_http_${response.status}: ${rawBody.slice(0, 700)}`;
    await completeOutbox(supabase, row.id, false, "failed", message);
    await recordEvent(supabase, row, "send_failed", {
      channelId,
      category,
      metadata: { status: response.status },
      dedupeKey: `outbox:${row.id}:send_failed:${row.attempt_count}`,
    });
    return { sent: 0, disabled: 0, retry: true, deferred: false };
  }

  let payload: { data?: ExpoTicket | ExpoTicket[]; errors?: unknown };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    await completeOutbox(supabase, row.id, false, "failed", "expo_invalid_json_response");
    return { sent: 0, disabled: 0, retry: true, deferred: false };
  }

  const ticketList = Array.isArray(payload.data) ? payload.data : payload.data ? [payload.data] : [];
  if (ticketList.length !== targets.length) {
    await completeOutbox(supabase, row.id, false, "failed", `expo_ticket_count_mismatch:${ticketList.length}:${targets.length}`);
    return { sent: 0, disabled: 0, retry: true, deferred: false };
  }

  let sent = 0;
  let disabled = 0;
  let hasTransientFailure = false;

  for (let index = 0; index < ticketList.length; index += 1) {
    const ticket = ticketList[index];
    const subscription = targets[index];

    if (ticket.status === "ok" && ticket.id) {
      const { data: insertedTicket, error: ticketInsertError } = await supabase.schema("now")
        .from("customer_notification_tickets")
        .insert({
          outbox_id: row.id,
          push_subscription_id: subscription.id,
          expo_ticket_id: ticket.id,
        })
        .select("id")
        .single();

      if (ticketInsertError && ticketInsertError.code !== "23505") {
        hasTransientFailure = true;
      } else {
        sent += 1;
        await recordEvent(supabase, row, "provider_accepted", {
          ticketId: insertedTicket?.id ?? null,
          subscriptionId: subscription.id,
          channelId,
          category,
          metadata: { expoTicketId: ticket.id },
          dedupeKey: `expo-ticket:${ticket.id}:provider_accepted`,
        });
      }
      continue;
    }

    const errorCode = ticket.details?.error;
    if (errorCode === "DeviceNotRegistered") {
      await disableSubscription(supabase, subscription.id);
      disabled += 1;
      await recordEvent(supabase, row, "device_unregistered", {
        subscriptionId: subscription.id,
        channelId,
        category,
        dedupeKey: `outbox:${row.id}:subscription:${subscription.id}:device_unregistered`,
      });
      continue;
    }

    hasTransientFailure = true;
  }

  if (hasTransientFailure) {
    await completeOutbox(supabase, row.id, false, "failed", "one_or_more_push_tickets_failed");
    return { sent, disabled, retry: true, deferred: false };
  }

  await completeOutbox(supabase, row.id, true, sent > 0 ? "ticketed" : "no_new_targets");
  return { sent, disabled, retry: false, deferred: false };
}

async function checkReceipts(supabase: ReturnType<typeof getAdminClient>) {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: pendingTickets, error } = await supabase.schema("now")
    .from("customer_notification_tickets")
    .select("id, outbox_id, expo_ticket_id, push_subscription_id, created_at")
    .eq("status", "pending")
    .lte("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(RECEIPT_BATCH_SIZE);

  if (error || !pendingTickets?.length) return { checked: 0, disabled: 0 };

  let response: Response;
  try {
    response = await fetch(EXPO_RECEIPTS_URL, {
      signal: AbortSignal.timeout(10000),
      method: "POST",
      headers: expoHeaders(),
      body: JSON.stringify({ ids: pendingTickets.map((ticket) => ticket.expo_ticket_id) }),
    });
  } catch {
    return { checked: 0, disabled: 0 };
  }
  if (!response.ok) return { checked: 0, disabled: 0 };

  let payload: { data?: Record<string, ExpoReceipt> };
  try {
    payload = await response.json();
  } catch {
    return { checked: 0, disabled: 0 };
  }

  const receipts = payload.data ?? {};
  let checked = 0;
  let disabled = 0;

  for (const ticket of pendingTickets) {
    const receipt = receipts[ticket.expo_ticket_id];
    if (!receipt) continue;

    const errorCode = receipt.details?.error ?? null;
    const receiptStatus = receipt.status === "ok" ? "ok" : "error";
    const { error: updateError } = await supabase.schema("now")
      .from("customer_notification_tickets")
      .update({
        status: receiptStatus,
        error_code: errorCode,
        error_message: receipt.message ?? null,
        checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", ticket.id)
      .eq("status", "pending");

    if (updateError) continue;
    checked += 1;

    const { data: outbox } = await supabase.schema("now").from("customer_notification_outbox")
      .select("id, user_id, channel_id, notification_category, campaign_id")
      .eq("id", ticket.outbox_id)
      .maybeSingle();

    if (outbox) {
      await recordEvent(supabase, outbox as OutboxRow, receiptStatus === "ok" ? "receipt_ok" : "receipt_error", {
        ticketId: ticket.id,
        subscriptionId: ticket.push_subscription_id,
        channelId: outbox.channel_id ?? "general",
        category: outbox.notification_category ?? "general",
        metadata: errorCode ? { errorCode, message: receipt.message ?? null } : {},
        dedupeKey: `ticket:${ticket.id}:${receiptStatus === "ok" ? "receipt_ok" : "receipt_error"}`,
      });
    }

    if (errorCode === "DeviceNotRegistered") {
      await disableSubscription(supabase, ticket.push_subscription_id);
      disabled += 1;
      if (outbox) {
        await recordEvent(supabase, outbox as OutboxRow, "device_unregistered", {
          ticketId: ticket.id,
          subscriptionId: ticket.push_subscription_id,
          channelId: outbox.channel_id ?? "general",
          category: outbox.notification_category ?? "general",
          dedupeKey: `ticket:${ticket.id}:device_unregistered`,
        });
      }
    }
  }

  return { checked, disabled };
}

const team = Deno.env.get("APNS_TEAM_ID");
const keyId = Deno.env.get("APNS_KEY_ID");
const pem = Deno.env.get("APNS_PRIVATE_KEY");
const configured = Boolean(team && keyId && pem);
let cached: { jwt: string; until: number } | undefined;

async function activityJWT(now: number) {
  if (!pem || !team || !keyId || !/^[A-Z0-9]{10}$/.test(team) || !/^[A-Z0-9]{10}$/.test(keyId)) {
    throw Error("Invalid APNs configuration");
  }
  if (!cached || cached.until <= now) {
    const input = pem.trim().replace(/\\n/g,"\n").replace(/^["']|["']$/g,"").trim();
    const body = input.replace(/^-----BEGIN PRIVATE KEY-----/,"").replace(/-----END PRIVATE KEY-----$/,"").replace(/\s/g,"");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) throw Error("Invalid APNs private key format");
    const key = await importPKCS8("-----BEGIN PRIVATE KEY-----\n"+body+"\n-----END PRIVATE KEY-----","ES256");
    const jwt = await new SignJWT({}).setProtectedHeader({alg:"ES256",kid:keyId})
      .setIssuer(team).setIssuedAt(now).sign(key);
    cached = {jwt,until: now+3000};
  }
  return cached.jwt;
}

async function updateActivity(db: ReturnType<typeof getAdminClient>, row: OutboxRow | null, ended: boolean) {
  if (!configured || !pem || !team || !keyId || row?.data?.delay) return;
  const now = Math.floor(Date.now()/1000);
  const {data,error} = await db.schema("now").rpc("live_order_frames",{p_order:row?.resource_id ?? null});
  if (error) throw error;
  if (!data?.length) return;
  const auth = "bearer "+await activityJWT(now);
  await Promise.all(data.map(async ({device:token,oid,owner_id,phase,store,departure}: {device:string;oid:string;owner_id:string;phase:string;store:string|null;departure:number|null})=>{
    if (row && (row.user_id !== owner_id || phase !== row.data?.status)) return;
    const res = await fetch("https://api.push.apple.com/3/device/"+token,{
      method:"POST",signal:AbortSignal.timeout(5000),
      headers:{authorization:auth,"apns-push-type":"liveactivity","apns-topic":"com.navienty.now.push-type.liveactivity","apns-priority":row?"10":"5","apns-expiration":String(now+(row?300:55))},
      body:JSON.stringify({aps:{timestamp:now,event:ended?"end":"update",
        "content-state":{name:"NavientyOrder",props:JSON.stringify({status:row?.title ?? "طلبك في الطريق",id:oid,phase,store,departure,sample:now})},
        ...(ended?{"dismissal-date":now+120}:{"stale-date":now+7200})}})
    });
    await res.text();
    if (res.status===410 || (ended && res.ok)) await db.schema("now").from("order_live_devices").delete().eq("token",token);
    if (!res.ok) console.warn("Activity rejected",res.status,oid);
  }));
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405 });
  if (!(await isAuthorizedCronRequest(req))) return Response.json({ error: "unauthorized_worker_call" }, { status: 401 });

  const job = await req.json().catch(()=>({}));
  const ordersOnly = job?.lane==="orders";
  if (job?.probe===true) {
    // Only test signing locally. No push, token export or outbox claims.
    let signingReady = false;
    try {
      await activityJWT(Math.floor(Date.now()/1000));
      signingReady = true;
    } catch { /* expose readiness only */ }
    return Response.json({ok:true,ordersOnly,apnsConfigured:configured,signingReady,teamFormat:/^[A-Z0-9]{10}$/.test(team??''),keyIdFormat:/^[A-Z0-9]{10}$/.test(keyId??''),fileName:/\.p8$/i.test(pem?.trim()??''),pemHeader:pem?.trim().startsWith('-----BEGIN PRIVATE KEY-----'),pemFooter:pem?.trim().endsWith('-----END PRIVATE KEY-----')});
  }
  const supabase = getAdminClient();
  const { data: claimed, error: claimError } = await supabase.schema("now").rpc("claim_push_lane", { p_orders:ordersOnly, p_limit: BATCH_SIZE });
  if (claimError) {
    console.error("Unable to claim notification outbox batch", claimError);
    return Response.json({ error: "claim_failed" }, { status: 500 });
  }

  let eventsProcessed = 0;
  let messagesTicketed = 0;
  let subscriptionsDisabled = 0;
  let eventsQueuedForRetry = 0;
  let eventsDeferred = 0;

  for (const row of (claimed ?? []) as OutboxRow[]) {
    try {
      const result = await dispatchOutboxRow(supabase, row);
      eventsProcessed += 1;
      messagesTicketed += result.sent;
      subscriptionsDisabled += result.disabled;
      if (result.retry) eventsQueuedForRetry += 1;
      if (result.deferred) eventsDeferred += 1;
    } catch (error) {
      console.error("Notification dispatch failed", row.id, error);
      try {
        await completeOutbox(supabase, row.id, false, "failed", error instanceof Error ? error.message : String(error));
      } catch (completionError) {
        console.error("Unable to release failed outbox row", row.id, completionError);
      }
      eventsQueuedForRetry += 1;
    }
  }

  if (!ordersOnly) EdgeRuntime.waitUntil(updateActivity(supabase,null,false).catch(()=>console.warn("Route update failed")));
  const receiptResult = ordersOnly ? {checked:0,disabled:0} : await checkReceipts(supabase);
  subscriptionsDisabled += receiptResult.disabled;

  return Response.json({
    ok: true,
    eventsProcessed,
    messagesTicketed,
    eventsQueuedForRetry,
    eventsDeferred,
    receiptsChecked: receiptResult.checked,
    subscriptionsDisabled,
  });
});
