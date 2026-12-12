import "./style.css";
import { App } from "./lcars/app";

const root = document.getElementById("app");
if (root) new App(root);
