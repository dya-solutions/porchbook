import { createRouter } from "@tanstack/react-router";
import { AppErrorComponent } from "@/screens/help/error-screen";
import { routeTree } from "./routeTree.gen";
import { NotFound } from "@/screens/help/not-found";

export function getRouter() {
  return createRouter({
    routeTree,
    defaultPreload: "intent",
    defaultErrorComponent: AppErrorComponent,
    defaultNotFoundComponent: NotFound,
  });
}
