import { CampaignBrief, VisualOption, VisualStyle } from "@/types/campaign";

export interface ProductVisualSet {
  category: string;
  options: VisualOption[];
}

interface CategoryTemplate {
  keywords: string[];
  options: {
    label: string;
    style: VisualStyle;
    imageUrl: string;
    description: string;
    lighting: string;
    composition: string;
  }[];
}

const CATEGORY_TEMPLATES: Record<string, CategoryTemplate> = {
  hydration_bottle: {
    keywords: ["bottle", "hydro", "water", "flask", "tumbler", "drinkware", "hydration", "titanium"],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=1400&q=85",
        description: "Minimalist titanium vacuum flask floating on dark obsidian slate with soft rim glow.",
        lighting: "Dual-axis rim light with cyan bounce and specular highlight on metallic seam",
        composition: "Centered packshot with 20% negative breathing space and subtle reflection",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1523362628745-0c100150b504?auto=format&fit=crop&w=1400&q=85",
        description: "Hydration flask positioned in active urban runner and commuter setting.",
        lighting: "Warm natural daylight with soft directional sun flare",
        composition: "Rule-of-thirds environmental framing with dynamic depth of field",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=1400&q=85&sat=-20&con=15",
        description: "Extreme tactile macro detailing lid texture, silicone grip, and condensation beads.",
        lighting: "Precision micro-spotlight highlighting brushed metal grain",
        composition: "Tight 45° angled crop emphasizing premium hardware craftsmanship",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1589365278144-c9e705f843ba?auto=format&fit=crop&w=1400&q=85",
        description: "High-contrast chiaroscuro luxury campaign aesthetic with deep cinematic shadows.",
        lighting: "Dramatic single-source overhead key light with deep black shadows",
        composition: "Asymmetric silhouette anchored right with kinetic display copy space",
      },
    ],
  },
  audio_earbuds: {
    keywords: [
      "earbud",
      "earbuds",
      "audio",
      "noise",
      "noise-canceling",
      "headphone",
      "headphones",
      "sound",
      "acoustic",
      "pods",
      "earpods",
      "music",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=1400&q=85",
        description: "Matte obsidian acoustic pods resting in open charging case on dark slate.",
        lighting: "Studio softbox overhead with dual edge rim glow on ear tip contours",
        composition: "Geometric top-three-quarters isolation with deep pedestal shadow",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=1400&q=85&sat=-12",
        description: "Earbuds and charging case presented as a clean product-only campaign shot.",
        lighting: "Moody neon atmospheric backlight with warm front key fill",
        composition: "Isolated earbuds and open case, with no people, faces, ears, or hands",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=1400&q=85&sat=-20&con=8",
        description: "Ultra-close macro view of acoustic mic mesh, touch sensors, and titanium ring.",
        lighting: "Micro-diffused fiber-optic rim illuminating fine sound port apertures",
        composition: "Extreme diagonal macro highlighting microscopic acoustic engineering",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=1400&q=85&sat=-24&con=12",
        description: "Futuristic dark-mode editorial campaign framing bold industrial audio hardware.",
        lighting: "Cold cyan and violet split lighting with high contrast ratios",
        composition: "Floating hardware levitation over liquid dark reflection",
      },
    ],
  },
  matcha_tea: {
    keywords: ["matcha", "tea", "kyoto", "ceremonial", "kuroha", "whisk", "chasen", "chawan", "herbal"],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1576092768241-dec231879fc3?auto=format&fit=crop&w=1400&q=85",
        description: "Ceremonial jade matcha bowl with traditional bamboo chasen whisk on minimalist stone.",
        lighting: "Soft diffuse studio daylight with gentle warmth on ceramic glaze",
        composition: "Balanced zen composition with artisanal bowl and whisk alignment",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1536256263959-770b48d82b0a?auto=format&fit=crop&w=1400&q=85",
        description: "Serene morning pouring ritual featuring creamy emerald green matcha foam.",
        lighting: "Organic morning sun streaming across wooden counter with natural shadows",
        composition: "Overhead artisanal flat-lay capturing authentic preparation gesture",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1515823662273-ad9525e58846?auto=format&fit=crop&w=1400&q=85",
        description: "Macro texture of stone-milled first-harvest Uji ceremonial powder granules.",
        lighting: "Raking side light revealing fine micro-milled velvet powder texture",
        composition: "Extreme textured close-up with intense emerald green contrast",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1582793988951-9aed5509eb97?auto=format&fit=crop&w=1400&q=85",
        description: "Dark moody Japanese aesthetic with rising steam and matte black stoneware.",
        lighting: "Chiaroscuro rim light catching rising vapor against dark charcoal background",
        composition: "Minimalist Japanese negative space with single focal ceramic vessel",
      },
    ],
  },
  wearable_tech: {
    keywords: [
      "smartwatch",
      "wearable",
      "wearables",
      "biometric",
      "biometrics",
      "fitness ring",
      "smart ring",
      "watch",
      "heart rate",
      "tracker",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1400&q=85",
        description: "Sleek biometric smartwatch hovering over matte dark pedestal with glowing display.",
        lighting: "Precision studio strip lighting tracing curved glass bevels",
        composition: "Dynamic 3/4 floating perspective with sharp OLED interface focus",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=1400&q=85",
        description: "Biometric wearable in athletic motion tracking heart rate and recovery metrics.",
        lighting: "Golden hour sunset rim lighting on athlete wrist",
        composition: "Kinetic action shot with shallow depth of field on watch dial",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=1400&q=85",
        description: "Extreme close-up on titanium chassis, knurled digital crown, and sensor cluster.",
        lighting: "Micro-spotlight highlighting precision CNC machined bevels",
        composition: "Macro diagonal split showcasing aerospace-grade titanium finish",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1510519138197-06b8628cbf47?auto=format&fit=crop&w=1400&q=85",
        description: "Cyberpunk dark-room aesthetic with glowing cyan telemetry reflection.",
        lighting: "Deep contrast with neon telemetry reflections",
        composition: "Architectural silhouette framed against dark obsidian mirrors",
      },
    ],
  },
  skincare_beauty: {
    keywords: [
      "serum",
      "cream",
      "skin",
      "skincare",
      "cosmetic",
      "perfume",
      "beauty",
      "fragrance",
      "lotion",
      "wellness",
      "elixir",
      "botanical",
      "flacons",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=1400&q=85",
        description: "Frosted glass dropper bottle resting on organic stone with natural botanical textures.",
        lighting: "Soft diffuse studio beauty dish with subtle warm rim",
        composition: "Statuesque vertical bottle placement with elegant negative balance",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=1400&q=85",
        description: "Morning skincare application ritual with natural dew and glowing skin textures.",
        lighting: "Warm morning bathroom window light with soft bounce",
        composition: "Intimate lifestyle perspective focusing on sensory ritual",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1571781926291-c477ebfd024b?auto=format&fit=crop&w=1400&q=85",
        description: "Suspended droplet of hydrating active serum reflecting clear optical refractions.",
        lighting: "Backlit macro flash freezing viscous liquid droplet in motion",
        composition: "Ultra-sharp macro close-up celebrating formulation purity",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?auto=format&fit=crop&w=1400&q=85",
        description: "Luxury dark noir fragrance presentation with liquid obsidian ripples.",
        lighting: "Chiaroscuro single key light with crystal glass refraction",
        composition: "High-fashion luxury editorial framing with dramatic contrast",
      },
    ],
  },
  coffee_beverage: {
    keywords: ["coffee", "espresso", "roast", "beans", "brew", "cafe", "latte", "barista", "beverage"],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1400&q=85",
        description: "Single-origin pour-over carafe and custom ceramic mug on dark slate.",
        lighting: "Balanced studio softbox with warm tungsten accent",
        composition: "Geometric pour-over setup with minimalist industrial styling",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1400&q=85",
        description: "Barista pouring velvety microfoam latte art in boutique coffee bar.",
        lighting: "Warm café ambiance with natural daylight spill",
        composition: "Dynamic pouring action frozen mid-flow with rich crema detail",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1517256064527-09c73fc73e38?auto=format&fit=crop&w=1400&q=85",
        description: "Freshly roasted single-origin whole coffee beans glistening with natural oils.",
        lighting: "Low-angle raking light highlighting roasted fissures and sheen",
        composition: "Textured macro field with shallow depth and warm caramel tones",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1400&q=85",
        description: "Moody dark espresso extraction with steam and deep golden crema.",
        lighting: "Dramatic rim lighting on porcelain cup against deep charcoal backdrop",
        composition: "Atmospheric editorial shot with subtle rising vapor",
      },
    ],
  },
  footwear_apparel: {
    keywords: [
      "shoe",
      "shoes",
      "sneaker",
      "sneakers",
      "footwear",
      "apparel",
      "jacket",
      "hoodie",
      "clothing",
      "outfit",
      "marathon",
      "strider",
      "runner",
      "runners",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1687511845973-b6225ffec7e3?auto=format&fit=crop&w=1400&q=85",
        description: "Bold performance sneaker packshot isolated on clean background with dramatic shadow.",
        lighting: "Dual directional studio strobes with crisp rim definition",
        composition: "Dynamic 45° profile showing midsole cushioning and silhouette",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=1400&q=85",
        description: "Urban street style action snapshot in city environment during golden hour.",
        lighting: "Low golden-hour sunlight creating long shadows on concrete",
        composition: "Kinetic street-level angle capturing movement and posture",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1607522370275-f14206abe5d3?auto=format&fit=crop&w=1400&q=85",
        description: "Extreme close-up on breathable knit weave, reinforced eyelets, and stitching.",
        lighting: "Precision macro light revealing microscopic fabric mesh",
        composition: "Close-in diagonal crop highlighting engineered textile durability",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1515955656352-a1fa3ffcd111?auto=format&fit=crop&w=1400&q=85",
        description: "High-contrast monochrome editorial campaign with wet asphalt reflection.",
        lighting: "Chiaroscuro wet reflection lighting with dramatic edge flare",
        composition: "Bold editorial framing with high-energy negative space",
      },
    ],
  },
  tech_hardware: {
    keywords: ["keyboard", "keycap", "mouse", "trackpad", "laptop", "computer", "monitor", "webcam", "gpu", "hardware"],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=1400&q=85",
        description: "Custom mechanical keyboard with subtle ambient underglow on matte desk pad.",
        lighting: "Studio softbox with soft ambient neon perimeter glow",
        composition: "Clean isometric studio view with sharp keycap legend focus",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=85",
        description: "Product in sleek modern creative studio desk setup with ambient light.",
        lighting: "Warm tungsten desk lamp balanced with cool screen backlighting",
        composition: "Authentic over-the-shoulder creator workspace perspective",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=1400&q=85",
        description: "Macro detailing PBT keycap texture, mechanical switch stem, and CNC aluminum plate.",
        lighting: "Micro-spotlight glancing across brushed aluminum chamfer",
        composition: "Extreme macro crop revealing industrial precision machining",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=1400&q=85",
        description: "Obsidian futuristic technology showcase with deep carbon fiber textures.",
        lighting: "Cyberpunk high-contrast rim light cutting through dark shadows",
        composition: "Minimalist dark hardware silhouette with cinematic mystery",
      },
    ],
  },
  lighting_lamp: {
    keywords: [
      "lamp",
      "lamps",
      "desk lamp",
      "table lamp",
      "floor lamp",
      "halo",
      "circadian",
      "luminaire",
      "lantern",
      "sconce",
      "bulb",
      "amber",
      "diffuser",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1400&q=85",
        description: "Architectural brushed aluminum desk lamp emitting warm amber glow on minimalist surface.",
        lighting: "Soft circadian sunset key glow balanced with cool matte shadow fill",
        composition: "Centered monolithic lamp silhouette with clean editorial negative space",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=1400&q=85",
        description: "Warm evening architectural lighting transforming a calm home studio.",
        lighting: "Ambient golden tungsten spill across natural oak and plaster",
        composition: "Rule-of-thirds interior scene celebrating evening calm and focus",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1540932239986-30128078f3c5?auto=format&fit=crop&w=1400&q=85",
        description: "Precision close-up on optical diffuser ring and satin anodized stem.",
        lighting: "Glare-free warm rim light tracing machined metal curvature",
        composition: "Tight 45-degree macro angle spotlighting hardware finish",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1517991104123-1d56a6e81ed9?auto=format&fit=crop&w=1400&q=85",
        description: "Moody twilight studio study with luminous radial halo dispersion.",
        lighting: "High-contrast warm halo core against deep charcoal interior shadows",
        composition: "Asymmetric editorial framing tailored for design-forward buyers",
      },
    ],
  },
  smart_home: {
    keywords: [
      "smart home",
      "ambient hub",
      "climate",
      "thermostat",
      "voice dial",
      "home automation",
      "smart hub",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=1400&q=85",
        description: "Precision machined ambient smart home orchestrator resting in minimalist architectural space.",
        lighting: "Soft architectural daylight balanced with warm tungsten perimeter glow",
        composition: "Minimalist centered hardware elevation with generous negative breathing room",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=85",
        description: "Smart ambient control hub integrated into serene modern living and studio environment.",
        lighting: "Warm ambient architectural lighting across natural stone and timber",
        composition: "Rule-of-thirds interior storytelling highlighting spatial calm",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=1400&q=85",
        description: "Extreme close-up on bead-blasted anodized aluminum housing and recessed OLED telemetry ring.",
        lighting: "Precision directional key light tracing chamfered metallic edges",
        composition: "45-degree macro angle celebrating quiet industrial craft",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1400&q=85",
        description: "Dark-mode ambient hardware privacy mesh visualization with edge-AI status pulse.",
        lighting: "Moody studio rim light against obsidian slate surface",
        composition: "Asymmetric editorial hero framing engineered for architecture buyers",
      },
    ],
  },
  saas_software: {
    keywords: [
      "saas",
      "software",
      "devtools",
      "devtool",
      "workflow",
      "agentic",
      "agent",
      "agents",
      "repo",
      "repos",
      "github",
      "wcag",
      "cloud",
      "platform",
      "dashboard",
      "analytics",
      "developer",
      "engineering",
      "api",
      "copilot",
      "ai",
      "automation",
      "pipeline",
      "orchestrator",
      "telemetry",
      "observability",
      "documentation",
      "architect",
      "architects",
      "architecture",
      "code",
      "pr",
      "enterprise",
      "llm",
      "neural",
      "workspace",
      "sdk",
      "cli",
      "assistant",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1400&q=85",
        description: "Dark-mode data telemetry dashboard floating over obsidian glass pedestal.",
        lighting: "Luminous neon telemetry bloom with soft radial gradient ambient bounce",
        composition: "Forward-facing 3D isometric perspective with crisp typography contrast",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1555949963-aa79dcee981c?auto=format&fit=crop&w=1400&q=85",
        description: "High-growth engineering workstation displaying automated AI orchestration pipelines.",
        lighting: "Crisp dark IDE ambient contrast with subtle cyan rim highlight",
        composition: "Dynamic developer cockpit framing real-time repository execution",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1400&q=85",
        description: "Macro close-up on dense vector charts, execution nodes, and latency gauges.",
        lighting: "Micro-contrast illumination highlighting clean UI micro-interactions",
        composition: "Tight 45° angled crop emphasizing technical precision and real-time speed",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1504868584819-f8e8b4b6d7e3?auto=format&fit=crop&w=1400&q=85",
        description: "Futuristic dark-mode telemetry visual celebrating autonomous engineering velocity.",
        lighting: "Dual-split violet and emerald rim lighting over obsidian glass interface",
        composition: "Cinematic widescreen framing designed for high-conversion B2B ads",
      },
    ],
  },
  cyber_security: {
    keywords: [
      "security",
      "cybersecurity",
      "firewall",
      "encryption",
      "zero-trust",
      "soc2",
      "compliance",
      "threat",
      "vault",
      "auth",
      "authentication",
      "identity",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1400&q=85",
        description: "Zero-trust cryptographic telemetry defense matrix rendered in obsidian contrast.",
        lighting: "Emerald and cyan perimeter rim glow over dark glass grid",
        composition: "Centered architectural security node with negative space for headlines",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1555949963-aa79dcee981c?auto=format&fit=crop&w=1400&q=85",
        description: "Security operations console auditing enterprise compliance in real time.",
        lighting: "Cool studio workstation illumination with focused monitor contrast",
        composition: "Rule-of-thirds workstation framing emphasizing continuous protection",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1400&q=85",
        description: "Hardware enclave micro-architecture and encrypted key routing paths.",
        lighting: "Precision directional light tracing etched circuit conduits",
        composition: "Diagonal macro study conveying resilience and cryptographic rigor",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1400&q=85",
        description: "Executive dark telemetry view quantifying blocked threat vectors.",
        lighting: "Dramatic violet and emerald glow on matte obsidian backdrop",
        composition: "High-authority widescreen frame tailored for CISOs and security leads",
      },
    ],
  },
  fintech_finance: {
    keywords: [
      "fintech",
      "payment",
      "payments",
      "banking",
      "wallet",
      "treasury",
      "invoice",
      "ledger",
      "billing",
      "checkout",
      "accounting",
      "finance",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=1400&q=85",
        description: "Real-time treasury payment orchestration UI presented with crisp studio lighting.",
        lighting: "Clean architectural daylight balanced with subtle electric accent reflections",
        composition: "Isometric device lockup anchored cleanly for conversion headlines",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=1400&q=85",
        description: "Modern financial growth telemetry in founder and CFO workflows.",
        lighting: "Warm natural executive desk lighting with shallow depth of field",
        composition: "Editorial composition highlighting effortless capital clarity",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1400&q=85",
        description: "Sub-second settlement curves and ledger reconciliation metrics.",
        lighting: "Micro-contrast UI illumination highlighting precision graphs",
        composition: "Focused 45° crop spotlighting audit-ready numbers",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1400&q=85",
        description: "Institutional fintech command view engineered for modern finance teams.",
        lighting: "High-contrast studio rim light with crisp typographic headroom",
        composition: "Balanced horizontal editorial split with calm authority",
      },
    ],
  },
  health_medtech: {
    keywords: [
      "health",
      "healthcare",
      "medical",
      "clinic",
      "telehealth",
      "patient",
      "diagnostics",
      "wellness",
      "supplement",
      "biotech",
      "therapy",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1400&q=85",
        description: "Precision clinical health platform and diagnostic telemetry studio composition.",
        lighting: "Clean daylight studio bounce conveying clinical trust and calm clarity",
        composition: "Structured centered framing with soft atmospheric depth",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=1400&q=85",
        description: "Restorative daily care environment designed for patient peace of mind.",
        lighting: "Warm diffused natural morning light across tactile glass textures",
        composition: "Authentic human-first environmental framing",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1400&q=85",
        description: "Longitudinal biomarker readouts and patient readiness telemetry.",
        lighting: "Crisp neutral highlights across clean clinical data visualizations",
        composition: "Close focal crop balancing precision science with readability",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1400&q=85",
        description: "Elevated molecular light field symbolizing preventive care velocity.",
        lighting: "Volumetric studio glow over dark obsidian stage",
        composition: "Abstract high-contrast hero frame for clinical leadership",
      },
    ],
  },
  education_learning: {
    keywords: [
      "education",
      "edtech",
      "learning",
      "course",
      "courses",
      "tutor",
      "student",
      "study",
      "academy",
      "training",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1501504905252-473c47e087f8?auto=format&fit=crop&w=1400&q=85",
        description: "Focused modern learning workspace designed for deep comprehension.",
        lighting: "Clean natural daylight across structured study desk setup",
        composition: "Crisp architectural overhead composition with headline breathing room",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1400&q=85",
        description: "Interactive curriculum mastery and real-time cohort collaboration.",
        lighting: "Warm studio illumination highlighting active skill acquisition",
        composition: "Dynamic desk perspective connecting learner and platform",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=85",
        description: "Hands-on adaptive coding and problem-solving interface detail.",
        lighting: "Clean screen luminescence balanced with soft ambient bounce",
        composition: "Close workstation framing highlighting interactive lessons",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1400&q=85",
        description: "Dark-mode mastery analytics tracking skill progression and completion.",
        lighting: "High-contrast cyan and violet glow on dark glass",
        composition: "Executive editorial frame built for modern academies",
      },
    ],
  },
  food_culinary: {
    keywords: [
      "food",
      "meal",
      "snack",
      "bakery",
      "chocolate",
      "protein",
      "nutrition",
      "kitchen",
      "culinary",
      "restaurant",
      "gourmet",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1400&q=85",
        description: "Overhead culinary plating on dark stoneware celebrating vibrant fresh ingredients.",
        lighting: "Soft natural directional daylight highlighting fresh culinary textures",
        composition: "Editorial overhead flat-lay with rich color contrast",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1400&q=85",
        description: "Warm daily culinary ritual in sunlit architectural dining setting.",
        lighting: "Golden morning directional sun casting soft tactile shadows",
        composition: "Intimate table-level framing inviting appetite and warmth",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1400&q=85",
        description: "Close artisanal texture celebrating craft preparation and pure ingredients.",
        lighting: "Raking warm light revealing glaze and surface depth",
        composition: "Diagonal close crop tailored for food-first paid social ads",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1515823662273-ad9525e58846?auto=format&fit=crop&w=1400&q=85",
        description: "High-contrast dark-slate culinary study built for luxury tasting drops.",
        lighting: "Moody chiaroscuro rim illumination on organic textures",
        composition: "Minimalist luxury restaurant plating composition",
      },
    ],
  },
  automotive_mobility: {
    keywords: [
      "drone",
      "bike",
      "bicycle",
      "ebike",
      "cycle",
      "vehicle",
      "scooter",
      "motor",
      "motorcycle",
      "ev",
      "mobility",
      "automotive",
      "car",
    ],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=1400&q=85",
        description: "Featherlight aerospace carbon silhouette hovering in dark infinity studio.",
        lighting: "Dual overhead strip lights tracing aerodynamic contours and weave texture",
        composition: "Precision side-profile packshot with crisp geometric negative space",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1507035895480-2b3156c31fc8?auto=format&fit=crop&w=1400&q=85",
        description: "High-speed dawn commuter carving through foggy coastal highway.",
        lighting: "Dramatic sunrise golden hour backlighting with ambient lens flare",
        composition: "Kinetic diagonal motion blur capturing authentic velocity",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1532298229144-0ec0c57515c7?auto=format&fit=crop&w=1400&q=85",
        description: "Extreme macro crop on exposed woven carbon fiber weave and CNC titanium dropouts.",
        lighting: "Precision micro-spotlight highlighting composite fiber depth",
        composition: "Diagonal macro crop revealing zero-tolerance aerospace engineering",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=1400&q=85",
        description: "Midnight hyper-performance showcase with neon asphalt wet reflections.",
        lighting: "High-contrast urban chiaroscuro cutting through heavy dark shadows",
        composition: "Aggressive low-angle hero framing engineered for thumb-stopping ads",
      },
    ],
  },
  general_luxury: {
    keywords: [],
    options: [
      {
        label: "Studio Monolith",
        style: "studio",
        imageUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1400&q=85",
        description: "Sculptural product studio centerpiece resting on dark slate with dual-axis rim light.",
        lighting: "Dual softbox studio rim with deep obsidian ground contrast",
        composition: "Centered product isolation with 20% negative breathing space",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        imageUrl: "https://images.unsplash.com/photo-1618172193622-ae2d025f4032?auto=format&fit=crop&w=1400&q=85",
        description: "Architectural sculptural gradient light plane framing the hero product mood.",
        lighting: "Soft ambient studio diffusion with clean gradient depth",
        composition: "Rule-of-thirds environmental balance with generous negative space",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        imageUrl: "https://images.unsplash.com/photo-1634017839464-5c339ebe3cb4?auto=format&fit=crop&w=1400&q=85",
        description: "Tactile close-up highlighting premium material textures and fine tolerances.",
        lighting: "Precision micro-spotlight illuminating micro-texture details",
        composition: "Tight 45° macro crop celebrating craftsmanship and finish",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        imageUrl: "https://images.unsplash.com/photo-1510519138197-06b8628cbf47?auto=format&fit=crop&w=1400&q=85",
        description: "High-contrast dark-mode editorial campaign framing with cinematic shadows.",
        lighting: "Dramatic single-key overhead light with high contrast ratios",
        composition: "Bold asymmetric composition designed for thumb-stopping ads",
      },
    ],
  },
};

function matchesKeyword(haystack: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(haystack);
}

/**
 * Score all product archetypes using whole-word regex matching (weighting product
 * name matches higher than description words) to prevent false substring hits.
 */
export function detectProductCategory(brief?: CampaignBrief): string {
  const name = (brief?.productName || "").toLowerCase();
  const desc = (brief?.productDescription || "").toLowerCase();
  if (!name.trim() && !desc.trim()) return "general_luxury";

  let bestCategory = "general_luxury";
  let bestScore = 0;

  for (const [category, template] of Object.entries(CATEGORY_TEMPLATES)) {
    if (template.keywords.length === 0) continue;
    let score = 0;
    for (const kw of template.keywords) {
      if (matchesKeyword(name, kw)) {
        score += 3;
      } else if (matchesKeyword(desc, kw)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }
  return bestCategory;
}

export function getProductVisualOptions(
  brief?: CampaignBrief,
  campaignId?: string
): VisualOption[] {
  const category = detectProductCategory(brief);
  const template = CATEGORY_TEMPLATES[category] ?? CATEGORY_TEMPLATES.general_luxury;
  const prod = brief?.productName?.trim();
  const desc = brief?.productDescription?.trim();

  // For open-ended custom products that aren't in fixed presets (or generic fallback),
  // synthesize bespoke open-source FLUX photography matching the exact user product.
  if (category === "general_luxury" && prod) {
    const angles: Array<{ label: string; style: VisualStyle; suffix: string; lighting: string; composition: string }> = [
      {
        label: "AI Studio Monolith",
        style: "studio",
        suffix: "commercial studio product photography on matte dark pedestal, soft rim lighting, 8k, no text",
        lighting: "Dual softbox studio rim with clean architectural ground contrast",
        composition: "Centered product isolation with 20% negative breathing space",
      },
      {
        label: "Lifestyle In-Situ",
        style: "lifestyle",
        suffix: "modern lifestyle environment photography, natural warm daylight, editorial depth of field, no text",
        lighting: "Warm ambient sunlight with soft directional shadows",
        composition: "Rule-of-thirds environmental framing",
      },
      {
        label: "Macro Craftsmanship",
        style: "macro",
        suffix: "extreme macro detail product photography showing materials and finish, crisp studio light, no text",
        lighting: "Precision micro-spotlight highlighting material texture",
        composition: "Tight 45-degree macro crop celebrating craftsmanship",
      },
      {
        label: "Dark Editorial",
        style: "editorial",
        suffix: "high-contrast dark luxury commercial campaign shot, dramatic spotlight, no text",
        lighting: "Dramatic single-key overhead spotlight with moody contrast",
        composition: "Bold asymmetric editorial framing",
      },
    ];
    return angles.map((a, idx) => {
      const prompt = encodeURIComponent(`${prod} (${desc || prod}), ${a.suffix}`.slice(0, 260));
      return {
        id: `${campaignId || "camp"}-opt-${idx + 1}-${a.style}`,
        label: a.label,
        style: a.style,
        imageUrl: `https://image.pollinations.ai/prompt/${prompt}?width=1200&height=1200&model=flux&seed=${idx + 31}&nologo=true`,
        description: `${prod} — ${a.label.toLowerCase()} generated directly from your brief.`,
        lighting: a.lighting,
        composition: a.composition,
      };
    });
  }

  return (template?.options || []).map((opt, idx) => ({
    id: `${campaignId || "camp"}-opt-${idx + 1}-${opt.style}`,
    label: opt.label,
    style: opt.style,
    imageUrl: opt.imageUrl,
    description: opt.description,
    lighting: opt.lighting,
    composition: opt.composition,
  }));
}

export interface PosterMetadata {
  headlines: string[];
  badge: string;
  tagline: string;
  features: string[];
  ctaText: string;
}

const POSTER_METADATA_BY_CATEGORY: Record<string, Omit<PosterMetadata, "headlines"> & { headlines: string[] }> = {
  hydration_bottle: {
    headlines: [
      "PURE HYDRATION. ZERO PLASTIC.",
      "THE NEXT ERA OF CLEAN WATER.",
      "LIGHT THAT PURIFIES EVERY SIP.",
    ],
    badge: "OFFICIAL LAUNCH // VOL. 01",
    tagline: "Self-cleaning UV-C smart insulated titanium flask. 24-hour thermal cold lock.",
    features: [
      "100% RECYCLED TITANIUM",
      "UV-C 99.9% SANITIZATION",
      "24-HOUR COLD LOCK",
      "AMBIENT LED GLOW RING",
    ],
    ctaText: "PRE-ORDER NOW →",
  },
  audio_earbuds: {
    headlines: [
      "SILENCE THE CITY. HEAR GENIUS.",
      "NEURAL ACOUSTICS IN MOTION.",
      "42 HOURS OF DEEP FLOW STATE.",
    ],
    badge: "NEURAL ISOLATION // PRO SERIES",
    tagline: "Ultra-low-latency AI earbuds powered by real-time neural acoustic isolation.",
    features: [
      "ACTIVE NEURAL NOISE CANCEL",
      "SPATIAL STUDIO MASTERING",
      "42-HOUR BATTERY ENDURANCE",
      "IPX8 WATERPROOF SEAL",
    ],
    ctaText: "DISCOVER SOUND →",
  },
  matcha_tea: {
    headlines: [
      "STONE-MILLED IN UJI. POURED FRESH.",
      "CALM FOCUS WITHOUT THE CRASH.",
      "FIRST HARVEST RITUAL, DELIVERED.",
    ],
    badge: "SINGLE CULTIVAR // FIRST HARVEST",
    tagline: "First-harvest ceremonial matcha stone-milled to order and nitrogen sealed.",
    features: [
      "FIRST HARVEST SINGLE-CULTIVAR",
      "STONE-MILLED IN KYOTO",
      "JITTER-FREE L-THEANINE",
      "NITROGEN SEALED FRESH",
    ],
    ctaText: "JOIN THE RITUAL →",
  },
  wearable_tech: {
    headlines: [
      "PRECISION BIOMETRICS ON DEMAND.",
      "OPTIMIZED FOR PEAK RECOVERY.",
      "THE FUTURE OF BODY INTELLIGENCE.",
    ],
    badge: "TITANIUM SERIES // BIOMETRIC HUD",
    tagline: "Next-generation biometric sensor array crafted in aerospace titanium.",
    features: [
      "CONTINUOUS VO2 MAX TRACKING",
      "TITANIUM UNIBODY CHASSIS",
      "7-DAY EXTENDED BATTERY",
      "SAPPHIRE CRYSTAL OLED",
    ],
    ctaText: "EXPLORE WEARABLE →",
  },
  skincare_beauty: {
    headlines: [
      "RADIANCE RESTORED AT THE CELLULAR LEVEL.",
      "DEEP HYDRATION. PURE CLINICAL FORMULA.",
      "THE GOLD STANDARD IN HEALTHY SKIN.",
    ],
    badge: "CLINICAL GRADE // BOTANICAL ACTIVES",
    tagline: "Multi-weight bio-identical peptide complex for profound 24-hour hydration.",
    features: [
      "TRIPLE PEPTIDE COMPLEX",
      "CLINICALLY PROVEN 24H HYDRATION",
      "DERMATOLOGIST FORMULATED",
      "ZERO ARTIFICIAL FRAGRANCE",
    ],
    ctaText: "SHOP THE DROP →",
  },
  coffee_beverage: {
    headlines: [
      "SMALL-BATCH ROAST. UNCOMPROMISED ORIGIN.",
      "POUR PERFECTION EVERY MORNING.",
      "ROASTED TO ORDER IN 24 HOURS.",
    ],
    badge: "MICRO-LOT // SINGLE ORIGIN",
    tagline: "Single-origin micro-lot beans stone-roasted to order for extraordinary flavor.",
    features: [
      "SINGLE ORIGIN MICRO-LOT",
      "SLOW-CRAFT DRUM ROASTED",
      "NATURAL FLORAL & CITRUS NOTES",
      "100% DIRECT TRADE SOURCING",
    ],
    ctaText: "TASTE THE DROP →",
  },
  footwear_apparel: {
    headlines: [
      "GRAVITY DEFIED. UNSTOPPABLE STRIDE.",
      "ENGINEERED FOR THE CITY RUNNER.",
      "HIGH-PERFORMANCE STREET SILHOUETTE.",
    ],
    badge: "ARCHIVE DROP // SS-26",
    tagline: "Dual-density supercritical foam paired with carbon propulsion plate.",
    features: [
      "CARBON PROPULSION PLATE",
      "SEAMLESS ENGINEERED KNIT",
      "ENERGY-RETURN DUAL FOAM",
      "ALL-WEATHER TRACTION",
    ],
    ctaText: "CLAIM YOUR PAIR →",
  },
  tech_hardware: {
    headlines: [
      "TACTILE MASTERY IN EVERY STROKE.",
      "DESIGNED FOR PURE FLOW AND FOCUS.",
      "CNC ALUMINUM. ZERO LATENCY.",
    ],
    badge: "CUSTOM ARCHIVE // EDITION 01",
    tagline: "Gasket-mounted solid aluminum mechanical keyboard with sub-1ms response.",
    features: [
      "CNC MACHINED SOLID CHASSIS",
      "HOT-SWAPPABLE SWITCHES",
      "SUB-1MS WIRELESS PROTOCOL",
      "CUSTOM PBT DYE-SUB KEYCAPS",
    ],
    ctaText: "BUILD YOUR RIG →",
  },
  smart_home: {
    headlines: [
      "ARCHITECTURAL CALM ON COMMAND.",
      "PRIVACY-FIRST AMBIENT INTELLIGENCE.",
      "MACHINED PRECISION FOR MODERN LIVING.",
    ],
    badge: "AMBIENT ARCHITECTURE // GEN 01",
    tagline: "Machined aluminum climate and ambient lighting orchestrator with local privacy mesh.",
    features: [
      "EDGE-AI VOICE DIAL",
      "LOCAL PRIVACY MESH",
      "MATTE OLED STATUS LENS",
      "ADAPTIVE CLIMATE SYNC",
    ],
    ctaText: "EXPLORE SYSTEM →",
  },
  saas_software: {
    headlines: [
      "AUTONOMOUS WORKFLOWS. ZERO DRIFT.",
      "SHIP WITH MULTI-AGENT VELOCITY.",
      "ENGINEERED FOR ENTERPRISE SCALE.",
    ],
    badge: "AI WORKFLOWS // ENTERPRISE READY",
    tagline: "Autonomous multi-agent workflow engine built for high-velocity engineering teams.",
    features: [
      "MULTI-AGENT PR REVIEWS",
      "WCAG ACCESSIBILITY VERIFIED",
      "ZERO-DRIFT REPO DOC SYNC",
      "ENTERPRISE TELEMETRY",
    ],
    ctaText: "DEPLOY WORKFLOW →",
  },
  cyber_security: {
    headlines: [
      "ZERO-TRUST SECURITY. ZERO BLIND SPOTS.",
      "CONTINUOUS COMPLIANCE ON AUTOPILOT.",
      "CRYPTOGRAPHIC DEFENSE AT SCALE.",
    ],
    badge: "ZERO TRUST // ENTERPRISE DEFENSE",
    tagline: "Continuous threat isolation and real-time compliance enforcement across cloud workloads.",
    features: [
      "REAL-TIME THREAT ISOLATION",
      "AUTOMATED SOC2 AUDIT TRAIL",
      "HARDWARE ENCLAVE ENCRYPTION",
      "SUB-MILLISECOND POLICY CHECK",
    ],
    ctaText: "RUN SECURITY AUDIT →",
  },
  fintech_finance: {
    headlines: [
      "GLOBAL TREASURY AT API SPEED.",
      "REAL-TIME SETTLEMENT. ZERO FRICTION.",
      "FINANCE INFRASTRUCTURE REIMAGINED.",
    ],
    badge: "FINTECH CORE // INSTITUTIONAL",
    tagline: "Programmable global payments, automated ledger reconciliation, and instant settlement.",
    features: [
      "SUB-SECOND GLOBAL SETTLEMENT",
      "AUTOMATED LEDGER SYNC",
      "MULTI-CURRENCY TREASURY",
      "AUDIT-READY API LOGS",
    ],
    ctaText: "START BUILDING →",
  },
  health_medtech: {
    headlines: [
      "PRECISION CARE. REAL-TIME CLARITY.",
      "CLINICAL INTELLIGENCE DESIGNED FOR HUMANS.",
      "EARLIER INSIGHTS. BETTER OUTCOMES.",
    ],
    badge: "CLINICAL CARE // EVIDENCE FIRST",
    tagline: "Connected diagnostics and continuous patient telemetry designed for modern care teams.",
    features: [
      "LONGITUDINAL BIOMARKER SYNC",
      "CLINICAL GRADE DIAGNOSTICS",
      "PRIVACY-FIRST HEALTH VAULT",
      "INSTANT PROVIDER HANDOFF",
    ],
    ctaText: "BOOK CONSULTATION →",
  },
  education_learning: {
    headlines: [
      "LEARN BY BUILDING. MASTER FASTER.",
      "ADAPTIVE MENTORSHIP FOR EVERY COHORT.",
      "TURN CURIOSITY INTO REAL MASTERY.",
    ],
    badge: "ADAPTIVE LEARNING // EDITION 01",
    tagline: "Interactive skill cohorts powered by real-time feedback and hands-on workspaces.",
    features: [
      "ADAPTIVE PACE CURRICULUM",
      "REAL-TIME CODE & LAB FEEDBACK",
      "VERIFIED SKILL CREDENTIALS",
      "COHORT COLLABORATION",
    ],
    ctaText: "START LEARNING →",
  },
  food_culinary: {
    headlines: [
      "SMALL-BATCH FLAVOR. PURE INGREDIENTS.",
      "CRAFTED DAILY FOR CLEAN FUEL.",
      "CULINARY ARTISANSHIP AT HOME.",
    ],
    badge: "ARTISAN KITCHEN // FRESH BATCH",
    tagline: "Chef-formulated small-batch recipes made with traceable whole-food ingredients.",
    features: [
      "CLEAN TRACEABLE INGREDIENTS",
      "CHEF-CRAFTED RECIPES",
      "ZERO ARTIFICIAL ADDITIVES",
      "SMALL-BATCH FRESHNESS",
    ],
    ctaText: "ORDER TASTING BOX →",
  },
  automotive_mobility: {
    headlines: [
      "AERODYNAMIC MOTION. ZERO EMISSIONS.",
      "ENGINEERED FOR PURE VELOCITY.",
      "NEXT-GEN COMPOSITE MOBILITY.",
    ],
    badge: "PERFORMANCE MOBILITY // EDITION 01",
    tagline: "Featherlight composite mobility engineered for effortless speed and range.",
    features: [
      "AEROSPACE CHASSIS GEOMETRY",
      "PRECISION TORQUE RESPONSE",
      "ALL-WEATHER GRIP CONTROL",
      "EXTENDED RANGE BATTERY",
    ],
    ctaText: "RESERVE BUILD →",
  },
  lighting_lamp: {
    headlines: [
      "LIGHT TUNED TO YOUR RHYTHM.",
      "CIRCADIAN CALM. ZERO GLARE.",
      "WARM AMBER CRAFT FOR DEEP WORK.",
    ],
    badge: "CIRCADIAN LIGHTING // STUDIO SERIES",
    tagline: "Sculpted aluminum ambient lamp engineered for effortless focus and calm evenings.",
    features: [
      "WARM AMBER SUNSET MODE",
      "GLARE-FREE OPTICAL DIFFUSER",
      "AUTOMATIC FOCUS DIMMING",
      "BRUSHED ALUMINUM CHASSIS",
    ],
    ctaText: "ILLUMINATE YOUR SPACE →",
  },
};

function summarizeBriefDescription(description?: string): string {
  const clean = (description || "").trim();
  if (!clean) return "";
  if (clean.length <= 125) return clean;
  const firstSentence = clean.split(/(?<=[.!?])\s+/)[0] || clean;
  if (firstSentence.length <= 125) return firstSentence;
  return `${clean.slice(0, 120).trimEnd()}...`;
}

export function getPosterMetadataForBrief(brief: CampaignBrief): PosterMetadata {
  const category = detectProductCategory(brief);
  const found = POSTER_METADATA_BY_CATEGORY[category];
  const prod = brief.productName.trim() || "Product";
  const briefTagline = summarizeBriefDescription(brief.productDescription);

  if (found) {
    return {
      ...found,
      tagline: briefTagline || found.tagline,
    };
  }

  return {
    headlines: [
      `${prod.toUpperCase()} REIMAGINED.`,
      `CRAFTED FOR ${brief.brandTone.toUpperCase()} IMPACT.`,
      "BUILT TO STAND OUT EVERYWHERE.",
    ],
    badge: `LIMITED EDITION // ${brief.brandTone.toUpperCase()}`,
    tagline: briefTagline || `${prod} — tailored for ${brief.targetAudience || "modern buyers"}.`,
    features: [
      "COMMERCIAL CRAFTSMANSHIP",
      "INNOVATIVE ENGINEERING",
      "SUSTAINABLE LIFETIME DURABILITY",
      "EXCLUSIVE LAUNCH ALLOCATION",
    ],
    ctaText: "PRE-ORDER NOW →",
  };
}

const DIGITAL_SERVICE_CATEGORIES = new Set([
  "saas_software",
  "cyber_security",
  "fintech_finance",
  "health_medtech",
  "education_learning",
]);

export function isDigitalServiceCategory(category: string): boolean {
  return DIGITAL_SERVICE_CATEGORIES.has(category);
}

export function getDomainCta(brief?: CampaignBrief, fallback: string = "Shop Now"): string {
  const category = detectProductCategory(brief);
  const found = POSTER_METADATA_BY_CATEGORY[category];
  if (found && isDigitalServiceCategory(category)) {
    const clean = found.ctaText.replace(/[→]+$/, "").trim();
    return clean
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return fallback;
}
