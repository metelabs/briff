import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AudienceSection } from "./sections";

const render = (pricing: boolean) =>
  renderToStaticMarkup(createElement(AudienceSection, { pricing }));

describe("AudienceSection", () => {
  it("speaks to side projects, teams and client work", () => {
    for (const title of ["Side projects", "team&#x27;s repos", "Client work"])
      expect(render(false)).toContain(title);
  });

  it("names the Team plan for Slack only where plans exist", () => {
    expect(render(true)).toContain("The Team plan posts each one to the Slack channel");
    expect(render(false)).toContain("Post each one to the Slack channel");
    expect(render(false)).not.toContain("Team plan");
  });
});
