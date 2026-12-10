import type { ItemType } from "@/domain/schemas";
import { DetectiveHeroIllustration } from "./DetectiveHeroIllustration";

interface HeroSectionProps {
  demoOpen: boolean;
  onStartReport: (type: ItemType) => void;
  onToggleDemo: () => void;
}

export function HeroSection({ demoOpen, onStartReport, onToggleDemo }: HeroSectionProps) {
  return (
    <section aria-labelledby="hero-heading" className="hero">
      <div>
        <span className="hero-eyebrow">Campus Case-File AI Investigator</span>
        <h1 id="hero-heading">Every lost item leaves a clue. Let the detective connect it.</h1>
        <p className="hero-subtitle">
          AI-powered lost and found matching using photos, descriptions, timestamps, and locations
          with private ownership verification.
        </p>
        <div className="hero-actions">
          <button type="button" className="btn btn-hero-lost" onClick={() => onStartReport("lost")}>
            I lost something
          </button>
          <button
            type="button"
            className="btn btn-hero-found"
            onClick={() => onStartReport("found")}
          >
            I found something
          </button>
          <button
            type="button"
            className="btn btn-hero-demo"
            aria-expanded={demoOpen}
            onClick={onToggleDemo}
          >
            Try demo
          </button>
        </div>
      </div>

      <div className="hero-illustration-wrap">
        <DetectiveHeroIllustration />
      </div>
    </section>
  );
}
