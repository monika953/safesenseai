import { useQuery } from "@tanstack/react-query";
import { History, MapPin } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";

function statusLabel(status: string) {
  if (status === "alert") return { text: "Alert", className: "bg-destructive/20 text-destructive" };
  if (status === "impaired")
    return { text: "Impairment detected", className: "bg-destructive/15 text-destructive" };
  if (status === "caution") return { text: "Caution", className: "bg-caution/20 text-caution" };
  return { text: "Normal", className: "bg-safe/15 text-safe" };
}

export function HistoryPanel({ userId }: { userId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["history", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("detection_events")
        .select(
          "id, created_at, confidence, status, latitude, longitude, maps_url, alert_sent, alert_status, contact_name",
        )
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
    refetchInterval: 15000,
  });

  const events = data ?? [];

  return (
    <section className="panel p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <History className="h-5 w-5 text-primary" />
        Detection &amp; alert history
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Last 50 recorded events.</p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="text-xs text-muted-foreground uppercase">
            <tr className="border-b border-border">
              <th className="py-2 pr-3 font-medium">Time</th>
              <th className="py-2 pr-3 font-medium">Confidence</th>
              <th className="py-2 pr-3 font-medium">Status</th>
              <th className="py-2 pr-3 font-medium">Location</th>
              <th className="py-2 font-medium">Alert</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-muted-foreground">
                  Loading history…
                </td>
              </tr>
            )}
            {!isLoading && events.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-muted-foreground">
                  No events recorded yet.
                </td>
              </tr>
            )}
            {events.map((event) => {
              const badge = statusLabel(event.status);
              return (
                <tr key={event.id} className="border-b border-border/60 last:border-0">
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    {new Date(event.created_at).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3">{Math.round(Number(event.confidence))}%</td>
                  <td className="py-2.5 pr-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${badge.className}`}>
                      {badge.text}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">
                    {event.maps_url ? (
                      <a
                        href={event.maps_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {Number(event.latitude).toFixed(4)}, {Number(event.longitude).toFixed(4)}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-2.5">
                    {event.alert_sent ? (
                      <span className="text-safe">
                        SMS sent{event.contact_name ? ` · ${event.contact_name}` : ""}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{event.alert_status ?? "No"}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
