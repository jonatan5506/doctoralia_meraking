import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright", "playwright-core"],
  experimental: {
    // Importação de leads envia lotes grandes de linhas para o servidor
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
};

export default nextConfig;
