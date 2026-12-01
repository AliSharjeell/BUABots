import { createFileRoute } from "@tanstack/react-router";

import { BotWorkspaceView } from "../bots/BotWorkspaceView";

function ChatIndexRouteView() {
  return <BotWorkspaceView />;
}

export const Route = createFileRoute("/_chat/")({
  component: ChatIndexRouteView,
});
