import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/client/components/ui/button";
import { Skeleton } from "@/client/components/ui/skeleton";

/** A QR code for a short link, made in the browser, with PNG and SVG downloads. */
export function QrCode({ url, name }: { url: string; name: string }) {
  const [png, setPng] = useState<string | null>(null);
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const options = { margin: 2, errorCorrectionLevel: "M" as const };
    void Promise.all([
      QRCode.toDataURL(url, { ...options, width: 512 }),
      QRCode.toString(url, { ...options, type: "svg" }),
    ]).then(([dataUrl, markup]) => {
      if (!live) return;
      setPng(dataUrl);
      setSvg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
    });
    return () => {
      live = false;
    };
  }, [url]);

  return (
    <div className="flex flex-wrap items-center gap-4">
      {png ? (
        <img
          src={png}
          alt={`QR code for ${url}`}
          data-testid="qr-preview"
          className="size-32 rounded-md border border-border"
        />
      ) : (
        <Skeleton className="size-32" />
      )}
      <div className="flex flex-col gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!png}
          data-testid="download-png"
          render={<a href={png ?? undefined} download={`${name}.png`} />}
          nativeButton={false}
        >
          <Download />
          PNG
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!svg}
          data-testid="download-svg"
          render={<a href={svg ?? undefined} download={`${name}.svg`} />}
          nativeButton={false}
        >
          <Download />
          SVG
        </Button>
      </div>
    </div>
  );
}
