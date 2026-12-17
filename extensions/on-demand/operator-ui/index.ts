import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { namedFeature, registerCatalog } from "../../freehand-features/index.ts";

export default function (pi: ExtensionAPI) {
  namedFeature("operator-ui")(pi);
  registerCatalog(pi);
}
