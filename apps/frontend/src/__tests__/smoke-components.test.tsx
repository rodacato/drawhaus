import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DriveSyncBadge } from "../components/DriveSyncBadge";
import { ConnectionBadge } from "../components/ConnectionBadge";

describe("DriveSyncBadge — smoke", () => {
  test("renders a label for an active state", () => {
    render(<DriveSyncBadge state="synced" />);
    expect(screen.getByText("Drive synced")).toBeTruthy();
  });
  test("renders nothing while idle", () => {
    const { container } = render(<DriveSyncBadge state="idle" />);
    expect(container.firstChild).toBeNull();
  });
});

describe("ConnectionBadge — smoke", () => {
  test("renders the error message", () => {
    render(<ConnectionBadge connectionState="error" connectionError="boom" />);
    expect(screen.getByText("boom")).toBeTruthy();
  });
  test("renders nothing when connected", () => {
    const { container } = render(
      <ConnectionBadge connectionState="connected" connectionError={null} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
