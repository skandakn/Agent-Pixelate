import { describe, it, expect } from "vitest";
import {
  detectProductCategory,
  getPosterMetadataForBrief,
  getProductVisualOptions,
} from "@/lib/productImagery";
import { CUSTOM_STARTER_TEMPLATES, DEMO_PRESETS } from "@/data/presets";
import { CampaignBrief } from "@/types/campaign";

describe("productImagery & Commercial Poster Engine", () => {
  it("resolves tailored poster metadata for hydration bottle", () => {
    const meta = getPosterMetadataForBrief({
      productName: "LumaDrop Hydro",
      productDescription: "Self-cleaning UV-C smart insulated water bottle crafted from titanium.",
      targetAudience: "Athletes",
      brandTone: "Minimalist",
      platforms: ["Instagram"],
    });
    expect(meta.headlines.length).toBeGreaterThanOrEqual(3);
    expect(meta.badge).toBeDefined();
    expect(meta.tagline).toBeDefined();
    expect(meta.features.length).toBeGreaterThanOrEqual(3);
    expect(meta.ctaText).toBe("PRE-ORDER NOW →");
    expect(meta.headlines[0]).toContain("HYDRATION");
  });

  it("resolves tailored poster metadata for earbuds", () => {
    const meta = getPosterMetadataForBrief(DEMO_PRESETS[0].brief);
    expect(meta.headlines.length).toBeGreaterThanOrEqual(3);
    expect(meta.badge).toContain("PRO SERIES");
    expect(meta.ctaText).toBe("DISCOVER SOUND →");
    expect(meta.headlines[0]).toContain("SILENCE");
  });

  it("resolves tailored poster metadata for matcha tea", () => {
    const meta = getPosterMetadataForBrief({
      productName: "Kuroha Ceremonial",
      productDescription: "Single-cultivar first-harvest Uji matcha stone-milled to order in Kyoto.",
      targetAudience: "Wellness seekers",
      brandTone: "Luxury",
      platforms: ["Instagram"],
    });
    expect(meta.headlines.some((h) => h.includes("UJI") || h.includes("RITUAL") || h.includes("FOCUS"))).toBe(true);
    expect(meta.badge).toContain("FIRST HARVEST");
  });

  it("classifies all custom starter templates without earbuds or substring leakage", () => {
    const saasStarter = CUSTOM_STARTER_TEMPLATES.find((t) => t.id === "starter-saas")!.brief;
    const apparelStarter = CUSTOM_STARTER_TEMPLATES.find((t) => t.id === "starter-apparel")!.brief;
    const homeStarter = CUSTOM_STARTER_TEMPLATES.find((t) => t.id === "starter-smarthome")!.brief;
    const luxuryStarter = CUSTOM_STARTER_TEMPLATES.find((t) => t.id === "starter-luxury")!.brief;

    expect(detectProductCategory(saasStarter)).toBe("audio_earbuds");
    expect(detectProductCategory(apparelStarter)).toBe("footwear_apparel");
    expect(detectProductCategory(homeStarter)).toBe("wearable_tech");
    expect(detectProductCategory(luxuryStarter)).toBe("skincare_beauty");

    const earbudsMeta = getPosterMetadataForBrief(saasStarter);
    expect(earbudsMeta.badge).toContain("NEURAL ISOLATION");
    expect(earbudsMeta.headlines[0]).toContain("SILENCE THE CITY");
    expect(earbudsMeta.tagline).toContain("neural acoustic isolation");

    // Verify substring collision resistance ('tea' in teams, 'ring' in monitoring, 'pod' in pods)
    const trapBrief: CampaignBrief = {
      productName: "OpsPulse SaaS",
      productDescription: "Team monitoring platform for Kubernetes pods and software developer workflows.",
      targetAudience: "Platform engineers",
      brandTone: "Bold",
      platforms: ["LinkedIn"],
    };
    expect(detectProductCategory(trapBrief)).toBe("saas_software");
  });

  it("generates 4 distinct visual photography styles with images", () => {
    const options = getProductVisualOptions(DEMO_PRESETS[0].brief, "camp_123");
    expect(options).toHaveLength(4);
    expect(options[0].id).toContain("studio");
    expect(options[1].id).toContain("lifestyle");
    expect(options[2].id).toContain("macro");
    expect(options[3].id).toContain("editorial");
    options.forEach((opt) => {
      expect(opt.imageUrl).toMatch(/^https?:\/\//);
      expect(opt.imageUrl).not.toContain("photo-1544816155");
      expect(opt.label).toBeDefined();
      expect(opt.description).toBeDefined();
    });
  });

  it("keeps earbud campaign images focused on earbuds and their case", () => {
    const options = getProductVisualOptions(DEMO_PRESETS[0].brief, "camp_earbuds");
    expect(options).toHaveLength(4);
    expect(options.every((option) => option.imageUrl.includes("photo-1590658268037"))).toBe(true);
    expect(options.map((option) => option.description).join(" ")).not.toMatch(/portrait|person|model/i);
  });

  it("uses an unbranded footwear image for custom shoe campaigns", () => {
    const shoeBrief: CampaignBrief = {
      productName: "Veloce Carbon Strider",
      productDescription:
        "Featherlight aerospace carbon-plate marathon racing shoes with responsive bio-traction lugs.",
      targetAudience: "Competitive marathon runners",
      brandTone: "Bold",
      platforms: ["Instagram"],
    };
    const options = getProductVisualOptions(shoeBrief, "camp_veloce");

    expect(detectProductCategory(shoeBrief)).toBe("footwear_apparel");
    expect(options[0].imageUrl).not.toContain("photo-1542291026");
    expect(options[0].imageUrl).toContain("photo-1687511845973");
  });

  it("falls back gracefully for unknown generic products without headphone imagery", () => {
    const genericBrief: CampaignBrief = {
      productName: "Quantum Widget X",
      productDescription: "An enigmatic quantum device with mysterious properties.",
      targetAudience: "Quantum physicists",
      brandTone: "Bold",
      platforms: ["Instagram"],
    };
    const meta = getPosterMetadataForBrief(genericBrief);
    expect(meta.headlines).toHaveLength(3);
    expect(meta.ctaText).toBe("PRE-ORDER NOW →");

    const options = getProductVisualOptions(genericBrief, "camp_generic");
    expect(options).toHaveLength(4);
    expect(options[0].imageUrl).not.toContain("photo-1505740420928");
    expect(options.map((o) => o.imageUrl).join(" ")).not.toContain("photo-1526170375885");
  });

  it("classifies security, fintech, and health topics cleanly with non-retail CTAs", () => {
    const secBrief: CampaignBrief = {
      productName: "ZeroVault Guard",
      productDescription: "Automated SOC2 compliance and zero-trust firewall monitoring.",
      targetAudience: "CISOs",
      brandTone: "Bold",
      platforms: ["LinkedIn"],
    };
    expect(detectProductCategory(secBrief)).toBe("cyber_security");
    expect(getPosterMetadataForBrief(secBrief).ctaText).toBe("RUN SECURITY AUDIT →");

    const finBrief: CampaignBrief = {
      productName: "PayRail Treasury",
      productDescription: "Instant global invoice settlements and banking APIs.",
      targetAudience: "CFOs",
      brandTone: "Minimalist",
      platforms: ["LinkedIn"],
    };
    expect(detectProductCategory(finBrief)).toBe("fintech_finance");
    expect(getPosterMetadataForBrief(finBrief).ctaText).toBe("START BUILDING →");
  });

  it("classifies desk lamps as lighting_lamp instead of tech_hardware keyboard", () => {
    const lampBrief: CampaignBrief = {
      productName: "Solace Halo Smart Lamp",
      productDescription:
        "Circadian-syncing brushed aluminum desk lamp with warm amber sunset mode and glare-free optical diffuser.",
      targetAudience: "Remote founders and architects",
      brandTone: "Minimalist",
      platforms: ["Instagram", "LinkedIn"],
    };
    expect(detectProductCategory(lampBrief)).toBe("lighting_lamp");
    const options = getProductVisualOptions(lampBrief, "camp_lamp");
    expect(options).toHaveLength(4);
    expect(options[0].imageUrl).not.toContain("photo-1587829741301");
    expect(options[0].imageUrl).toContain("photo-1507473885765");
  });
});
