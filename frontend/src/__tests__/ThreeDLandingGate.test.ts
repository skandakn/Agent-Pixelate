import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const mockAuthConfig = vi.fn();

vi.mock("@/components/ClerkAuthProvider", () => ({
  useRuntimeAuthConfig: () => mockAuthConfig(),
}));

vi.mock("@clerk/clerk-react", () => ({
  SignedOut: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "signed-out" }, children),
  SignedIn: () => null,
  SignInButton: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
  SignUpButton: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}));

vi.mock("@/components/ThreeDashboardScene", () => ({
  ThreeDashboardScene: () =>
    React.createElement("div", { "data-testid": "three-scene" }),
}));

vi.mock("@/components/CampaignWorkspace", () => ({
  CampaignWorkspace: () =>
    React.createElement("div", { "data-testid": "campaign-workspace" }, "Workspace Loaded"),
}));

import { ThreeDLandingGate } from "@/components/ThreeDLandingGate";

describe("ThreeDLandingGate Guest & Studio Entry", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/");
    mockAuthConfig.mockReturnValue({
      clerkEnabled: true,
      configLoaded: true,
      geminiEnabled: true,
      bandTransport: "local_fallback",
    });
  });

  it("provides Explore Live Demo (Guest Mode) alongside Sign In when Clerk is enabled", () => {
    render(React.createElement(ThreeDLandingGate));

    expect(screen.getByText("Sign In to Studio")).toBeInTheDocument();
    expect(screen.getByText("Create Account")).toBeInTheDocument();

    const guestBtn = screen.getByRole("button", {
      name: /Explore Live Demo \(Guest Mode\)/i,
    });
    expect(guestBtn).toBeInTheDocument();

    fireEvent.click(guestBtn);
    expect(screen.getByTestId("campaign-workspace")).toBeInTheDocument();
  });

  it("auto-enters CampaignWorkspace when studio=1 query param is present", () => {
    window.history.replaceState({}, "", "/?studio=1");
    render(React.createElement(ThreeDLandingGate));
    expect(screen.getByTestId("campaign-workspace")).toBeInTheDocument();
  });

  it("enters studio directly when Clerk is disabled", () => {
    mockAuthConfig.mockReturnValue({
      clerkEnabled: false,
      configLoaded: true,
      geminiEnabled: true,
      bandTransport: "local_fallback",
    });

    render(React.createElement(ThreeDLandingGate));
    const enterBtn = screen.getByRole("button", { name: /Enter Studio/i });
    fireEvent.click(enterBtn);
    expect(screen.getByTestId("campaign-workspace")).toBeInTheDocument();
  });
});
