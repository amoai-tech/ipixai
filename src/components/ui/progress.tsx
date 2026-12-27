"use client";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export const Progress = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<"div"> & { value?: number | null }>(({ className, value, ...props }, ref) => {
  const percent = typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  return <div {...props} ref={ref} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className={cn("relative h-4 w-full overflow-hidden rounded-full bg-secondary", className)}><div className="h-full bg-primary transition-all" style={{ width: `${percent}%` }} /></div>;
});
Progress.displayName = "Progress";
