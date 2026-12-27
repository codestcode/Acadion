import type { Metadata } from "next";
import { AcadionLanding } from "@/components/landing/acadion-landing";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://acadion-ai.vercel.app"
  ),
  title: "ACADION — Notice early. Help in time.",
  description:
    "Acadion helps universities find first-year students who may need support, pairing transparent early-warning estimates with human academic advising.",
  openGraph: {
    title: "ACADION — Notice early. Help in time.",
    description:
      "Acadion helps universities find first-year students who may need support.",
    images: [
      {
        url: "/brand/og-preview.png",
        width: 1440,
        height: 810,
        alt: "ACADION cohort overview dashboard with demo data",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ACADION — Notice early. Help in time.",
    description:
      "Acadion helps universities find first-year students who may need support.",
    images: ["/brand/og-preview.png"],
  },
};

export default function LandingPage() {
  return <AcadionLanding />;
}
