"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

export function Toaster({ ...props }: ToasterProps) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  return (
    <Sonner
      theme={theme}
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{
        classNames: {
          toast: "font-sans border border-border bg-card text-card-foreground shadow-md rounded-lg",
          title: "text-sm font-medium",
          description: "text-xs text-muted-foreground",
          actionButton:
            "bg-primary text-primary-foreground text-xs font-medium px-2.5 py-1 rounded-md",
          cancelButton:
            "bg-secondary text-secondary-foreground text-xs font-medium px-2.5 py-1 rounded-md",
        },
      }}
      {...props}
    />
  );
}
