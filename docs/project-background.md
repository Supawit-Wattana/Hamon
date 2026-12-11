# Project background

This reference records the naming, inspirations and third-party attribution behind Hamon. Start with the [user guide](user-guide.md) to use the skillset.

The project uses an expressive visual direction. The current viewer is described in the [user guide](user-guide.md); dated design notes under `docs/superpowers/` are local development history and are not included in the published repository.

Inspirations explain where techniques came from. The maintained [shared guardrails](../skills/spin/references/guardrails.md) and owning domain procedures define the current workflow; external playbooks and historical designs do not add project approvals or enforcement requirements.

## Inspirations

Hamon, Overdrive, and Spin form an intentional naming family inspired by Hirohiko Araki’s *JoJo’s Bizarre Adventure*. Hamon and Overdrive draw from *Phantom Blood*; Spin draws from *Steel Ball Run*. [Phantom Blood episode guide](https://jojo-portal.com/en/anime/pb-bt/story/pb/) · [Steel Ball Run reference](https://jojowiki.com/Steel_Ball_Run)

Overdrive ships original playbooks and an offline architecture map for the techniques below. Installations run the workflow without third-party skill plugins. [Bundled playbooks](../skills/overdrive/references/companions.md)

| Project | Role in Overdrive | Source |
| --- | --- | --- |
| Floorplan | Overdrive adapts its pan-and-zoom canvas, layered layout, and rounded connections for the review maps. | [Floorplan](https://github.com/haydenschmitty/floorplan) |
| Superpowers | Informed worktree isolation, test-first delivery, debugging, code review, and verification. | [Superpowers](https://github.com/obra/superpowers) |
| pstack | Lauren Tan's `poteto-mode` informed the investigation and diagnosis procedures and the Hillclimb approach to metric experiments. | [pstack](https://github.com/cursor/plugins/blob/main/pstack/README.md) |
| Autoresearch | Driveline's experiment skill informed the fixed verifier and trial limit used to improve an approved metric. | [Autoresearch](https://github.com/drivelineresearch/autoresearch-claude-code) |
| `grill-me` | Matt Pocock's interviewing skill informed decision interviews during research and grooming. | [Matt Pocock's skills](https://github.com/mattpocock/skills) |
| Ponytail | Informed the reuse-first implementation decision order and the review of duplicated rules and avoidable complexity. | [Ponytail](https://github.com/dietrichgebert/ponytail) |
| Anthropic's AI-native SDLC playbook | Informs how the task record carries intent, approval decisions, verification evidence, and handoff context between stages. | [The AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) |

Node uses the packaged elkjs 0.9.3 layout engine to prepare maps; the browser uses the compiled Svelte viewer without loading ELK. The source package retains Floorplan and elkjs notices, and generated HTML includes notices for its bundled runtime dependencies. [Floorplan MIT license](../skills/spin-review/assets/vendor/floorplan-LICENSE.txt) · [elkjs EPL-2.0](../skills/spin-review/assets/vendor/elkjs-LICENSE.md) · [elkjs source](https://github.com/kieler/elkjs/tree/v0.9.3)

