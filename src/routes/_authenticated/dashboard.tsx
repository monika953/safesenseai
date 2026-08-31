import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogOut, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ContactsPanel } from "@/components/safesense/ContactsPanel";
import { DetectionPanel } from "@/components/safesense/DetectionPanel";
import { HistoryPanel } from "@/components/safesense/HistoryPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard · SafeSense AI Impairment Monitor" },
      {
        name: "description",
        content:
          "Run webcam impairment detection, manage emergency contacts and review your alert history.",
      },
      { property: "og:title", content: "SafeSense AI Dashboard" },
      {
        property: "og:description",
        content: "Live detection status, confidence score, emergency contacts and alert history.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState("");
  const [savingName, setSavingName] = useState(false);

  const profileQuery = useQuery({
    queryKey: ["profile", user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, phone")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (profileQuery.data?.full_name) setFullName(profileQuery.data.full_name);
  }, [profileQuery.data?.full_name]);

  const refreshHistory = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["history", user.id] });
  }, [queryClient, user.id]);

  async function saveName() {
    setSavingName(true);
    const { error } = await supabase
      .from("profiles")
      .upsert({ id: user.id, full_name: fullName.trim().slice(0, 80) });
    setSavingName(false);
    if (error) toast.error(error.message);
    else {
      toast.success("Name saved");
      void queryClient.invalidateQueries({ queryKey: ["profile", user.id] });
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    queryClient.clear();
    void navigate({ to: "/auth" });
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2 text-primary">
            <ShieldCheck className="h-6 w-6" />
            <span className="font-display text-lg font-bold">SafeSense AI</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
            <Button variant="secondary" size="sm" onClick={() => void signOut()}>
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <h1 className="text-2xl font-bold">Safety dashboard</h1>

        <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
          <DetectionPanel userId={user.id} onHistoryChange={refreshHistory} />

          <div className="space-y-5">
            <section className="panel p-5">
              <h2 className="text-lg font-semibold">Your name in alerts</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                This name is included in the emergency SMS.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="profile-name">Full name</Label>
                  <Input
                    id="profile-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    maxLength={80}
                    placeholder="Alex Rivera"
                  />
                </div>
                <Button onClick={() => void saveName()} disabled={savingName}>
                  {savingName ? "Saving…" : "Save"}
                </Button>
              </div>
            </section>

            <ContactsPanel userId={user.id} />
          </div>
        </div>

        <HistoryPanel userId={user.id} />
      </main>
    </div>
  );
}
