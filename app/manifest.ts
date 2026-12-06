import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "WarTable",
    short_name: "WarTable",
    description: "A multiplayer game of world conquest.",
    start_url: "/games",
    scope: "/",
    display: "standalone",
    orientation: "landscape",
    background_color: "#101b22",
    theme_color: "#101b22",
    icons: [
      { src: "/wartable-192.png", sizes: "192x192", type: "image/png" },
      { src: "/wartable-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
