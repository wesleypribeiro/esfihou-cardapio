import { useEffect, useRef, useState } from "react";
import { ImageOff, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";

type MenuImageProps = {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  compact?: boolean;
};

export function MenuImage({
  src,
  alt,
  className,
  fallbackClassName,
  compact = false,
}: MenuImageProps) {
  const [failed, setFailed] = useState(!src);
  const [loaded, setLoaded] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setFailed(!src);
    setLoaded(false);
  }, [src]);

  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;

    const markLoaded = () => {
      setFailed(false);
      setLoaded(true);
    };
    const markFailed = () => {
      setLoaded(false);
      setFailed(true);
    };

    // Register native listeners as well as the JSX handlers. Cached images can
    // complete between the first render and React hydration, especially inside
    // lazy cards, which otherwise leaves the valid image permanently hidden.
    image.addEventListener("load", markLoaded);
    image.addEventListener("error", markFailed);
    if (image.complete && image.naturalWidth > 0) markLoaded();

    return () => {
      image.removeEventListener("load", markLoaded);
      image.removeEventListener("error", markFailed);
    };
  }, [src]);

  return (
    <div
      className={cn(
        "relative grid overflow-hidden bg-gradient-to-br from-orange-50 via-amber-50 to-red-50 text-orange-700",
        className,
        fallbackClassName,
      )}
      role="img"
      aria-label={failed ? `${alt} — imagem indisponível` : alt}
    >
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(circle_at_20%_20%,white_0,transparent_35%),radial-gradient(circle_at_80%_80%,#fed7aa_0,transparent_38%)]" />
      <div
        className={cn(
          "relative z-10 m-auto flex flex-col items-center gap-1.5 px-3 text-center transition-opacity duration-200",
          loaded ? "opacity-0" : "opacity-100",
        )}
      >
        {compact ? <ImageOff className="h-5 w-5" /> : <UtensilsCrossed className="h-7 w-7" />}
        {!compact && <span className="line-clamp-1 text-xs font-semibold">{alt}</span>}
      </div>
      {!failed && (
        <img
          ref={imageRef}
          src={src ?? undefined}
          alt=""
          aria-hidden="true"
          className={cn(
            "absolute inset-0 z-20 h-full w-full object-cover transition-opacity duration-300",
            loaded ? "opacity-100" : "opacity-0",
          )}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
