# GSAP skills

These eight folders (`gsap-*`) are GreenSock's official GSAP skills for Claude,
copied unchanged from https://github.com/greensock/gsap-skills
(commit aed9cfd3277740755f6bfc1155c7aa645403b760, MIT license, see GSAP-SKILLS-LICENSE).

Claude Code picks them up automatically from `.claude/skills/` and uses them
whenever it writes animation code with GSAP (tweens, timelines, ScrollTrigger,
plugins, React with `useGSAP`).

GSAP itself is not installed in the app yet. When an animation needs it:

    npm install gsap @gsap/react

To update the skills later, copy the `skills/*` folders from the repo above over these.
