import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Icon } from "./Icon";
import { Button } from "./ui";

type ScannerState = "idle" | "starting" | "active" | "error";

export function QrScanner({
  onToken,
  paused = false,
}: {
  onToken: (token: string) => void;
  paused?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const lastTokenRef = useRef<{ token: string; at: number } | null>(null);
  const [state, setState] = useState<ScannerState>("idle");
  const [error, setError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || paused) return;
    const canvas = canvasRef.current || document.createElement("canvas");
    canvasRef.current = canvas;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    const maxWidth = 640;
    const scale = Math.min(1, maxWidth / width);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const result = jsQR(image.data, image.width, image.height, {
      inversionAttempts: "dontInvert",
    });
    if (result?.data) {
      let token = result.data.trim();
      if (token.includes("token=")) {
        try {
          token = new URL(token, window.location.origin).searchParams.get("token") || token;
        } catch {
          const match = token.match(/[?&]token=([^&]+)/);
          if (match) token = decodeURIComponent(match[1]);
        }
      }
      const now = Date.now();
      if (
        token.startsWith("ACD1.") &&
        (!lastTokenRef.current ||
          lastTokenRef.current.token !== token ||
          now - lastTokenRef.current.at > 2200)
      ) {
        lastTokenRef.current = { token, at: now };
        onToken(token);
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [onToken, paused]);

  useEffect(() => {
    if (paused) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }
    if (state === "active" && !rafRef.current) {
      rafRef.current = requestAnimationFrame(scanFrame);
    }
  }, [paused, state, scanFrame]);

  const startCamera = async () => {
    setError(null);
    setState("starting");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser does not support camera access. Enter the code manually below.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (!mountedRef.current) {
        stopCamera();
        return;
      }
      setState("active");
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      const message = (err as Error)?.message || "";
      if (/denied|NotAllowed|Permission/i.test(message)) {
        setError("Camera permission was denied. Allow camera access in your browser, or enter the code manually.");
      } else if (/NotFound|Devices/i.test(message)) {
        setError("No camera was found on this device. Enter the code manually instead.");
      } else {
        setError(message || "The camera could not be started. Enter the code manually instead.");
      }
      setState("error");
    }
  };

  return (
    <div
      className="scan-shell"
      onClick={() => {
        if (state === "idle") startCamera();
      }}
      role={state === "idle" ? "button" : undefined}
      tabIndex={state === "idle" ? 0 : undefined}
      onKeyDown={(event) => {
        if (state === "idle" && (event.key === "Enter" || event.key === " ")) startCamera();
      }}
    >
      <video ref={videoRef} playsInline muted autoPlay style={{ display: state === "active" ? "block" : "none" }} />
      {state !== "active" && (
        <div className="scan-shell__placeholder">
          <Icon name="Scan QR" size={38} />
          {state === "starting" ? (
            <span>Starting camera…</span>
          ) : state === "error" ? (
            <>
              <span style={{ color: "var(--ink)", fontWeight: 700 }}>Camera unavailable</span>
              <span style={{ fontSize: 9.5, lineHeight: 1.5 }}>{error}</span>
              <Button size="small" variant="primary" onClick={(event) => { event.stopPropagation(); startCamera(); }}>
                Try camera again
              </Button>
            </>
          ) : (
            <>
              <span style={{ color: "var(--ink)", fontWeight: 700 }}>Scan the lecturer’s QR</span>
              <span style={{ fontSize: 9.5 }}>Tap to enable the rear camera</span>
              <span className="badge badge--neutral" style={{ marginTop: 1 }}>
                camera is optional
              </span>
            </>
          )}
        </div>
      )}
      {state === "active" && (
        <>
          <span className="scan-corner scan-corner--tl" />
          <span className="scan-corner scan-corner--tr" />
          <span className="scan-corner scan-corner--bl" />
          <span className="scan-corner scan-corner--br" />
          <span className="scan-line" />
          <span className="scan-shell__hint">Hold the code steady inside the frame</span>
        </>
      )}
      {state === "active" && (
        <button
          type="button"
          className="btn btn--small btn--dark"
          style={{ position: "absolute", right: 10, top: 10, zIndex: 5, minHeight: 29, padding: "4px 9px" }}
          onClick={(event) => {
            event.stopPropagation();
            stopCamera();
            setState("idle");
          }}
        >
          Stop
        </button>
      )}
    </div>
  );
}
