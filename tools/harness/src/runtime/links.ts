import { realpath } from "node:fs/promises";

export interface Links {
  realpath(path: string): Promise<string>;
}

export const nodeLinks: Links = {
  realpath: (path) => realpath(path),
};
