"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

type PlaceholderArtProps = {
  src: string;
  label: string;
  className?: string;
  imgClassName?: string;
  /** Decorative shape hint while art is missing. */
  shape?: "banner" | "square" | "round" | "wide" | "skyline";
};

/**
 * Shows designed art when the file is present under /public/trophy.
 * Until then, a labeled placeholder marks the exact slot Codex should fill.
 */
export function PlaceholderArt({
  src,
  label,
  className,
  imgClassName,
  shape = "square",
}: PlaceholderArtProps) {
  const [failed, setFailed] = useState(false);
  const fileName = src.split("/").pop() ?? src;

  if (!failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- local static art; next/image not needed for placeholders
      <img
        src={src}
        alt={label}
        className={cn("h-full w-full object-contain", imgClassName, className)}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex h-full w-full flex-col items-center justify-center gap-1 border border-dashed border-white/25 bg-white/10 px-2 text-center text-white/80",
        shape === "round" && "rounded-full",
        shape === "square" && "rounded-2xl",
        shape === "banner" && "rounded-3xl",
        shape === "wide" && "rounded-2xl",
        shape === "skyline" && "rounded-xl",
        className,
      )}
      role="img"
      aria-label={`${label} placeholder`}
      title={`Replace with ${fileName}`}
    >
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/55">Art</span>
      <span className="max-w-[10rem] text-xs font-medium leading-snug">{label}</span>
      <span className="max-w-full truncate text-[10px] text-pink-200/90">{fileName}</span>
    </div>
  );
}
