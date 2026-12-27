import msgpackParser from "socket.io-msgpack-parser";

/** The server takes no larger body, and closes a socket that sends a larger message. */
const MAX_PAYLOAD_BYTES = 5 * 1024 * 1024;
/** The room that the envelope of a message takes. */
const ENVELOPE_BYTES = 1024;
/** Neither UTF-8 nor msgpack takes more than this for one character of JSON. */
const MAX_BYTES_PER_CHARACTER = 3;

const jsonOf = (payload: unknown) => JSON.stringify(payload);
const isSmall = (json: string) => json.length * MAX_BYTES_PER_CHARACTER < MAX_PAYLOAD_BYTES;

export function fitsRequest(payload: unknown): boolean {
  const json = jsonOf(payload);
  return isSmall(json) || new TextEncoder().encode(json).length <= MAX_PAYLOAD_BYTES;
}

/** Its size is another one: a number with decimals takes 9 bytes there. */
export function fitsSocket(event: string, payload: unknown): boolean {
  if (isSmall(jsonOf(payload))) return true;
  const packet = { type: msgpackParser.PacketType.EVENT, nsp: "/", data: [event, payload] };
  const [message] = new msgpackParser.Encoder().encode(packet) as unknown as [ArrayBuffer];
  return message.byteLength + ENVELOPE_BYTES <= MAX_PAYLOAD_BYTES;
}

type Heavy = { isDeleted?: boolean; points?: unknown[]; pressures?: unknown[]; text?: string };

/** Deleted elements only have to say that they are, and Excalidraw keeps all of their content. */
export function withLightDeletions(elements: readonly unknown[]): unknown[] {
  return (elements as readonly (Heavy & { customData?: unknown })[]).map((el) => {
    if (!el.isDeleted) return el;
    const { customData: _, ...light } = el;
    if (light.points) light.points = light.points.slice(0, 2);
    if (light.pressures) light.pressures = [];
    if (light.text !== undefined) Object.assign(light, { text: "", originalText: "" });
    return light;
  });
}
