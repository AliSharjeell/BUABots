import { expect, it, vi } from "vite-plus/test";
import { render } from "../../test/render";
import { BotComputer } from "./Connections";
import type { BotRecord } from "./types";

const mock = vi.hoisted(() => ({ request: vi.fn() }));
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- isolated UI contract test for personal-browser pairing and workflow recording
vi.mock("./types", () => ({ apiJson: mock.request }));
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- isolates BotComputer from live noVNC preview iframe during unit verification
vi.mock("./MiniDesktopPreview", () => ({ MiniDesktopPreview: () => <div>Isolated desktop</div> }));

it("pairs a personal window, switches back and records an example for this bot", async () => {
  let personal = false;
  mock.request.mockImplementation((path: string, init: RequestInit) => {
    expect(path).toBe("/bots/qa/connections");
    const { action, name } = JSON.parse(String(init.body));
    if (action === "pair") {
      personal = true;
      return { code: "test-pair" };
    }
    if (action === "disconnect") personal = false;
    if (action === "workflow")
      return {
        value: {
          recording: name === "start",
          example: name === "stop" ? "Example text" : undefined,
          frames: name === "stop" ? [{ at: 1200, image: "data:image/jpeg;base64,YQ==" }] : [],
        },
      };
    return { personal };
  });
  const bot: BotRecord = {
    id: "qa",
    name: "QA",
    role: "",
    instructions: "",
    status: "idle",
    avatar: {
      presetId: "cat",
      color: "blue",
      eyeColor: "black",
      material: "flat",
      depth: 1,
      mood: "neutral",
    },
    desktop: {
      osPlatform: "windows-native",
      sessionName: "buabot-qa",
      defaultUrl: "",
      width: 1280,
      height: 800,
      lite: false,
      autoStart: false,
      browser: "chrome",
    },
    createdAt: "",
    updatedAt: "",
    messages: [],
    liveDesktop: null,
  };
  await using screen = await render(
    <div style={{ height: 680, width: 460 }}>
      <BotComputer bot={bot} isResizing={false} />
    </div>,
  );
  const click = (name: string) => screen.getByRole("button", { name, exact: true }).click();
  await click("Connections");
  await click("Get pairing code");
  await expect.element(screen.getByText("Personal Chrome")).toBeVisible();
  await click("Show paired Chrome");
  await expect.element(screen.getByRole("button", { name: "Show Windows host" })).toBeVisible();
  await click("Show Windows host");
  await click("Return to mini-desktop");
  await expect.element(screen.getByText("Isolated desktop")).toBeVisible();
  await click("Workflows");
  await click("Record workflow");
  await click("Stop and save");
  await expect.element(screen.getByRole("button", { name: "Run with this bot" })).toBeVisible();
  await screen.getByText("Review actions and timing").click();
  await expect
    .element(screen.getByRole("img", { name: "Preview 1" }))
    .toHaveAttribute("src", "data:image/jpeg;base64,YQ==");
  mock.request.mockResolvedValueOnce({ error: "Window disconnected" });
  await click("Run with this bot");
  await expect.element(screen.getByRole("alert")).toHaveTextContent("Window disconnected");
});
