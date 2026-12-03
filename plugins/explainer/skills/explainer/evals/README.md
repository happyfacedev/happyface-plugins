# Evaluations

`evals.json` holds three scenarios that cover the skill's main paths: a day digest, a single pull request, and a concept whose status changes. Each lists what a correct run does.

To run one: give a fresh agent with the skill installed the `query` (and the files it describes), then score the result against `expected_behavior`. Run each with the smallest and the largest model you plan to support; a step the smaller one misses usually means an instruction needs to be clearer, and a step the larger one over-explains means it can be shorter.

These are not loaded during normal use; only `SKILL.md` and the files it names are.
