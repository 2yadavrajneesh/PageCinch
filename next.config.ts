import type { NextConfig } from "next";

// Everything runs in the browser, so no server routes are needed.
const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/(.*)", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] }];
  },
};
export default nextConfig;
