import { createJiti } from "jiti";
import { pathToFileURL } from "node:url";

const root = pathToFileURL(process.cwd() + "/").href;
const jiti = createJiti(import.meta.url, {
  alias: {
    "@": root,
  },
});
await jiti.import(new URL(process.argv[2], pathToFileURL(process.cwd() + "/")).href);
