import { createFileRoute } from "@tanstack/react-router";
import { NR1Page } from "./app.nr1";

export const Route = createFileRoute("/_authenticated/company/nr1")({
  component: NR1Page,
  head: () => ({
    meta: [{ title: "NR-1 · LíderCore" }],
  }),
});
