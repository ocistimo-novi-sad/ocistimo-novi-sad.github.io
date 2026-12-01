import { Fragment } from 'react';
import { FEEDBACK_LINKS, HELP } from '../config';

/**
 * Links to the UserJot feedback board, roadmap and updates, separated by dots.
 * `withHelp` puts the help center first, for places without their own help link.
 */
export function FeedbackLinks({ withHelp = false }: { withHelp?: boolean }) {
  const links = withHelp
    ? [{ label: 'Pomoć', href: HELP.center }, ...FEEDBACK_LINKS]
    : FEEDBACK_LINKS;

  return (
    <>
      {links.map((link, index) => (
        <Fragment key={link.href}>
          {index > 0 ? <span aria-hidden="true">·</span> : null}
          <a href={link.href} target="_blank" rel="noreferrer">
            {link.label}
          </a>
        </Fragment>
      ))}
    </>
  );
}
