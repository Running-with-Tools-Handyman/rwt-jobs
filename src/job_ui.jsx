// Small pieces the job page steps and the work order page share.
import React from 'react';

const ICONS = {
  call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  text: 'M4 5h16v11H9l-5 4z', pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  more: 'M5 12h.01M12 12h.01M19 12h.01', check: 'M5 12.5l4.5 4.5L19 7.5',
  key: 'M14.5 3.5a5 5 0 1 0-3.9 8.6L18 19.5v1.5h3v-3l-7.2-7.2a5 5 0 0 0 .7-7.3zM10.5 7.5h.01', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
};
export const Icon = ({ name }) => <svg className={'rqi i-' + name} viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;

// Two columns (work on the left, facts on the right) and the bar with Back and the next step.
export function Layout({ main, side, foot, note }) {
  return (<>
    <div className={'rqgrid' + (side ? '' : ' one')}><div>{main}</div>{side && <aside>{side}</aside>}</div>
    <div className="rqfoot noprint">{note}<div className="rqfootin">{foot}</div></div>
  </>);
}
export const Back = ({ to, go }) => <button className="btn alt" onClick={() => go(to)}>Back</button>;
