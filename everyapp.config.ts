import { defineEveryApp } from "@every-app/sdk";

export default defineEveryApp({
  id: "link-shortener",
  name: "Link Shortener",
  description: "Short links with custom aliases, QR codes and click stats for your team.",
  icon: "/icon.svg",
  access: "everyone",
  resources: {
    d1: ["DB"],
  },
  public: [
    // Short links are followed by anyone they are shared with.
    { path: "/s/:alias", methods: ["GET", "HEAD"] },
  ],
  publicAssets: ["/icon.svg"],
});
