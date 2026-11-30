import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

function fromRoot(relativePath: string): string {
  return fileURLToPath(new URL(relativePath, import.meta.url));
}

export default defineConfig({
  resolve: {
    alias: {
      "@": fromRoot("./client/src"),
      "@shared": fromRoot("./shared"),
    },
  },
  test: {
    environment: "node",
    include: ["client/src/**/*.test.ts"],
    // fake-indexeddb keeps a process-global database; running files in
    // parallel lets one file's reset wipe another file's fixtures.
    fileParallelism: false,
  },
});
