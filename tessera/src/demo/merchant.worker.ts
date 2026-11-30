import { merchantData } from "./data";
import { localUpdate } from "../engine/federation";

export interface Request {
  id: number;
  round: number;
  model: Float64Array;
}

let data: ReturnType<typeof merchantData> | undefined;
self.onmessage = ({ data: { id, round, model } }: MessageEvent<Request>) => {
  data ??= merchantData(id);
  self.postMessage(localUpdate(data, id, round, model));
};
