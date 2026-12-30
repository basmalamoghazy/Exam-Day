import "@fontsource-variable/hanken-grotesk";
import { createRoot } from "react-dom/client";
import App from "./App";
import CloudApp from "./CloudApp";
import { cloud } from "./lib/cloud";
import "./styles.css";

createRoot(document.getElementById("root")!).render(cloud ? <CloudApp /> : <App />);
