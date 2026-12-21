import { computeLayout, type LayoutRequest, type Positions } from "./layout";

export interface LayoutJobMessage {
  id: number;
  request: LayoutRequest;
}

export type LayoutReply =
  | { id: number; type: "draft" | "done"; positions: Positions }
  | { id: number; type: "error"; message: string };

const scope = self as unknown as { postMessage(reply: LayoutReply): void; onmessage: ((event: MessageEvent<LayoutJobMessage>) => void) | null };

scope.onmessage = ({ data: { id, request } }) => {
  try {
    const positions = computeLayout(request, (draft) => scope.postMessage({ id, type: "draft", positions: draft }));
    scope.postMessage({ id, type: "done", positions });
  } catch (error) {
    scope.postMessage({ id, type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
