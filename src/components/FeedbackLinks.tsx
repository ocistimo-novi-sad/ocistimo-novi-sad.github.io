import { Fragment } from 'react';
import { FEEDBACK_LINKS } from '../config';

/** Links to the UserJot feedback board, roadmap and updates, separated by dots. */
export function FeedbackLinks() {
  return (
    <>
      {FEEDBACK_LINKS.map((link, index) => (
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
