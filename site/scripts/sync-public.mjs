/* Copy the one-line installer into public/ so it is served at <site>/install.ps1.
   The file in installers/ stays the single source of truth (the public copy is git-ignored). */
import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const pub = resolve(import.meta.dirname, "../public");
mkdirSync(pub, { recursive: true });
copyFileSync(resolve(root, "installers/windows/install.ps1"), resolve(pub, "install.ps1"));
console.log("synced installer -> site/public");
