import { expect, it, vi } from "vite-plus/test";
import { render } from "../../test/render";
import { WindowsPreview } from "./WindowsPreview";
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

it("attaches a selected desktop file only to the previewed tab and origin", async () => {
  const actions: unknown[] = [];
  mock.request.mockImplementation((path: string, init: RequestInit) => {
    if (path === "/bots/qa/desktop/preview")
      return {
        value: {
          frame: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
          width: 853,
          height: 480,
          tabId: 5,
          url: "https://form.test/upload",
          tabs: [{ id: 5 }],
        },
      };
    expect(path).toBe("/bots/qa/desktop/input");
    const args = JSON.parse(String(init.body));
    actions.push(args);
    return {
      value: args.folder === "desktop" ? [{ name: "Photo.png", size: 1024, modified: 1 }] : [],
    };
  });
  await using screen = await render(<WindowsPreview id="qa" control />);
  await expect.element(screen.getByRole("button", { name: "Bot browser page" })).toBeVisible();
  for (const name of ["Files", "Desktop", "Attach"])
    await screen.getByRole("button", { name, exact: true }).click();
  await expect
    .poll(() => actions.at(-1))
    .toEqual({
      op: "upload",
      folder: "desktop",
      tabId: 5,
      name: "Photo.png",
      origin: "https://form.test",
    });
});
