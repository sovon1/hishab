import React from "react";
import { createRoot } from "react-dom/client";
import Planner from "../app/Planner";
createRoot(document.querySelector("#app")!).render(<Planner native />);
