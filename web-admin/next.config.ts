import type { NextConfig } from "next";

const configuredApiUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
const apiUrl = new URL(configuredApiUrl ?? "http://localhost:5151/api/v1");

if (
  configuredApiUrl &&
  process.env.NODE_ENV === "production" &&
  apiUrl.protocol !== "https:"
) {
  throw new Error("NEXT_PUBLIC_API_BASE_URL must use HTTPS in production.");
}

const connectSources = ["'self'", apiUrl.origin];
if (process.env.NODE_ENV !== "production") {
  connectSources.push("ws://localhost:3000");
}

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              `connect-src ${connectSources.join(" ")}`,
              `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data:",
              "font-src 'self'",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
            ].join("; "),
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          ...(process.env.NODE_ENV === "production"
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=31536000; includeSubDomains",
                },
              ]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;
