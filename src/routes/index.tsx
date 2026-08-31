import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, Camera, MapPin, MessageSquareWarning, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SafeSense AI · Webcam Impairment Detection & Alerts" },
      {
        name: "description",
        content:
          "SafeSense AI watches for signs of impairment through your webcam and texts your emergency contact your location if you don't respond in 30 seconds.",
      },
      { property: "og:title", content: "SafeSense AI · Impairment Detection & Emergency Alerts" },
      {
        property: "og:description",
        content:
          "Live webcam impairment scoring, a 30-second response window, and automatic SMS alerts with a Google Maps location link.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const features = [
  {
    icon: Camera,
    title: "Webcam detection",
    body: "AI reviews live frames for eye, posture and alertness cues.",
  },
  {
    icon: Activity,
    title: "Live confidence",
    body: "A running impairment percentage with a clear detection status.",
  },
  {
    icon: MessageSquareWarning,
    title: "30-second check",
    body: "Cancel the alert, or send help immediately — your call.",
  },
  {
    icon: MapPin,
    title: "Location SMS",
    body: "No response? Your contact gets your name, time and Maps link.",
  },
];

function Landing() {
  return (
    <main className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-6">
        <div className="flex items-center gap-2 text-primary">
          <ShieldCheck className="h-6 w-6" />
          <span className="font-display text-lg font-bold">SafeSense AI</span>
        </div>
        <Button asChild variant="secondary" size="sm">
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>

      <section className="mx-auto max-w-3xl px-4 pt-10 pb-16 text-center sm:pt-20">
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
          <span className="live-dot inline-block h-2 w-2 rounded-full bg-primary" />
          Real-time impairment monitoring
        </span>
        <h1 className="mt-6 text-4xl font-bold sm:text-6xl">
          Know when someone is too impaired to be alone.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base text-muted-foreground sm:text-lg">
          SafeSense AI scores impairment from your webcam. If it detects high risk and you
          don&apos;t respond within 30 seconds, it texts your emergency contact your live location.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg">
            <Link to="/auth">Get started free</Link>
          </Button>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-4 px-4 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {features.map(({ icon: Icon, title, body }) => (
          <div key={title} className="panel p-5">
            <Icon className="h-5 w-5 text-primary" />
            <h2 className="mt-3 text-base font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
