import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/demo", "/privacy", "/sign-in", "/sign-up", "/design-preview"],
        disallow: ["/api/"],
      },
    ],
  };
}
