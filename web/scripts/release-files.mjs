export const parts = [
  'web/scripts',
  'web/dashboard',
  'web/tests',
  'web/package.json',
  'web/package-lock.json',
  'AGENTS.md',
  'README.md',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'docs',
  'templates/live-action.mjs',
  'templates/shot-timeline.mjs',
  ...['quickcut', 'image', 'audio', 'video', 'commerce-video', 'erase'].map(
    (s) => '.agents/skills/linktimes-' + s,
  ),
];
