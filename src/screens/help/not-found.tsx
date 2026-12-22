// R9 (22 Dec 2026): the "page not found" screen.
import { HelpPage } from "./help-page";

export function NotFound() {
  return (
    <HelpPage title="This page isn't here" back={false} middle>
      <p className="hp-lead">The address may be mistyped, or the page has moved. Your porch is one tap away.</p>
      <a href="/?room=all" className="ui-btn hp-wide">
        Go to my porch
      </a>
      <a href="/faq" className="si-link">
        Questions?
      </a>
    </HelpPage>
  );
}
