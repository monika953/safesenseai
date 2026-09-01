import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const AnalyzeInput = z.object({
  image: z.string().min(100).max(4_000_000),
});

export type AnalyzeResult = {
  confidence: number;
  status: "normal" | "caution" | "impaired" | "no_face";
  reason: string;
};

/**
 * Sends a webcam frame to the Lovable AI vision model and returns an
 * impairment confidence score (0-100).
 */
export const analyzeFrame = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => AnalyzeInput.parse(input))
  .handler(async ({ data }): Promise<AnalyzeResult> => {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("AI is not configured (missing key).");

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-5.6-sol",
        reasoning_effort: "none",
        messages: [
          {
            role: "system",
            content:
              "You are a driver-safety impairment screener analysing a single webcam frame. " +
              "Judge visible signs of alcohol impairment or severe drowsiness: droopy or half-closed eyelids, " +
              "unfocused or red eyes, slack facial muscles, head tilt or slump, flushed skin, unsteady posture. " +
              "Respond with ONLY a JSON object: " +
              '{"confidence": <integer 0-100 probability of impairment>, "status": "normal"|"caution"|"impaired"|"no_face", "reason": "<max 12 words>"}. ' +
              'Use "no_face" with confidence 0 when no human face is clearly visible. ' +
              "Be conservative: a clearly alert, open-eyed, upright face is under 20.",
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Screen this frame for impairment." },
              { type: "image_url", image_url: { url: data.image } },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      if (response.status === 429) throw new Error("Analysis rate limit reached. Slowing down.");
      if (response.status === 402) throw new Error("AI credits exhausted. Add credits to keep detecting.");
      throw new Error(`Analysis failed [${response.status}]: ${body.slice(0, 200)}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = payload.choices?.[0]?.message?.content ?? "";
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return { confidence: 0, status: "no_face", reason: "No readable analysis" };

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(match[0]) as Record<string, unknown>;
    } catch {
      return { confidence: 0, status: "no_face", reason: "No readable analysis" };
    }

    const confidence = Math.max(0, Math.min(100, Math.round(Number(parsed["confidence"] ?? 0))));
    const statusValue = String(parsed["status"] ?? "normal");
    const status: AnalyzeResult["status"] = ["normal", "caution", "impaired", "no_face"].includes(
      statusValue,
    )
      ? (statusValue as AnalyzeResult["status"])
      : "normal";

    return {
      confidence: Number.isFinite(confidence) ? confidence : 0,
      status,
      reason: String(parsed["reason"] ?? "").slice(0, 120),
    };
  });

const AlertInput = z.object({
  confidence: z.number().min(0).max(100),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  locationError: z.string().nullable().optional(),
});

export type AlertResult = {
  eventId: string;
  smsSent: boolean;
  alertStatus: string;
  message: string;
  contactName: string | null;
  contactPhone: string | null;
  mapsUrl: string | null;
};

/**
 * Records an emergency alert and texts the user's primary emergency contact
 * with their name, the alert, the time and a Google Maps location link.
 */
export const sendEmergencyAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => AlertInput.parse(input))
  .handler(async ({ data, context }): Promise<AlertResult> => {
    const { supabase, userId } = context;

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle();

    const { data: contacts } = await supabase
      .from("emergency_contacts")
      .select("name, phone, is_primary")
      .eq("user_id", userId)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(1);

    const contact = contacts?.[0] ?? null;
    const userName = profile?.full_name?.trim() || "A SafeSense user";
    const mapsUrl =
      data.latitude != null && data.longitude != null
        ? `https://www.google.com/maps/search/?api=1&query=${data.latitude},${data.longitude}`
        : null;

    const when = new Date().toLocaleString("en-US", { timeZone: "UTC", timeZoneName: "short" });
    const message =
      `SafeSense AI EMERGENCY: ${userName} shows signs of impairment ` +
      `(${Math.round(data.confidence)}% confidence) and did not respond to the safety check.\n` +
      `Time: ${when}\n` +
      (mapsUrl
        ? `Location: ${mapsUrl}`
        : `Location unavailable${data.locationError ? ` (${data.locationError})` : ""}`) +
      `\nPlease reach them now.`;

    let smsSent = false;
    let alertStatus: string;

    if (!contact) {
      alertStatus = "No emergency contact registered";
    } else {
      const lovableKey = process.env["LOVABLE_API_KEY"];
      const twilioKey = process.env["TWILIO_API_KEY"];
      const fromNumber = process.env["TWILIO_PHONE_NUMBER"];

      if (!lovableKey || !twilioKey || !fromNumber) {
        alertStatus = "SMS provider not connected — message logged only";
      } else {
        try {
          const res = await fetch("https://connector-gateway.lovable.dev/twilio/Messages.json", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${lovableKey}`,
              "X-Connection-Api-Key": twilioKey,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({
              To: contact.phone,
              From: fromNumber,
              Body: message,
            }),
          });
          const body = await res.text();
          if (!res.ok) {
            console.error(`Twilio send failed [${res.status}]: ${body}`);
            let reason = `${res.status}`;
            try {
              const parsed = JSON.parse(body) as { message?: string; code?: number };
              if (parsed.message) reason = parsed.code ? `${parsed.message} (code ${parsed.code})` : parsed.message;
            } catch {
              /* keep status code */
            }
            alertStatus = `SMS failed: ${reason}`;
          } else {
            smsSent = true;
            alertStatus = `SMS sent to ${contact.name}`;
          }

        } catch (error) {
          console.error(error);
          alertStatus = "SMS failed (network error)";
        }
      }
    }

    const { data: event, error } = await supabase
      .from("detection_events")
      .insert({
        user_id: userId,
        confidence: data.confidence,
        status: "alert",
        reason: "Emergency alert triggered",
        latitude: data.latitude,
        longitude: data.longitude,
        maps_url: mapsUrl,
        alert_sent: smsSent,
        alert_status: alertStatus,
        contact_name: contact?.name ?? null,
        contact_phone: contact?.phone ?? null,
        message,
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);

    return {
      eventId: event.id,
      smsSent,
      alertStatus,
      message,
      contactName: contact?.name ?? null,
      contactPhone: contact?.phone ?? null,
      mapsUrl,
    };
  });
