"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { X, Zap, ZapOff, Image as ImageIcon, Keyboard, RefreshCw, Camera, Repeat, CheckCircle2 } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import Logo from "@/components/Logo";
import { cn } from "@/lib/utils";
import { isValidRetailBarcode, normalizeBarcode } from "@/lib/barcode-intelligence";
import { writeScanResult } from "@/types/scanResult";
import toast from "react-hot-toast";

type Mode = "barcode" | "photo";
type CamState = "intro" | "requesting" | "live" | "denied" | "unavailable" | "error";

/**
 * Cross-browser scanner.
 * Root cause of the iOS failure: the old page required the BarcodeDetector
 * API, which Safari (iOS/macOS) does not ship, so it bailed before ever
 * asking for camera permission. Now: getUserMedia on a user tap (iOS
 * requires a gesture + HTTPS), BarcodeDetector where available, and the
 * ZXing decoder (dynamically imported) everywhere else, incl. iOS Safari.
 */
export default function ScanPage() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>("barcode");
  const [cam, setCam] = useState<CamState>("intro");
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [canSwitch, setCanSwitch] = useState(false);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [manualOpen, setManualOpen] = useState(false);
  const [manualBarcode, setManualBarcode] = useState("");
  const [shake, setShake] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const rafRef = useRef(0);
  const lastScanRef = useRef("");
  const lastScanTimeRef = useRef(0);
  const pendingRef = useRef({ code: "", count: 0 });
  const busyRef = useRef(false);

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    try { controlsRef.current?.stop(); } catch { /* already stopped */ }
    controlsRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setTorchOn(false);
  }, []);

  const handleDetected = useCallback(async (barcode: string) => {
    const normalizedBarcode = normalizeBarcode(barcode);
    if (!isValidRetailBarcode(normalizedBarcode) || busyRef.current) return;
    const now = Date.now();
    if (normalizedBarcode === lastScanRef.current && now - lastScanTimeRef.current < 5000) return;
    lastScanRef.current = normalizedBarcode;
    lastScanTimeRef.current = now;
    busyRef.current = true;
    setScanError(null);
    setScanning(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcode: normalizedBarcode, mode }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.status === 429) {
        setScanError("The scanning service is temporarily busy. Please try again shortly.");
        return;
      }
      const data = await res.json();
      if (data?.product && data?.analysis) {
        writeScanResult({ product: data.product, analysis: data.analysis, quantity: 1, alternatives: data.alternatives });
        router.replace("/results");
        return;
      }
      if (data?.reason === "not_found") {
        router.replace(`/correct-product?barcode=${normalizedBarcode}`);
        return;
      }
      setScanError(data?.error || "Something went wrong on our end. Please try scanning again.");
    } catch (err: any) {
      clearTimeout(timeout);
      setScanError(err?.name === "AbortError"
        ? "The product lookup took too long. Try again, or use a photo of the back label."
        : "Scan failed. Please try again.");
    } finally {
      busyRef.current = false;
      setScanning(false);
    }
  }, [mode, router]);

  const onDecoded = useCallback((raw: string) => {
    const normalized = normalizeBarcode(raw);
    if (!isValidRetailBarcode(normalized)) { pendingRef.current = { code: "", count: 0 }; return; }
    if (normalized === pendingRef.current.code) pendingRef.current.count += 1;
    else pendingRef.current = { code: normalized, count: 1 };
    if (pendingRef.current.count >= 2) {
      pendingRef.current = { code: "", count: 0 };
      stopCamera();
      setCam("intro");
      handleDetected(normalized);
    }
  }, [handleDetected, stopCamera]);

  const startCamera = useCallback(async (face: "environment" | "user") => {
    if (!navigator.mediaDevices?.getUserMedia) { setCam("unavailable"); return; }
    setCam("requesting");
    setScanError(null);
    stopCamera();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: face }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
    } catch (err: any) {
      if (err?.name === "NotAllowedError" || err?.name === "SecurityError") { setCam("denied"); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      } catch (err2: any) {
        setCam(err2?.name === "NotAllowedError" ? "denied" : "unavailable");
        return;
      }
    }
    streamRef.current = stream;
    const track = stream.getVideoTracks()[0];
    const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
    setTorchSupported(Boolean(caps.torch));
    navigator.mediaDevices.enumerateDevices()
      .then((d) => setCanSwitch(d.filter((x) => x.kind === "videoinput").length > 1))
      .catch(() => setCanSwitch(false));

    const video = videoRef.current;
    if (!video) { setCam("error"); return; }
    video.srcObject = stream;
    video.muted = true;
    try { await video.play(); } catch { /* iOS may need the tap; stream is attached */ }
    setCam("live");

    if ("BarcodeDetector" in window) {
      // @ts-expect-error - BarcodeDetector not in lib.dom.d.ts
      const detector = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
      let detecting = false; let last = 0;
      const tick = async (now: number) => {
        if (video.readyState >= 2 && !detecting && now - last >= 120) {
          detecting = true; last = now;
          try {
            const codes = await detector.detect(video);
            if (codes[0]?.rawValue) onDecoded(codes[0].rawValue);
          } catch { /* frame not ready */ } finally { detecting = false; }
        }
        if (streamRef.current === stream) rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } else {
      // iOS Safari path: ZXing decodes from the same stream.
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import("@zxing/browser"),
          import("@zxing/library"),
        ]);
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]);
        hints.set(DecodeHintType.TRY_HARDER, true);
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
        controlsRef.current = await reader.decodeFromStream(stream, video, (result) => {
          if (result) onDecoded(result.getText());
        });
      } catch {
        setScanError("Barcode decoding could not start. Use manual entry or a label photo below.");
      }
    }
  }, [onDecoded, stopCamera]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  // FAB "Photo" deep-links here as /scan?mode=photo.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") === "photo") setMode("photo");
  }, []);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) {
      toast.error("Flash isn't available in this browser. On iPhone, Safari doesn't expose the torch to websites — try brighter light or a label photo.");
      return;
    }
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      toast.error("Could not change the flash setting.");
    }
  }

  async function handlePhotoCapture(blob: Blob) {
    const formData = new FormData();
    formData.append("image", blob, "capture.jpg");
    setScanning(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);
    try {
      const res = await fetch("/api/scan-product-photo", { method: "POST", body: formData, signal: controller.signal });
      clearTimeout(timeout);
      if (res.status === 429) { toast.error("The AI label-reading service is temporarily busy. Please try again shortly."); return; }
      const data = await res.json();
      if (!res.ok || data?.error) { toast.error(data?.error || "Photo scan failed"); return; }
      if (data?.product && data?.analysis) {
        writeScanResult({ product: data.product, analysis: data.analysis, quantity: 1, alternatives: data.alternatives });
        router.replace("/results");
      } else toast.error("Could not identify product from photo");
    } catch (err: any) {
      clearTimeout(timeout);
      toast.error(err?.name === "AbortError" ? "Analysis took too long. Try a clearer photo or scan the barcode." : "Photo scan failed");
    } finally { setScanning(false); }
  }

  function pickPhoto() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => { const f = input.files?.[0]; if (f) handlePhotoCapture(f); };
    input.click();
  }

  function captureFrame() {
    const video = videoRef.current;
    if (!video || cam !== "live") { pickPhoto(); return; }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => { if (blob) handlePhotoCapture(blob); }, "image/jpeg");
  }

  return (
    <PageShell variant="fullscreen">
      <div className="scan-shell absolute inset-0 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[520px] flex-col px-page pb-[calc(var(--safe-bottom)+24px)] pt-[calc(var(--safe-top)+14px)]">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <button onClick={() => router.back()} aria-label="Close scanner" className="icon-btn glass rounded-full">
              <X size={20} className="text-cream" />
            </button>
            <Logo size={40} />
            <button onClick={toggleTorch} aria-label="Toggle flash" aria-pressed={torchOn}
              className={cn("icon-btn glass rounded-full", torchOn && "icon-btn--active")}>
              {torchOn ? <Zap size={18} className="text-clay" /> : <ZapOff size={18} className="text-cream" />}
            </button>
          </div>

          <h1 className="text-h1 text-cream mt-5 text-center">Scan a product</h1>
          <p className="text-sand text-sm mt-2 text-center">
            {cam === "live" ? "Align the barcode within the frame" : "Point your camera at a barcode, or use a label photo."}
          </p>

          <div className="scan-viewfinder mt-5" style={{ aspectRatio: "4 / 3.4" }}>
            <video ref={videoRef} muted playsInline autoPlay />
            {cam === "live" && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="scan-frame">
                  <div className="scan-corner--tl" /><div className="scan-corner--tr" />
                  <div className="scan-corner--bl" /><div className="scan-corner--br" />
                  <div className="scan-line" />
                </div>
              </div>
            )}
            {cam !== "live" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center" style={{ background: "#eef4e8" }}>
                {cam === "intro" && (<>
                  <CheckCircle2 size={34} className="text-moss" />
                  <p className="text-cream text-body font-semibold">Camera permission</p>
                  <p className="text-sand text-sm">NutriScan uses your camera only to read the barcode on screen. Nothing is recorded or uploaded from the live view.</p>
                  <button className="btn btn--primary" onClick={() => startCamera(facing)}>
                    <Camera size={18} /> Enable camera
                  </button>
                </>)}
                {cam === "requesting" && (<>
                  <RefreshCw size={32} className="text-moss animate-spin" />
                  <p className="text-cream text-body font-semibold">Waiting for permission…</p>
                  <p className="text-sand text-sm">Tap “Allow” when your browser asks.</p>
                </>)}
                {cam === "denied" && (<>
                  <Camera size={34} className="text-rust" />
                  <p className="text-cream text-body font-semibold">Camera is blocked</p>
                  <p className="text-sand text-sm">On iPhone Safari: tap the <strong>aA</strong> icon in the address bar → Website Settings → Camera → Allow, then reload. Or Settings → Safari → Camera → Allow.</p>
                  <button className="btn btn--primary" onClick={() => startCamera(facing)}>Try again</button>
                </>)}
                {(cam === "unavailable" || cam === "error") && (<>
                  <Camera size={34} className="text-rust" />
                  <p className="text-cream text-body font-semibold">No camera available here</p>
                  <p className="text-sand text-sm">Camera needs a secure (HTTPS) page and a device camera. Manual entry and label photo below work everywhere.</p>
                  <button className="btn btn--secondary" onClick={() => startCamera(facing)}>Retry</button>
                </>)}
              </div>
            )}
            {scanning && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center" style={{ background: "rgba(247,245,238,.92)" }}>
                <RefreshCw size={38} className="text-moss animate-spin mb-4" />
                <p className="text-cream text-body font-semibold">Analysing product…</p>
                <p className="text-sand text-xs mt-1">Looking up the product and label details…</p>
              </div>
            )}
          </div>

          {cam === "live" && !torchSupported && (
            <p className="text-muted text-xs mt-3 text-center">Flash: this browser doesn’t expose the torch to websites (true on iPhone Safari). Brighter light or a label photo works best.</p>
          )}
          {scanError && <p className="alert alert--danger mt-4" role="alert">{scanError}</p>}

          <div className="row mt-5" style={{ justifyContent: "center" }}><div className="segmented" role="tablist" aria-label="Scan mode">
            <button onClick={() => setMode("barcode")} className={cn("chip", mode === "barcode" && "chip--active")}>Barcode</button>
            <button onClick={() => setMode("photo")} className={cn("chip", mode === "photo" && "chip--active")}>Photo of label</button>
          </div></div>

          <div className="row mt-6" style={{ justifyContent: "center", gap: 28, alignItems: "flex-start" }}>
            <span className="scan-control">
              <button onClick={pickPhoto} aria-label="Upload from gallery"><ImageIcon size={21} /></button>Gallery
            </span>
            <span className="scan-control">
              <button onClick={mode === "photo" ? captureFrame : () => cam === "live" ? captureFrame() : startCamera(facing)}
                aria-label={mode === "photo" ? "Capture label photo" : "Start camera"}
                style={{ width: 68, height: 68, background: "var(--clay)", color: "#fff", borderColor: "var(--clay)", boxShadow: "0 12px 28px rgba(201,111,74,.35)" }}>
                <Camera size={29} strokeWidth={2.3} />
              </button>{mode === "photo" ? "Capture" : "Scan"}
            </span>
            <span className="scan-control">
              <button onClick={() => setManualOpen(true)} aria-label="Enter barcode manually"><Keyboard size={21} /></button>Manual
            </span>
            {canSwitch && cam === "live" && (
              <span className="scan-control">
                <button aria-label="Switch camera" onClick={() => { const next = facing === "environment" ? "user" : "environment"; setFacing(next); startCamera(next); }}>
                  <Repeat size={21} />
                </button>Flip
              </span>
            )}
          </div>
          <p className="text-muted text-xs mt-5 text-center">Best results with Indian EAN-13 food barcodes beginning with 890.</p>
          <p className="text-muted text-xs mt-2 text-center">
            Product not found?{" "}
            <a href="/contribute" style={{ color: "var(--clay)", fontWeight: 600 }}>Contribute it</a>
            {" "}— moderated submissions grow our verified Indian coverage.
          </p>
        </div>
      </div>

      {manualOpen && (
        <div className="absolute inset-0 z-20 flex items-end" style={{ background: "rgba(34,57,46,.45)" }} onClick={() => setManualOpen(false)}>
          <div className="glass w-full rounded-t-2xl p-page pb-8" onClick={(e) => e.stopPropagation()}>
            <p className="text-h3 text-cream mb-4">Enter barcode</p>
            <form className="stack--sm" onSubmit={(event) => {
              event.preventDefault();
              const value = manualBarcode.trim();
              if (!isValidRetailBarcode(normalizeBarcode(value))) { setShake(true); setTimeout(() => setShake(false), 500); toast.error("Enter a valid retail barcode (EAN/UPC)."); return; }
              setManualOpen(false);
              handleDetected(value);
            }}>
              <label htmlFor="manual-barcode" className="text-xs text-sand">Barcode number</label>
              <input id="manual-barcode" className={cn("input", shake && "shake")} inputMode="numeric" autoComplete="off"
                placeholder="e.g. 8901058851599" autoFocus value={manualBarcode}
                onChange={(e) => setManualBarcode(e.target.value)} aria-describedby="manual-barcode-help" />
              <p id="manual-barcode-help" className="text-xs text-sand">You can enter the number printed below the barcode.</p>
              <button type="submit" className="btn btn--primary w-full">Find product</button>
            </form>
          </div>
        </div>
      )}
    </PageShell>
  );
}
