import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CameraOff, Play, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { analyzeFrame, sendEmergencyAlert } from "@/lib/safesense.functions";

const SAMPLE_INTERVAL_MS = 4000;
const ALERT_THRESHOLD = 75;
const COUNTDOWN_SECONDS = 30;

type Coords = { latitude: number | null; longitude: number | null; error: string | null };

function getPosition(): Promise<Coords> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve({ latitude: null, longitude: null, error: "Geolocation unsupported" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          error: null,
        }),
      (err) => resolve({ latitude: null, longitude: null, error: err.message }),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  });
}

function statusMeta(status: string, confidence: number) {
  if (status === "no_face")
    return { label: "No face detected", color: "text-muted-foreground", bar: "bg-muted-foreground" };
  if (confidence >= ALERT_THRESHOLD)
    return { label: "Impairment detected", color: "text-destructive", bar: "bg-destructive" };
  if (confidence >= 45)
    return { label: "Possible impairment", color: "text-caution", bar: "bg-caution" };
  return { label: "Normal — you look alert", color: "text-safe", bar: "bg-safe" };
}

export function DetectionPanel({
  userId,
  onHistoryChange,
}: {
  userId: string;
  onHistoryChange: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runningRef = useRef(false);
  const alertingRef = useRef(false);
  const sampleCountRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [confidence, setConfidence] = useState(0);
  const [status, setStatus] = useState("idle");
  const [reason, setReason] = useState("");
  const [lastCheck, setLastCheck] = useState<Date | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [dispatching, setDispatching] = useState(false);

  const runAnalysis = useServerFn(analyzeFrame);
  const runAlert = useServerFn(sendEmergencyAlert);

  const logEvent = useCallback(
    async (payload: {
      confidence: number;
      status: string;
      reason: string;
      alertStatus?: string;
    }) => {
      const { error } = await supabase.from("detection_events").insert({
        user_id: userId,
        confidence: payload.confidence,
        status: payload.status,
        reason: payload.reason,
        alert_sent: false,
        alert_status: payload.alertStatus ?? null,
      });
      if (!error) onHistoryChange();
    },
    [onHistoryChange, userId],
  );

  const stopCountdown = useCallback(() => {
    if (countdownRef.current) clearInterval(countdownRef.current);
    countdownRef.current = null;
  }, []);

  const dispatchAlert = useCallback(
    async (score: number) => {
      stopCountdown();
      setDispatching(true);
      try {
        const coords = await getPosition();
        const result = await runAlert({
          data: {
            confidence: score,
            latitude: coords.latitude,
            longitude: coords.longitude,
            locationError: coords.error,
          },
        });
        if (result.smsSent) {
          toast.success(`Help alerted: ${result.alertStatus}`);
        } else {
          toast.warning(result.alertStatus);
        }
        onHistoryChange();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not send the alert");
      } finally {
        setDispatching(false);
        setAlertOpen(false);
        alertingRef.current = false;
      }
    },
    [onHistoryChange, runAlert, stopCountdown],
  );

  const triggerAlert = useCallback(
    (score: number) => {
      if (alertingRef.current) return;
      alertingRef.current = true;
      setAlertOpen(true);
      setCountdown(COUNTDOWN_SECONDS);
      stopCountdown();
      countdownRef.current = setInterval(() => {
        setCountdown((current) => {
          if (current <= 1) {
            stopCountdown();
            void dispatchAlert(score);
            return 0;
          }
          return current - 1;
        });
      }, 1000);
    },
    [dispatchAlert, stopCountdown],
  );

  const captureAndAnalyse = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;

    const width = 480;
    const height = Math.round((video.videoHeight / video.videoWidth) * width) || 360;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const image = canvas.toDataURL("image/jpeg", 0.6);

    const result = await runAnalysis({ data: { image } });
    setConfidence(result.confidence);
    setStatus(result.status);
    setReason(result.reason);
    setLastCheck(new Date());

    sampleCountRef.current += 1;
    const shouldLog = result.confidence >= 45 || sampleCountRef.current % 8 === 1;
    if (shouldLog) {
      const level =
        result.confidence >= ALERT_THRESHOLD
          ? "impaired"
          : result.confidence >= 45
            ? "caution"
            : "normal";
      void logEvent({ confidence: result.confidence, status: level, reason: result.reason });
    }

    if (result.confidence >= ALERT_THRESHOLD && result.status !== "no_face") {
      triggerAlert(result.confidence);
    }
  }, [logEvent, runAnalysis, triggerAlert]);

  const scheduleNext = useCallback(
    (delay: number) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(async () => {
        if (!runningRef.current) return;
        try {
          await captureAndAnalyse();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Analysis failed");
        }
        if (runningRef.current) scheduleNext(SAMPLE_INTERVAL_MS);
      }, delay);
    },
    [captureAndAnalyse],
  );

  const stopDetection = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus("idle");
    setConfidence(0);
    setReason("");
  }, []);

  const startDetection = useCallback(async () => {
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      runningRef.current = true;
      sampleCountRef.current = 0;
      setRunning(true);
      setStatus("starting");
      scheduleNext(1200);
      // Warm up location permission so an automatic alert has coordinates.
      void getPosition();
    } catch {
      toast.error("Camera access denied. Allow the webcam to run detection.");
    } finally {
      setStarting(false);
    }
  }, [scheduleNext]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const meta = statusMeta(status, confidence);

  return (
    <section className="panel overflow-hidden">
      <div className="relative aspect-video w-full bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          className="h-full w-full scale-x-[-1] object-cover"
        />
        <canvas ref={canvasRef} className="hidden" />
        {!running && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <CameraOff className="h-8 w-8" />
            <p className="text-sm">Camera off</p>
          </div>
        )}
        {running && (
          <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-background/80 px-3 py-1 text-xs backdrop-blur">
            <span className="live-dot inline-block h-2 w-2 rounded-full bg-destructive" />
            Live
          </div>
        )}
      </div>

      <div className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs tracking-wide text-muted-foreground uppercase">
              Impairment confidence
            </p>
            <p className="font-display text-5xl font-bold">{Math.round(confidence)}%</p>
          </div>
          <div className="text-right">
            <p className={`text-sm font-semibold ${meta.color}`}>
              {running || status !== "idle" ? meta.label : "Detection stopped"}
            </p>
            <p className="text-xs text-muted-foreground">
              {reason || (lastCheck ? `Checked ${lastCheck.toLocaleTimeString()}` : "Idle")}
            </p>
          </div>
        </div>

        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className={`h-full rounded-full transition-all duration-500 ${meta.bar}`}
            style={{ width: `${Math.max(2, Math.round(confidence))}%` }}
          />
        </div>

        <div className="mt-5 flex gap-3">
          {running ? (
            <Button variant="destructive" onClick={stopDetection} className="flex-1">
              <Square className="mr-2 h-4 w-4" /> Stop detection
            </Button>
          ) : (
            <Button onClick={() => void startDetection()} disabled={starting} className="flex-1">
              <Play className="mr-2 h-4 w-4" />
              {starting ? "Starting…" : "Start detection"}
            </Button>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Frames are checked every {SAMPLE_INTERVAL_MS / 1000}s. An alert triggers at{" "}
          {ALERT_THRESHOLD}% confidence.
        </p>
      </div>

      {alertOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-4 backdrop-blur">
          <div className="panel w-full max-w-md border-destructive p-6 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
            <h2 className="mt-4 text-2xl font-bold">Impairment detected</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Confidence {Math.round(confidence)}%. If you don&apos;t respond, we&apos;ll text your
              emergency contact your location.
            </p>
            <p className="font-display mt-5 text-6xl font-bold text-destructive">
              {dispatching ? "…" : countdown}
            </p>
            <p className="text-xs text-muted-foreground">
              {dispatching ? "Sending alert…" : "seconds to respond"}
            </p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <Button
                variant="secondary"
                className="flex-1"
                disabled={dispatching}
                onClick={() => {
                  stopCountdown();
                  setAlertOpen(false);
                  alertingRef.current = false;
                  void logEvent({
                    confidence,
                    status: "caution",
                    reason: "User cancelled the alert",
                    alertStatus: "Cancelled by user",
                  });
                  toast.info("Alert cancelled");
                }}
              >
                I&apos;m okay — cancel
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                disabled={dispatching}
                onClick={() => void dispatchAlert(confidence)}
              >
                Send help now
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
