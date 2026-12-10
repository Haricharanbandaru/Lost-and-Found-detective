import type { ItemRecord, MatchRecord, NotificationRecord } from "@/domain/schemas";

export function createSeedItems(): ItemRecord[] {
  return [
    {
      id: "seed-found-backpack-1",
      type: "found",
      title: "Matte Black Fjallraven Backpack near Main Library",
      description:
        "Found a matte black Fjallraven Kanken backpack left on a study bench on the 2nd floor of Main Library. Has a small yellow enamel pin on the front pocket.",
      occurredAt: "2026-12-09T14:30:00.000Z",
      location: {
        name: "Main Library 2nd Floor",
        lat: 37.4275,
        lng: -122.1697,
      },
      contactInfo: "library-desk@campus.example.edu",
      privateNote:
        "Contains a silver TI-84 calculator and a green notebook with 'CS101' written inside.",
      imageDataUrl: null,
      attributes: {
        category: "bag",
        colour: "black",
        brand: "Fjallraven",
        marks: ["yellow enamel pin on front pocket", "matte finish"],
        summary: "Matte black Fjallraven Kanken backpack with a yellow enamel pin.",
        privateDetails: [
          "Silver TI-84 calculator inside main compartment",
          "Green notebook labeled CS101",
        ],
      },
      embedding: null,
      analysisSource: "fallback",
      status: "analysed",
      auditLog: [
        {
          id: "seed-audit-1",
          timestamp: "2026-12-09T14:35:00.000Z",
          fromStatus: null,
          toStatus: "reported",
          actor: "system",
          action: "seed_report",
          detail: "Seeded found backpack report.",
        },
        {
          id: "seed-audit-2",
          timestamp: "2026-12-09T14:35:01.000Z",
          fromStatus: "reported",
          toStatus: "analysed",
          actor: "system",
          action: "seed_analysis",
          detail: "Seeded item attributes extracted.",
        },
      ],
      createdAt: "2026-12-09T14:35:00.000Z",
      updatedAt: "2026-12-09T14:35:01.000Z",
    },
    {
      id: "seed-found-earbuds-1",
      type: "found",
      title: "White Wireless Earbuds Case at Student Union Cafe",
      description:
        "Found a white Apple AirPods Pro charging case under table 4 in the Student Union Cafe. Slight scuff mark on the lid.",
      occurredAt: "2026-12-09T18:15:00.000Z",
      location: {
        name: "Student Union Cafe",
        lat: 37.4248,
        lng: -122.1704,
      },
      contactInfo: "union-lostfound@campus.example.edu",
      privateNote: "Engraved initials 'M.R.' inside the lid and blue silicone ear tips.",
      imageDataUrl: null,
      attributes: {
        category: "electronics",
        colour: "white",
        brand: "Apple",
        marks: ["slight scuff mark on lid"],
        summary: "White Apple AirPods Pro charging case with minor lid scuff.",
        privateDetails: ["Engraved initials M.R. inside lid", "Blue silicone ear tips"],
      },
      embedding: null,
      analysisSource: "fallback",
      status: "analysed",
      auditLog: [
        {
          id: "seed-audit-3",
          timestamp: "2026-12-09T18:20:00.000Z",
          fromStatus: null,
          toStatus: "reported",
          actor: "system",
          action: "seed_report",
          detail: "Seeded found earbuds report.",
        },
        {
          id: "seed-audit-4",
          timestamp: "2026-12-09T18:20:01.000Z",
          fromStatus: "reported",
          toStatus: "analysed",
          actor: "system",
          action: "seed_analysis",
          detail: "Seeded item attributes extracted.",
        },
      ],
      createdAt: "2026-12-09T18:20:00.000Z",
      updatedAt: "2026-12-09T18:20:01.000Z",
    },
    {
      id: "seed-lost-bottle-1",
      type: "lost",
      title: "Navy Blue Hydro Flask Water Bottle in Engineering Quad",
      description:
        "Lost a 32oz navy blue Hydro Flask stainless steel bottle near the Engineering Quad fountain around noon.",
      occurredAt: "2026-12-10T07:30:00.000Z",
      location: {
        name: "Engineering Quad",
        lat: 37.4282,
        lng: -122.1731,
      },
      contactInfo: "alex.rivera@campus.example.edu",
      privateNote: "Has a mountain sticker on the bottom and a dent near the cap.",
      imageDataUrl: null,
      attributes: {
        category: "bottle",
        colour: "blue",
        brand: "Hydro Flask",
        marks: ["32oz stainless steel"],
        summary: "Navy blue Hydro Flask 32oz water bottle.",
        privateDetails: ["Mountain sticker on bottom", "Dent near the cap"],
      },
      embedding: null,
      analysisSource: "fallback",
      status: "analysed",
      auditLog: [
        {
          id: "seed-audit-5",
          timestamp: "2026-12-10T08:00:00.000Z",
          fromStatus: null,
          toStatus: "reported",
          actor: "system",
          action: "seed_report",
          detail: "Seeded lost bottle report.",
        },
        {
          id: "seed-audit-6",
          timestamp: "2026-12-10T08:00:01.000Z",
          fromStatus: "reported",
          toStatus: "analysed",
          actor: "system",
          action: "seed_analysis",
          detail: "Seeded item attributes extracted.",
        },
      ],
      createdAt: "2026-12-10T08:00:00.000Z",
      updatedAt: "2026-12-10T08:00:01.000Z",
    },
  ];
}

export function createSeedMatches(): MatchRecord[] {
  return [];
}

export function createSeedNotifications(): NotificationRecord[] {
  return [];
}
