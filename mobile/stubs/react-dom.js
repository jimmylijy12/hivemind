'use strict';
// react-dom stub for React Native — Clerk's clerk-react imports react-dom for
// web portal features that are never called on native.
module.exports = {
  createPortal: (_children, _container) => null,
  findDOMNode: () => null,
  flushSync: (fn) => fn(),
  render: () => null,
  unmountComponentAtNode: () => false,
};
