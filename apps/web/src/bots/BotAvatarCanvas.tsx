import { useEffect, useRef } from "react";
import { examples, getExample, type AvatarDefinition } from "open-bot-avatar";
import { mountAvatar, type AvatarMaterial, type MountedAvatar } from "open-bot-avatar/dom";
import { fluffy } from "open-bot-avatar/materials/fluffy";
import { glass } from "open-bot-avatar/materials/glass";

import { COMMUNITY_AVATAR_GALLERY } from "./communityGallery";
import type { BotAvatarConfig, BotAvatarState } from "./types";

export const ALL_AVATAR_PRESETS: ReadonlyArray<AvatarDefinition> = (() => {
  const seen = new Set<string>();
  const merged: AvatarDefinition[] = [];
  for (const item of [...COMMUNITY_AVATAR_GALLERY, ...examples]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
})();

export function resolveAvatarDefinition(config: BotAvatarConfig): AvatarDefinition {
  if (config.customDefinition) return config.customDefinition;
  return (
    ALL_AVATAR_PRESETS.find((item) => item.id === config.presetId) ??
    getExample(config.presetId) ??
    ALL_AVATAR_PRESETS[0]!
  );
}

function resolveMaterial(material: BotAvatarConfig["material"]): AvatarMaterial {
  if (material === "fluffy") return fluffy;
  if (material === "glass") return glass;
  return "flat";
}

export function BotAvatarCanvas({
  avatar,
  state = "idle",
  size = 40,
  followPointer = false,
  still = false,
  className,
}: {
  readonly avatar: BotAvatarConfig;
  readonly state?: BotAvatarState;
  readonly size?: number;
  readonly followPointer?: boolean;
  readonly still?: boolean;
  readonly className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef<MountedAvatar | null>(null);

  const definition = resolveAvatarDefinition(avatar);
  const material = resolveMaterial(avatar.material);
  const initialOptionsRef = useRef({
    definition,
    color: avatar.color,
    eyeColor: avatar.eyeColor,
    material,
    depth: avatar.depth,
    mood: avatar.mood,
    state,
    followPointer,
    still,
    label: definition.name,
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts and destroys the external open-bot-avatar canvas instance on the host DOM node
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    mountedRef.current = mountAvatar(el, {
      ...initialOptionsRef.current,
      still,
    });
    return () => {
      mountedRef.current?.destroy();
      mountedRef.current = null;
    };
  }, [still]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes reactive React props into the mounted open-bot-avatar DOM instance
  useEffect(() => {
    const nextOptions = {
      definition,
      color: avatar.color,
      eyeColor: avatar.eyeColor,
      material,
      depth: avatar.depth,
      mood: avatar.mood,
      state,
      followPointer,
      still,
      label: definition.name,
    };
    initialOptionsRef.current = nextOptions;
    mountedRef.current?.update(nextOptions);
  }, [
    definition,
    avatar.color,
    avatar.eyeColor,
    material,
    avatar.depth,
    avatar.mood,
    state,
    followPointer,
    still,
  ]);

  return (
    <div
      ref={hostRef}
      className={className}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
      }}
    />
  );
}
