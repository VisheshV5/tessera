import type { merchantData } from "./data";
import { localUpdate } from "../engine/federation";
import type { Reply, Request } from "./session";

/** Trains one merchant's private rows on each coalition checkpoint it was sent. Only deltas leave. */
export function trainRequest(request: Request, data: ReturnType<typeof merchantData>): Reply {
  return request.models.map(({ mask, model }) => {
    const { n, delta } = localUpdate(data, request.id, request.round, Float64Array.from(model));
    return { mask, n, delta: Array.from(delta) };
  });
}
