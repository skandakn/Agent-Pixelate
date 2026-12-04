import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("yellow coat girl namaste model", () => {
  it("keeps the original character and removes the cup from the raised hands", () => {
    const scenePath = join(process.cwd(), "public", "models", "yellow-coat-girl-namaste.gltf");
    const scene = JSON.parse(readFileSync(scenePath, "utf8"));

    expect(scene.nodes[37].name).toBe("Yellow Coat Girl");
    expect(scene.nodes[21].children).not.toContain(19);
    expect(scene.nodes[21].children).not.toContain(20);
    expect(scene.nodes[16].matrix[13]).toBeCloseTo(17.617, 2);
    expect(scene.nodes[18].matrix[13]).toBeCloseTo(268.09, 2);
    expect(scene.nodes[23].matrix[13]).toBeCloseTo(268.454, 2);
    expect(scene.nodes[24].matrix[13]).toBeCloseTo(278.723, 2);
  });
});
