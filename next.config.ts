import type { NextConfig } from "next";

type RemotePattern = NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>[number];

/**
 * Hosts the image optimizer may fetch from. Uploaded media is served same-origin
 * through /api/media, so only the object-storage host needs listing. A wildcard
 * host would let anyone use /_next/image to fetch arbitrary images through this
 * server's bandwidth.
 */
function remotePatternFromUrl(raw: string | undefined): RemotePattern | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return {
      protocol: url.protocol.replace(":", "") as "http" | "https",
      hostname: url.hostname,
      port: url.port,
      pathname: "/**",
    };
  } catch {
    return null;
  }
}

const storagePattern = remotePatternFromUrl(process.env.S3_PUBLIC_URL);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: "http",
        hostname: "178.105.14.11",
        port: "29000",
        pathname: "/**",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "29000",
        pathname: "/**",
      },
      ...(storagePattern ? [storagePattern] : []),
    ],
  },
};

export default nextConfig;
