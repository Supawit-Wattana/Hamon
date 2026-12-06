# Save infrastructure history

**Use when** authorized to freeze Terraform or compatible IaC evidence for Infrastructure Review.

**Inputs.** Resolve the active workdir, stack and environment, revision, and at least one supported source.

## Procedure

From the active workdir, run the recorder with the stack and environment identifier, a revision, and at least one source. It accepts a Terraform v4 state file or state JSON export, a plan exported with `terraform show -json`, a local Terraform `.tf` file or module directory, or the parsed AST JSON format accepted by the browser import. Choose either `--source` for local HCL or `--ast` for prebuilt JSON.

Use state first for existing resource context, plan second, and AST third. Use the plan for proposed actions and readiness. Keep raw exports in `.overdrive/scratch/` and link the saved summary in the review.

```shell
node "<installed-overdrive>/scripts/infrastructure-evidence.mjs" \
  --stack reports-staging --revision I1 \
  --state .overdrive/scratch/state.json --plan .overdrive/scratch/plan.json --ast .overdrive/scratch/ast.json
```

For a source-only review, point `--source` at a `.tf` file or a module directory within the workspace.

```shell
node "<installed-overdrive>/scripts/infrastructure-evidence.mjs" \
  --stack reports-staging --revision I2 --source stacks/reports
```

Hamon reads regular `.tf` files directly inside the selected directory. It records top-level `resource` and `data` declarations, their workspace-relative paths and line numbers, and direct `depends_on` addresses with instance selectors omitted. The scan checks quotes, comments, heredocs, and balanced delimiters. Use `--ast` to supply an index covering `.tf.json`, nested modules, or merged overrides. Use an existing plan export for plan-time actions, implicit resource dependencies, readiness, and checks when available. A source-only revision runs offline and requires only the configuration files and Hamon.

The recorder freezes `.overdrive/evidence/infrastructure-review/reports-staging/I1.json` and refreshes the workspace page. Saved revisions show source names, resource provenance, actions, dependencies, check results, and Terraform's `complete` and `applyable` flags when present. Overview surfaces incomplete plans and unknown Terraform checks. Raw Terraform documents, values, and problem messages stay out of the saved evidence. Use Compare for saved summaries from the same stack. Redacted string-keyed and deposed instance numbers are assigned independently in each revision. Review source basenames, resource labels, and relative AST paths before sharing saved summaries.

When this revision reviews an approved delivery, append `--workflow .overdrive/evidence/workflow/T1.json` to bind the plan summary to the current verified worktree candidate. Add `--commit <full-id>` to bind a committed candidate. The Gates and Tests panels show applicable workflow evidence alongside plan-time Terraform results. Refresh after recording the Quality decision to display the outcome for that candidate.

## Verify

Reopen the exact saved Infrastructure revision and check resource provenance, plan actions, and applicable gate evidence. For delivery, verify the workflow and candidate binding.

## Stop

Link the sanitized revision and report any missing evidence or unknown checks to their owner. Leave gate and checkpoint changes with the calling stage.
