import { merchantData, type Quality } from "./data";
import { trainRequest } from "./train";
import type { Request } from "./session";

const cache = new Map<Quality, ReturnType<typeof merchantData>>();
self.onmessage = ({ data: request }: MessageEvent<Request>) => {
  if (!cache.has(request.quality)) cache.set(request.quality, merchantData(request.id, request.quality));
  self.postMessage(trainRequest(request, cache.get(request.quality)!));
};
