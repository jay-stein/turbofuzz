import "./data/display-locale.js";
import "./styles.css";
import { App } from "./ui/app.js";
import { applyThemePreference, readThemePreference } from "./ui/theme.js";
import { guardBackdropScrollbars } from "./ui/dialog.js";
import { startOffline } from "./ui/offline.js";

const root = document.getElementById("app");
if (root === null) throw new Error("Missing #app element");
applyThemePreference(readThemePreference());
guardBackdropScrollbars();
new App(root);
// The built app saves itself on the device to work with no internet; `vite dev` serves changing files, so it does not.
if (import.meta.env.PROD) startOffline();
