import type { DataMode, Kind } from "./nav";

export const MOCK_NOTE = "Illustrative mock value, not a WorkLens calculation.";

export const KIND_LABEL: Record<Kind, string> = {
  demo: "Demo",
  simulated: "Simulated",
  not_implemented: "Not implemented",
  concept_preview: "Concept preview",
  prototype: "Prototype: real data, local",
  functional: "Functional",
};

export const KIND_HELP: Record<Kind, string> = {
  demo: "Works on mock data.",
  simulated: "Looks live, does nothing.",
  not_implemented: "Nothing exists yet.",
  concept_preview: "Illustrates an idea. Not an approved requirement.",
  prototype: "Shows original source values served from this machine only. Not the production API or database.",
  functional: "Works with the local WorkLens import service. Changes happen only after explicit confirmation.",
};

export const BANNER: Record<DataMode, { title: string; text: string }> = {
  mock: {
    title: "Mock data.",
    text: "Every figure on this page is an illustrative placeholder. Nothing comes from the source workbook, and nothing is a WorkLens calculation.",
  },
  local_real: {
    title: "Real data, local prototype.",
    text: "Values are the original cells of a local source file, served from this machine only. This is not the production API or database and not a source decision. Do not share screenshots or exports of this page.",
  },
  live_read: {
    title: "Real data, read-only.",
    text: "These are the values stored in the local WorkLens database, exactly as imported. Nothing on this page changes data. Do not share screenshots or exports of this page.",
  },
  live_derived: {
    title: "Real data, calculated and read-only.",
    text: "Figures are calculated from the records stored in the local WorkLens database. Workload After comes from the source and is an estimate, not a measured result. Nothing on this page changes data. Do not share screenshots or exports of this page.",
  },
  live_assessment: {
    title: "Working page.",
    text: "Assessments are stored in the local WorkLens database. Starting, saving or completing an assessment is saved as soon as you confirm it. A completed assessment is read-only. Activity details are read from the Activity Master and are never copied or changed.",
  },
  live_write: {
    title: "Working page.",
    text: "Workflows are stored in the local WorkLens database. Creating a Workflow or changing its Stage or Status is saved as soon as you confirm, and every change is added to its History, which cannot be edited. Activity details are read from the Activity Master and are never copied.",
  },
  live: {
    title: "Working page.",
    text: "This page uses the local WorkLens import service. Nothing here is mock data. Nothing is written to the database until you confirm an import.",
  },
};
