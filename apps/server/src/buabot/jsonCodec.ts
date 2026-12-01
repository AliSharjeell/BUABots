import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const UnknownJsonString = Schema.fromJsonString(Schema.Unknown);
const decodeUnknownJson = Schema.decodeUnknownEffect(UnknownJsonString);
const encodeUnknownJson = Schema.encodeEffect(UnknownJsonString);

export function parseJsonOrNull(raw: string): Effect.Effect<unknown> {
  if (raw.trim().length === 0) return Effect.succeed(null);
  return decodeUnknownJson(raw).pipe(Effect.orElseSucceed(() => null));
}

export function stringifyJson(value: unknown): Effect.Effect<string> {
  return encodeUnknownJson(value).pipe(Effect.orElseSucceed(() => "{}"));
}
